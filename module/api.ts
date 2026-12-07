import { ObjectData, ObjectType } from "./classes/object.js";
import { Vec2 } from "./dto.js";
import { generateId } from "./helpers/generate-id.js";
import { MapLayer } from "./map-layer.js";
import { findRoute } from "./classes/routes.js";
import { Area } from "./objects/area.js";
import { Zone } from "./objects/zone.js";
import { MAX_CELLS, cellAt, normalizeCells, readSnapshot, snapshotOf } from "./helpers/grid-cells.js";

/** Where an edit or a read applies: a Scene document or its id. The viewed Scene when left out. */
interface SceneOption {
    scene?: any;
}

/** A point given to a builder: a position, or an object's id to link to. */
type PointOrId = Vec2 | string;

/** The parts of an object's data every builder takes. */
interface Common {
    /** Whether players see the object; true when left out. */
    revealed?: boolean;
    /**
     * The object's id: letters and digits, not only digits (the save keys objects by id, and a dot or a
     * "-=" in one would split it); a new one is made when left out, or when the map has it already.
     */
    id?: string;
}

/**
 * The scripting API, at `game.modules.get("point-crawl-and-zone-maps").api` (the guide, "Scripting").
 *
 * - Reading: `objects` and `get` hand back copies of a Scene's saved objects; `route` finds the travel
 *   route between two symbols.
 * - Editing: `add`, `update`, `delete`, `hide` and `reveal`. On the viewed Scene an edit is drawn at
 *   once (after a drag under way is dropped) and goes through the tools' undo record, so the tools see
 *   the objects and Ctrl+Z (or `undo`) takes the edit back, and Ctrl+Y (or `redo`) makes it again.
 *   Another Scene's map is saved directly, without an undo record.
 * - Building: `symbol`, `waypoint`, `line`, `label`, `area`, `zone` and `image` make an object's data,
 *   for `add`. Lines, labels and waypoints link to objects by id, and follow them as they move.
 * - Zones in play: `addTag` and `removeTag` change a zone's tags, each one edit.
 *
 * Only a user who may update the Scene (a Gamemaster) can edit it; anything else is refused before
 * anything is saved.
 */
/** The types that are zones: a name and tags. */
const ZONE_TYPES = ["zone", "gridZone"];

export class MapApi {
    // ---- reading

    /** Copies of every object saved on a Scene's map, in drawing order. */
    objects(options: SceneOption | string = {}): ObjectData[] {
        const scene = this._scene(options);
        return structuredClone(this._current(scene).objects);
    }

    /** A copy of one object's saved data, or null. */
    get(id: string, options: SceneOption | string = {}): ObjectData | null {
        return this.objects(options).find(o => o.id === id) ?? null;
    }

    /**
     * The travel route between two symbols or waypoints, by id: along linked lines, passing the
     * fewest waypoints, then the shortest. The ids of the waypoints passed and of the lines
     * travelled, in order, and its length in pixels; null when no lines join them.
     */
    route(from: string, to: string, options: SceneOption | string = {}): { waypoints: string[], lines: string[], length: number } | null {
        const scene = this._scene(options);
        const objects: ObjectType[] = this._viewed(scene)
            ? canvas.pczm.objects
            : MapLayer.buildObjects(this._current(scene).objects);
        const route = findRoute(objects, objects.find(o => o.id === from), objects.find(o => o.id === to));
        return route ? { waypoints: route.waypoints, lines: route.lines, length: route.length } : null;
    }

    /** Whether an id may key an object in the save: letters and digits, not only digits. */
    static validId(id: unknown): boolean {
        return typeof id === "string" && /^[A-Za-z0-9]{1,64}$/.test(id) && !/^\d+$/.test(id);
    }

    // ---- editing

    /** Put objects (data from the builders, or saved data) on a map; their ids, in the order given. */
    async add(data: ObjectData | ObjectData[], options: SceneOption = {}): Promise<string[]> {
        const list = (Array.isArray(data) ? data : [data]).map(d => structuredClone(d));
        const ids: string[] = [];
        await this._edit(options, (objects) => {
            const taken = new Set(objects.map(o => o.id));
            let sort = objects.reduce((m, o) => Math.max(m, o.sort ?? 0), 0);
            for (const d of list) {
                if (!d || typeof d !== "object") throw new Error("Point Crawl and Zone Maps: add takes an object's data");
                if (d.id != null && d.id !== "" && !MapApi.validId(d.id)) throw new Error(`Point Crawl and Zone Maps: an object's id is letters and digits, not only digits (got ${JSON.stringify(d.id)})`);
                if (!d.id || taken.has(d.id)) d.id = generateId();
                taken.add(d.id);
                d.sort = ++sort;
                d.isRevealed = d.isRevealed !== false;
                ids.push(d.id);
            }
            return [...objects, ...list];
        });
        return ids;
    }

    /**
     * Change objects: each change names an object by `id` and is merged into its data (so
     * `{ id, point: { point: [x, y] } }` moves a symbol). Their ids.
     */
    async update(changes: (Partial<ObjectData> & { id: string }) | (Partial<ObjectData> & { id: string })[], options: SceneOption = {}): Promise<string[]> {
        const list = Array.isArray(changes) ? changes : [changes];
        await this._edit(options, (objects) => {
            const byId = new Map(objects.map(o => [o.id, o]));
            for (const change of list) {
                const old = byId.get(change?.id);
                if (!old) throw new Error(`Point Crawl and Zone Maps: there is no object ${change?.id} to update`);
                if (change.type && change.type !== old.type) throw new Error("Point Crawl and Zone Maps: update cannot change an object's type");
                byId.set(old.id, foundry.utils.mergeObject(structuredClone(old), structuredClone(change), { inplace: false }));
            }
            return objects.map(o => byId.get(o.id));
        });
        return list.map(c => c.id);
    }

    /** Remove objects. A point linked to one of them stays where it is, unlinked, as with the tools. */
    async delete(ids: string | string[], options: SceneOption = {}): Promise<void> {
        const gone = new Set(Array.isArray(ids) ? ids : [ids]);
        await this._edit(options, (objects) => objects.filter(o => !gone.has(o.id)), gone);
    }

    async hide(ids: string | string[], options: SceneOption = {}): Promise<void> {
        await this._reveal(ids, false, options);
    }

    async reveal(ids: string | string[], options: SceneOption = {}): Promise<void> {
        await this._reveal(ids, true, options);
    }

    /**
     * Add a tag to a zone: trimmed, and not added when blank, already there (in any case) or the zone
     * has as many as it keeps. Whether it was added.
     */
    async addTag(id: string, tag: string, options: SceneOption = {}): Promise<boolean> {
        this._zoneData(id, options);
        return this._retag(id, options, tags => Zone.cleanTags([...tags, tag]));
    }

    /** Remove a tag from a zone (in any case). Whether it was there. */
    async removeTag(id: string, tag: string, options: SceneOption = {}): Promise<boolean> {
        this._zoneData(id, options);
        // Cut as a kept tag is, so a long one is found by the text it was added with.
        const key = Zone.tagKey(tag);
        return this._retag(id, options, tags => tags.filter(t => t.toLocaleLowerCase() !== key));
    }

    /**
     * Change a zone's tags within the edit, from the tags it has then (another edit queued before this
     * one may have changed them); whether they changed.
     */
    async _retag(id: string, options: SceneOption, change: (tags: string[]) => string[]): Promise<boolean> {
        let changed = false;
        await this._edit(options, (objects) => objects.map(o => {
            if (o.id !== id) return o;
            if (!ZONE_TYPES.includes((o as any).type)) throw new Error(`Point Crawl and Zone Maps: there is no zone ${id}`);
            const before = Zone.cleanTags((o as any).tags);
            const tags = change(before);
            changed = tags.length !== before.length;
            return changed ? { ...o, tags } as any : o;
        }));
        return changed;
    }

    /** Take back this user's last edit on the viewed Scene, as Ctrl+Z does. */
    async undo(): Promise<void> {
        await canvas.pczm?.undo();
    }

    /** Make again the edit last undone on the viewed Scene, as Ctrl+Y does; nothing after a new edit. */
    async redo(): Promise<void> {
        await canvas.pczm?.redo();
    }

    // ---- building

    /**
     * A symbol at a point. `symbol` is a CONFIG.pczm.symbols key; size 1 to 4; `link` a document's UUID;
     * `opacity` 0.05 to 1 (full when left out), as for waypoints, lines, labels and images.
     */
    symbol({ x, y, symbol, size, link, color, opacity, revealed, id }: { x: number, y: number, symbol?: string, size?: number, link?: string, color?: string, opacity?: number } & Common): ObjectData {
        return {
            ...this._common("symbol", revealed, id),
            point: { point: [x, y], sourceId: null, sourceT: null },
            symbol: symbol ?? Object.keys(CONFIG.pczm.symbols)[0],
            size: size ?? null,
            link: link ?? null,
            color: color ?? null,
            opacity: ObjectType.opacityOf(opacity)
        } as ObjectData;
    }

    /** A waypoint on a line, at `t` along it (0 its start, 1 its end). */
    waypoint({ line, t, symbol, size, link, color, opacity, revealed, id }: { line: string, t?: number, symbol?: string, size?: number, link?: string, color?: string, opacity?: number } & Common): ObjectData {
        return {
            ...this._common("waypoint", revealed, id),
            point: { point: null, sourceId: line, sourceT: t ?? 0.5 },
            symbol: symbol ?? Object.keys(CONFIG.pczm.waypoints)[0],
            size: size ?? null,
            link: link ?? null,
            color: color ?? null,
            opacity: ObjectType.opacityOf(opacity)
        } as ObjectData;
    }

    /**
     * A line from one point to another, each a position or an object's id to link to. With `via`
     * (positions between), or `smooth`, it is a smooth curve through them all; with `via` and
     * `smooth: false`, straight from corner to corner.
     */
    line({ from, to, via, style, smooth, size, color, opacity, revealed, id }: { from: PointOrId, to: PointOrId, via?: Vec2[], style?: string, smooth?: boolean, size?: number, color?: string, opacity?: number } & Common): ObjectData {
        const points = [this._point(from), ...(via ?? []).map(pt => this._point(pt)), this._point(to)];
        return {
            ...this._common("line", revealed, id),
            points,
            style: style ?? Object.keys(CONFIG.pczm.lineStyles)[0],
            smooth: smooth === false ? null : (points.length > 2 || smooth ? true : null),
            size: size ?? null,
            color: color ?? null,
            opacity: ObjectType.opacityOf(opacity)
        } as ObjectData;
    }

    /**
     * A label: at a point (`x`, `y`), or `on` an object (by id), linked to it and moved by `offset`
     * (above it when left out). `t` places it along a line it is on. Style: normal, bold, italic,
     * bolditalic; size 0.5 to 4.
     */
    label({ text, x, y, on, t, offset, style, size, link, rotation, color, opacity, revealed, id }: { text: string, x?: number, y?: number, on?: string, t?: number, offset?: Vec2, style?: string, size?: number, link?: string, rotation?: number, color?: string, opacity?: number } & Common): ObjectData {
        return {
            ...this._common("text", revealed, id),
            point: on ? { point: null, sourceId: on, sourceT: t ?? 0.5 } : { point: [x, y], sourceId: null, sourceT: null },
            offset: offset ?? (on ? [0, -50] : [0, 0]),
            text: String(text ?? ""),
            style: style ?? "normal",
            size: size ?? null,
            link: link ?? null,
            rotation: rotation ?? null,
            color: color ?? null,
            opacity: ObjectType.opacityOf(opacity)
        } as ObjectData;
    }

    /** An area: a polygon of three or more points, filled with a CONFIG.pczm.patterns pattern. */
    area({ points, pattern, color, opacity, over, revealed, id }: { points: Vec2[], pattern?: string, color?: string, opacity?: number, over?: boolean } & Common): ObjectData {
        return {
            ...this._common("area", revealed, id),
            points: points?.map(pt => [pt[0], pt[1]]),
            pattern: pattern ?? Object.keys(CONFIG.pczm.patterns)[0],
            color: color ?? null,
            opacity: Area.clampOpacity(opacity),
            over: over ? true : null
        } as ObjectData;
    }

    /**
     * A zone: a polygon of three or more points with a `name` drawn inside it and `tags` under the name;
     * solid by default. `link` a document's UUID, opened by a double-click as a symbol's is.
     */
    zone({ points, name, tags, pattern, color, opacity, over, link, revealed, id }: { points: Vec2[], name?: string, tags?: string[], pattern?: string, color?: string, opacity?: number, over?: boolean, link?: string } & Common): ObjectData {
        if (tags != null && !Array.isArray(tags)) throw new Error("Point Crawl and Zone Maps: a zone's tags are a list of words");
        return {
            ...this.area({ points, pattern: pattern ?? (CONFIG.pczm.patterns.solid ? "solid" : undefined), color, opacity, over, revealed, id }),
            type: "zone",
            name: Zone.cleanName(name),
            tags: Zone.cleanTags(tags),
            link: link ?? null
        } as ObjectData;
    }

    /**
     * An area painted on a Scene's grid (the viewed Scene's, or `scene`'s; a gridless Scene is refused):
     * `cells` as [i, j] grid offsets (row, column), or `points` turned into the cells they lie in.
     * `outline` "cells" draws a line around every cell; the outer border only by default. The grid is
     * kept with it, so it stays on its cells when the Scene's grid changes.
     */
    gridArea({ cells, points, outline, pattern, color, opacity, over, revealed, id, scene }: { cells?: [number, number][], points?: Vec2[], outline?: "cells" | null, pattern?: string, color?: string, opacity?: number, over?: boolean, scene?: any } & Common): ObjectData {
        const grid = snapshotOf(this._scene({ scene }).grid);
        if (!grid) throw new Error("Point Crawl and Zone Maps: a grid area or zone needs a Scene with a grid");
        const list: any = cells ?? points?.map(pt => cellAt(grid, [pt[0], pt[1]]));
        return {
            ...this._common("gridArea", revealed, id),
            cells: normalizeCells(list) ?? list,
            grid,
            outline: outline ?? null,
            pattern: pattern ?? Object.keys(CONFIG.pczm.patterns)[0],
            color: color ?? null,
            opacity: Area.clampOpacity(opacity),
            over: over ? true : null
        } as ObjectData;
    }

    /** A zone painted on a Scene's grid: a grid area with a `name`, `tags` and a `link`, solid by default. */
    gridZone({ cells, points, name, tags, outline, pattern, color, opacity, over, link, revealed, id, scene }: { cells?: [number, number][], points?: Vec2[], name?: string, tags?: string[], outline?: "cells" | null, pattern?: string, color?: string, opacity?: number, over?: boolean, link?: string, scene?: any } & Common): ObjectData {
        if (tags != null && !Array.isArray(tags)) throw new Error("Point Crawl and Zone Maps: a zone's tags are a list of words");
        return {
            ...this.gridArea({ cells, points, outline, pattern: pattern ?? (CONFIG.pczm.patterns.solid ? "solid" : undefined), color, opacity, over, revealed, id, scene }),
            type: "gridZone",
            name: Zone.cleanName(name),
            tags: Zone.cleanTags(tags),
            link: link ?? null
        } as ObjectData;
    }

    /**
     * The viewed scene's map, or a rectangle of it, as an image Blob: `rect` ({ x, y, width, height },
     * the scene by default), `scale` 1, 2 or 4, `background` "transparent", "white" or "scene", `hidden`
     * (include hidden objects), `type` "image/png" or "image/webp".
     */
    async exportImage(options: any = {}): Promise<Blob> {
        // A client with the canvas turned off has no map to draw.
        if (!canvas?.pczm) throw new Error(game.i18n.localize("pczm.export.notDrawn"));
        return canvas.pczm.exportImage(options);
    }

    /** A picture under the map's lines: at `x`, `y`, `width`, `height`, or with `fit`, covering the Scene. */
    image({ src, x, y, width, height, fit, opacity, revealed, id, scene }: { src: string, x?: number, y?: number, width?: number, height?: number, fit?: boolean, opacity?: number, scene?: any } & Common): ObjectData {
        let rect = [x, y, width, height];
        if (fit) {
            const s = this._scene({ scene }).dimensions.sceneRect;
            rect = [s.x, s.y, s.width, s.height];
        }
        return { ...this._common("image", revealed, id), src, rect, rotation: null, opacity: ObjectType.opacityOf(opacity) } as ObjectData;
    }

    // ---- internals

    _common(type: string, revealed: boolean | undefined, id: string | undefined): ObjectData {
        return { id: id ?? generateId(), type, isRevealed: revealed !== false };
    }

    /** A zone's saved data, by id; refused when there is no such zone. */
    _zoneData(id: string, options: SceneOption): any {
        const data: any = this.get(id, options);
        if (!ZONE_TYPES.includes(data?.type)) throw new Error(`Point Crawl and Zone Maps: there is no zone ${id}`);
        return data;
    }

    _point(pt: PointOrId) {
        return typeof pt === "string"
            ? { point: null, sourceId: pt, sourceT: 0 }
            : { point: [pt[0], pt[1]], sourceId: null, sourceT: null };
    }

    async _reveal(ids: string | string[], revealed: boolean, options: SceneOption) {
        const list = Array.isArray(ids) ? ids : [ids];
        await this.update(list.map(id => ({ id, isRevealed: revealed })), options);
    }

    _scene(options: SceneOption | string | undefined): any {
        const given = typeof options === "string" ? options : options?.scene;
        const scene = typeof given === "string" ? game.scenes.get(given) : given ?? canvas.scene;
        if (!scene) throw new Error("Point Crawl and Zone Maps: there is no such Scene");
        return scene;
    }

    _viewed(scene: any): boolean {
        // Not before the layer has read the Scene: while it is drawn again it holds no objects. An
        // edit then is saved straight to the Scene; the read finds it, or, answered after the read,
        // the layer takes it in (its updateScene hook).
        return scene === canvas.scene && !!canvas.pczm?.loaded;
    }

    /** A Scene's map as saved, or as the canvas holds it when viewed (with edits not yet saved). */
    _current(scene: any): { objects: ObjectData[], [key: string]: any } {
        if (this._viewed(scene)) return structuredClone(canvas.pczm.serialized);
        const saved = MapLayer.readFlag(scene);
        return structuredClone(saved ?? { objects: [], ...MapLayer.settingsOf({}) });
    }

    /** Edits waiting on a Scene that is not viewed, by Scene id: the last of each Scene's chain. */
    static _queues = new Map<string, Promise<void>>();

    /**
     * Change a Scene's objects. The viewed Scene's map takes the edit at once (after a drag under way is
     * dropped); a Scene not viewed is read from its flag and written back, one edit at a time, so an
     * edit reads what the one before wrote (made at the same moment, the second wrote its object over
     * the first's change).
     */
    async _edit(options: SceneOption, change: (objects: ObjectData[]) => ObjectData[], gone?: Set<string>) {
        const scene = this._scene(options);
        if (this._viewed(scene)) return this._editNow(scene, change, gone);
        const queues = MapApi._queues;
        const run = (queues.get(scene.id) ?? Promise.resolve()).then(() => this._editNow(scene, change, gone));
        const last = run.catch(() => {});
        queues.set(scene.id, last);
        last.then(() => { if (queues.get(scene.id) === last) queues.delete(scene.id); });
        return run;
    }

    /**
     * One edit of a map: `change` takes the objects' data and gives the new list. `gone` names
     * objects being removed, whose linked points are pinned first. The result is built into objects
     * and checked before anything is saved; then the viewed Scene's layer takes it (drawn, recorded
     * for undo, saved), or another Scene's flag is updated.
     */
    async _editNow(scene: any, change: (objects: ObjectData[]) => ObjectData[], gone?: Set<string>) {
        if (!scene.canUserModify(game.user, "update")) {
            throw new Error(`Point Crawl and Zone Maps: ${game.user.name} may not edit the map of ${scene.name}`);
        }
        // A drag under way on the viewed map holds the objects it moves, and its drop saves them:
        // the edit waits until the drag is dropped or cancelled, then reads the map as it was left.
        // Taken at once, it saved the half-way positions, and the drop was lost.
        while (this._viewed(scene) && canvas.pczm.interactionData?.isDragging) await canvas.pczm.dragEnd();
        const current = this._current(scene);
        let objects = current.objects;
        if (gone?.size) {
            const built = MapLayer.buildObjects(objects);
            const removed = new Set(built.filter(o => gone.has(o.id)));
            for (const o of built) if (!removed.has(o)) o.releaseConstraints(removed);
            objects = built.map(o => o.serialized);
        }
        const before = new Map(objects.map(o => [o.id, JSON.stringify(o)]));
        const next = change(objects);
        let built: ObjectType[];
        try {
            built = MapLayer.buildObjects(next);
        } catch (err) {
            throw new Error(`Point Crawl and Zone Maps: an object's data could not be read (${err?.message ?? err})`);
        }
        // Only what this edit adds or changes: a map may hold another build's objects, kept as they are.
        const byId = new Map(next.map(d => [d.id, d]));
        for (const o of built) {
            const d = byId.get(o.id);
            if (before.get(o.id) !== JSON.stringify(d)) MapApi._check(o, d);
        }
        // A point given as a link only is saved with the point it is linked to, as the tools save it.
        for (const o of built) {
            for (const cp of o.constrainedPoints) {
                if (cp && !cp.unconstrainedPoint && cp.sourceObject) {
                    const pt = cp.point;
                    if (pt) cp.unconstrainedPoint = [pt[0], pt[1]];
                }
            }
        }
        const data = { ...current, objects: built.map(o => o.serialized) };

        if (this._viewed(scene)) {
            await canvas.pczm.applyEdit(data);
            return;
        }
        const from = MapLayer.readFlag(scene);
        // Compared as this build writes objects: a map saved before 1.1.0 holds no opacity key, so every
        // object on it differed, and the first edit sent the whole map back.
        const saved = from && { ...from, objects: MapLayer.buildObjects(from.objects ?? []).map(o => o.serialized) };
        const update = MapLayer.flagUpdate(saved, data as any);
        // Another package's preUpdateScene hook can refuse the update: core then resolves to nothing.
        if (update && !(await scene.update(update, { diff: false, render: false }))) {
            throw new Error(`Point Crawl and Zone Maps: the map of ${scene.name} was not saved: the update was refused`);
        }
    }

    /**
     * Whether an object's links lead back to it: a point linked to the object itself, or to an object
     * whose own links reach it. Such a point is placed by asking itself where it is, without end.
     */
    static _linksBack(o: ObjectType): boolean {
        const seen = new Set<ObjectType>();
        const next = (obj: ObjectType) => obj.constrainedPoints.map(cp => cp?.sourceObject).filter(Boolean) as ObjectType[];
        const stack = next(o);
        while (stack.length) {
            const source = stack.pop()!;
            if (source === o) return true;
            if (seen.has(source)) continue;
            seen.add(source);
            stack.push(...next(source));
        }
        return false;
    }

    /** Refuse an object this build cannot draw: an unknown type, or one missing what it is drawn from. */
    static _check(o: ObjectType, data: any) {
        const type = data?.type;
        if (!CONFIG.pczm.objectTypes[type]) throw new Error(`Point Crawl and Zone Maps: unknown object type "${type}"`);
        const isPoint = (pt: any) => Array.isArray(pt) && pt.length === 2 && pt.every((v: any) => Number.isFinite(v));
        const cps = o.constrainedPoints;
        if (MapApi._linksBack(o)) {
            throw new Error(`Point Crawl and Zone Maps: a ${type} cannot be linked to itself, or to an object linked to it`);
        }
        for (const cp of cps) {
            if (cp?.sourceObject && cp.sourceT !== undefined && !Number.isFinite(cp.sourceT)) {
                throw new Error(`Point Crawl and Zone Maps: a link's position along an object (sourceT) is a number`);
            }
            // A link to an object that gives no point of its own (another build's) needs a point beside it.
            if (!cp || !isPoint(cp.point)) {
                throw new Error(`Point Crawl and Zone Maps: a ${type} needs a point, or the id of an object on the map to link to`);
            }
        }
        if (type === "text" && !isPoint(data.offset)) throw new Error("Point Crawl and Zone Maps: a label's offset is two numbers, [x, y]");
        if (data.sort != null && !Number.isFinite(data.sort)) throw new Error("Point Crawl and Zone Maps: an object's sort is a number");
        if (ZONE_TYPES.includes(type) && data.tags != null && !Array.isArray(data.tags)) throw new Error("Point Crawl and Zone Maps: a zone's tags are a list of words");
        if (type === "gridArea" || type === "gridZone") {
            const cells = data.cells;
            if (!Array.isArray(cells) || !cells.length || cells.length > MAX_CELLS || !normalizeCells(cells)) {
                throw new Error(`Point Crawl and Zone Maps: a grid area or zone needs 1 to ${MAX_CELLS} cells, each [i, j], two whole numbers`);
            }
            if (!readSnapshot(data.grid)) throw new Error("Point Crawl and Zone Maps: a grid area or zone needs the grid it is painted on: { type: 1 to 5, size }");
            if (data.outline != null && data.outline !== "cells") throw new Error('Point Crawl and Zone Maps: a grid area\'s outline is "cells" or null');
        }
        if (type === "line" && cps.length < 2) throw new Error("Point Crawl and Zone Maps: a line needs two points");
        if ((type === "area" || type === "zone") && !(Array.isArray(data.points) && data.points.length >= 3 && data.points.every(isPoint))) {
            throw new Error(`Point Crawl and Zone Maps: a${type === "area" ? "n" : ""} ${type} needs three or more points`);
        }
        if (type === "image" && !(typeof data.src === "string" && data.src && Array.isArray(data.rect) && data.rect.length === 4 && data.rect.every((v: any) => Number.isFinite(v)))) {
            throw new Error("Point Crawl and Zone Maps: an image needs a src and a rect [x, y, width, height]");
        }
    }
}
