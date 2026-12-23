import { ObjectType, UnknownObject } from "./classes/object.js";
import type { ObjectData } from "./classes/object.js";
import type { Vec2 } from "./dto.js";
import { FLAG_MAP, FLAG_OBJECTS, MODULE_ID } from "./constants.js";
import { MAX_CELLS, normalizeCells, readSnapshot, snapshotOf } from "./helpers/grid-cells.js";

/*
 * The save format: a map as a Scene holds it, read, compared and turned into updates. Needs no
 * canvas. MapLayer keeps readFlag, buildObjects and colorOf as statics too, which probes call.
 */

/** What the key names: a Region map (settlements, sites, dangers, a waypoint a day's ride) or a Site map. */
export type MapKind = "region" | "site";

export interface LayerData {
    objects: ObjectData[];
    // The content color, "#rrggbb". Maps saved before it existed have only isLightMode.
    color?: string;
    // Saved beside the color as its nearest of white (true) and black, for builds that know only those.
    isLightMode?: boolean;
    symbolScale?: number;
    labelFont?: string;
    /** The halo behind symbols and labels: true when on, null when off. */
    halo?: boolean | null;
    /** The halo's color, "#rrggbb", or null for the content color's opposite. */
    haloColor?: string | null;
    /** The theme last picked (a CONFIG.pczm.themes key), or null for none. */
    theme?: string | null;
    /** A Site map, or null for a Region map (the default). */
    mapKind?: MapKind | null;
}

/** The settings part of a map as settingsOf writes it (flags.point-crawl-and-zone-maps.map). */
export interface MapSettings {
    color: string;
    isLightMode: boolean;
    symbolScale: number | undefined;
    labelFont: string | undefined;
    halo: true | null;
    haloColor: string | null;
    theme: string | null;
    mapKind: MapKind | null;
}

export const DEFAULT_COLOR = "#000000";

/** A saved map's color: its own, or, saved before there was one, the black or white it had. */
export function colorOf(data: { color?: string, isLightMode?: boolean } | undefined): string {
    return ObjectType.colorOf(data?.color) ?? (data?.isLightMode ? "#ffffff" : DEFAULT_COLOR);
}

/** The highest drawing order among objects (0 for none): a new one goes above it. */
export function topSort(objects: { sort?: number }[]): number {
    return objects.reduce((m, o) => Math.max(m, o.sort ?? 0), 0);
}

/** Whether a color is nearer white than black, by its luma. */
export function isLight(color: string | number): boolean {
    const [r, g, b] = foundry.utils.Color.from(color).rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
}

/** A saved halo color, or null (automatic) when there is none or it is not a color. */
export function haloColorOf(c: any): string | null {
    return ObjectType.colorOf(c);
}

/** The settings part of a map, as it is saved in flags.point-crawl-and-zone-maps.map. */
export function settingsOf(data: { color?: string, isLightMode?: boolean, symbolScale?: number, labelFont?: string, halo?: boolean | null, haloColor?: string | null, theme?: string | null, mapKind?: string | null } | undefined): MapSettings {
    const color = colorOf(data);
    return {
        color, isLightMode: isLight(color), symbolScale: data?.symbolScale, labelFont: data?.labelFont,
        halo: data?.halo ? true : null,
        haloColor: haloColorOf(data?.haloColor),
        theme: typeof data?.theme === "string" && data.theme ? data.theme : null,
        mapKind: data?.mapKind === "site" ? "site" : null
    };
}

/**
 * preUpdateScene: when a Scene is resized with autoReposition (its config window sets it when
 * the Scene has a background), core moves every placeable to keep its place on the background.
 * Move the map the same way, in the same update; it used to stay put and slide off its places.
 * Runs after core's own _preUpdate, so the transform is core's: scale by the size change, then
 * offset to the new Scene rectangle.
 */
export function onPreUpdateScene(scene: any, changed: any, options: any) {
    // The map's objects, or its whole flag, removed or replaced whole: the ids the Scene holds now, in
    // the update's options, which every client's updateScene hook receives (it reads the Scene only
    // after the update). By Scene id, as one update of several Scenes shares its options.
    const flag = changed?.flags?.[MODULE_ID];
    // Foundry 14.368 hands a nested '-=objects' or '==objects' key over as written; later builds have
    // made it an operator by now.
    const legacy = !!flag && typeof flag === "object" && !isOperator(flag) && ("-=objects" in flag || "==objects" in flag);
    if (options && (isOperator(flag) || isOperator(flag?.objects) || legacy)) {
        options[OBJECTS_BEFORE] = { ...options[OBJECTS_BEFORE], [scene.id]: (readFlag(scene)?.objects ?? []).map(o => o.id) };
    }
    if (!options?.autoReposition) return;
    const data = readFlag(scene);
    if (!data?.objects?.length) return;

    const dims: Record<string, any> = {};
    for (const key of ["width", "height", "padding", "shiftX", "shiftY", "grid"]) {
        if (key in changed) dims[key] = foundry.utils.deepClone(changed[key]);
    }
    const updated = scene.clone(dims);
    const sx = updated.width / scene.width;
    const sy = updated.height / scene.height;
    const ox = updated.dimensions.sceneX - sx * scene.dimensions.sceneX;
    const oy = updated.dimensions.sceneY - sy * scene.dimensions.sceneY;
    if (![sx, sy, ox, oy].every(Number.isFinite) || (sx === 1 && sy === 1 && ox === 0 && oy === 0)) return;

    const move = ([x, y]: Vec2): Vec2 => [x * sx + ox, y * sy + oy];
    const unmap = ([x, y]: Vec2): Vec2 => [(x - ox) / sx, (y - oy) / sy];
    // Grid areas and zones: moved by whole cells on their own grid when the Scene only moved (a grid
    // size change moves it when its padding, whole cells, comes out different: they keep their grid as
    // after any grid change, and the grid notice counts them). When it was scaled, put on the Scene's
    // new grid, covering the ground they covered, unless that takes more cells than one may have: then
    // moved by whole cells on their own grid too.
    const grid = snapshotOf(updated.grid);
    const objects = data.objects.map(o => {
        const cls = CONFIG.pczm.objectTypes[o?.type];
        if (cls?.resampleData && grid && (sx !== 1 || sy !== 1)) {
            const next = cls.resampleData(o, grid, move, unmap);
            if (next) return next;
        }
        return cls ? cls.moveData(o, move) : o;
    });
    // Only the points move, and every object's keys stay the same, so a plain merge is exact.
    for (const o of objects) foundry.utils.setProperty(changed, `${FLAG_OBJECTS}.${o.id}`, o);
}

/**
 * The map saved on a Scene, sorted for drawing, or undefined when it has none.
 * `flags.point-crawl-and-zone-maps.objects` holds each object under its own id and `flags.point-crawl-and-zone-maps.map` the
 * settings, so a save sends only the objects it changed and the server merges saves of different
 * objects from different Gamemasters. Settings saved before anything is drawn leave only `map`.
 */
export function readFlag(scene: any): LayerData | undefined {
    const flag = scene?.flags?.[MODULE_ID];
    if (!flag?.objects && !flag?.map) return undefined;
    const objects = Object.entries((flag.objects ?? {}) as Record<string, ObjectData>)
        .filter(([key, o]) => isObjectEntry(key, o))
        .map(([, o]) => o)
        .sort(compareSort);
    return { ...(flag.map ?? {}), objects };
}

/**
 * Whether an entry of `flags.point-crawl-and-zone-maps.objects` is an object: it has a type and is filed under its
 * own id. An edit merged into a key another Gamemaster's save had just deleted leaves only the
 * edited keys there, with neither.
 */
export function isObjectEntry(key: string, o: any): boolean {
    return !!o && typeof o === "object" && typeof o.type === "string" && o.id === key;
}

/** Deletions for every entry of a Scene's `flags.point-crawl-and-zone-maps.objects` that is not an object. */
export function strayDeletions(scene: any): Record<string, any> {
    const update: Record<string, any> = {};
    for (const [key, o] of Object.entries(scene?.flags?.[MODULE_ID]?.objects ?? {})) {
        if (!isObjectEntry(key, o)) Object.assign(update, deletion(FLAG_OBJECTS, key));
    }
    return update;
}

export function compareSort(a: { sort?: number, id: string }, b: { sort?: number, id: string }): number {
    return ((a.sort ?? 0) - (b.sort ?? 0)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** The update that takes a Scene's map from one state to the next, or null when nothing differs. */
export function flagUpdate(from: LayerData | undefined, to: LayerData): Record<string, any> | null {
    const update: Record<string, any> = {};
    const before = new Map((from?.objects ?? []).map(o => [o.id, o]));
    for (const o of to.objects) {
        const was = before.get(o.id);
        before.delete(o.id);
        // Key by key, in any order (a stored object keeps its keys where an older build put them).
        if (!was || !foundry.utils.equals(was, o)) update[`${FLAG_OBJECTS}.${o.id}`] = o;
    }
    for (const id of before.keys()) Object.assign(update, deletion(FLAG_OBJECTS, id));
    const settings = settingsOf(to);
    const oldSettings = from && settingsOf(from);
    if (JSON.stringify(settings) !== JSON.stringify(oldSettings)) update[FLAG_MAP] = settings;
    return Object.keys(update).length ? update : null;
}

/** Remove a key in an update (Foundry 14's ForcedDeletion operator). */
export function deletion(parent: string, key: string): Record<string, any> {
    return { [`${parent}.${key}`]: new foundry.data.operators.ForcedDeletion() };
}

/**
 * Whether a value in an update, or in its changes as an updateScene hook receives them, is one of
 * Foundry 14's operators: a ForcedDeletion (the key removed) or a ForcedReplacement (replaced whole).
 * The changes keep the operator in place of the key's value, so the key names no object.
 */
export function isOperator(value: any): boolean {
    return value instanceof foundry.data.operators.DataFieldOperator;
}

/** The update option onPreUpdateScene keeps the map's object ids in, by Scene id, when it is removed whole. */
const OBJECTS_BEFORE = "pczmObjectsBefore";

/**
 * pczmObjectsChanged (scene, { changed, deleted, settings, userId }) for every save of a map, by
 * any user, on any Scene: the ids of the objects saved and of those removed, and whether the map's
 * settings were saved. A map replaced or removed whole names every object: those it holds now, and
 * those it held before (onPreUpdateScene keeps them in the update's options).
 */
export function announceChanges(scene: any, changes: any, userId: string, options?: any) {
    const saved = readFlag(scene);
    const present = new Set((saved?.objects ?? []).map(o => o.id));
    const whole = !changes.objects && !changes.map;
    const prior = options?.[OBJECTS_BEFORE]?.[scene?.id];
    const before: string[] = Array.isArray(prior) ? prior.filter(id => typeof id === "string") : [];
    const named = whole || isOperator(changes) || isOperator(changes.objects)
        ? [...new Set([...before, ...present])]
        : Object.keys(changes.objects ?? {}).map(k => k.replace(/^-=/, ""));
    Hooks.callAll("pczmObjectsChanged", scene, {
        changed: named.filter(id => present.has(id)),
        deleted: named.filter(id => !present.has(id)),
        settings: "map" in changes || whole,
        userId
    });
}

/**
 * Objects from their saved data, in drawing order, with their links resolved by id. Needs no
 * canvas, so the API builds a Scene's map with it whether the Scene is viewed or not.
 */
export function buildObjects(data: ObjectData[], unreadable: Map<string, unknown> = new Map()): ObjectType[] {
    const sorted = [...data]
        .map((o, i) => ({ ...o, sort: o?.sort ?? i }))
        .sort(compareSort);
    const kept = (o: ObjectData, err: unknown) => Object.assign(new UnknownObject(o.id), { unreadable: err ?? new Error("unreadable") });
    const create = (o: ObjectData): ObjectType => {
        if (unreadable.has(o.id)) return kept(o, unreadable.get(o.id));
        try {
            return ObjectType.create(o);
        } catch (err) {
            return kept(o, err);
        }
    };
    const objectEntries: [ObjectType, ObjectData][] = sorted.map(o => [create(o), o]);
    // A link to an object of a type this build does not know is kept, and drawn at the point
    // saved with it (UnknownObject gives no point of its own).
    // No prototype: a link's id is looked up as a key, and "constructor" is no object of the map.
    const objectMap = Object.assign(Object.create(null), Object.fromEntries(objectEntries.map(([obj]) => [obj.id, obj])));
    // An entry of a known type in a shape this build cannot read (another package wrote the flag, or
    // a later build changed a field) is kept as saved and not drawn, as an unknown type is. Before,
    // it stopped the whole canvas from drawing. The map is built again with it so, for its links.
    // The store says so in the console; checkObject refuses one given to the API or the relay.
    const failed = new Map<string, unknown>();
    for (const [obj, data] of objectEntries) {
        try {
            obj.deserialize(data, objectMap);
        } catch (err) {
            if (!unreadable.has(obj.id)) failed.set(obj.id, err);
        }
    }
    if (failed.size) return buildObjects(data, new Map([...unreadable, ...failed]));
    return objectEntries.map(o => o[0]);
}

/** The types that are zones: a name and tags. */
export const ZONE_TYPES = ["zone", "gridZone"];

/**
 * Whether an id may key an object in the save: letters and digits, not only digits, and no name every
 * script object has (hasOwnProperty, constructor): Foundry's update of an object stored under one fails.
 */
export function validId(id: unknown): boolean {
    return typeof id === "string" && /^[A-Za-z0-9]{1,64}$/.test(id) && !/^\d+$/.test(id) && !(id in Object.prototype);
}

/** The longest text a label may hold. */
const MAX_TEXT = 10000;

/**
 * Whether an object's links lead back to it: a point linked to the object itself, or to an object
 * whose own links reach it. Such a point is placed by asking itself where it is, without end.
 */
export function linksBack(o: ObjectType): boolean {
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
export function checkObject(o: ObjectType, data: any) {
    const type = data?.type;
    if (!CONFIG.pczm.objectTypes[type]) throw new Error(`Point Crawl and Zone Maps: unknown object type "${type}"`);
    // A known type in a shape this build could not read (buildObjects kept it, as it keeps a saved one).
    if (o instanceof UnknownObject) {
        const why = (o.unreadable as any)?.message ?? String(o.unreadable);
        throw new Error(`Point Crawl and Zone Maps: this ${type} could not be read: ${why}`);
    }
    const isPoint = (pt: any) => Array.isArray(pt) && pt.length === 2 && pt.every((v: any) => Number.isFinite(v));
    const cps = o.constrainedPoints;
    if (linksBack(o)) {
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
    // Kept as given and drawn by name: anything but text would break every client's map.
    const name = (v: any) => v == null || typeof v === "string";
    if ((type === "text" || ZONE_TYPES.includes(type)) && !name(data.font)) throw new Error("Point Crawl and Zone Maps: a font is a name, or null for the map's label font");
    if (ZONE_TYPES.includes(type) && data.nameSize != null && !Number.isFinite(data.nameSize)) throw new Error("Point Crawl and Zone Maps: a zone's nameSize is a number, or null");
    if (type === "text" && !(typeof data.text === "string" && data.text.length <= MAX_TEXT && name(data.style))) {
        throw new Error(`Point Crawl and Zone Maps: a label's text is text, at most ${MAX_TEXT} characters, and its style a name`);
    }
    if ((type === "symbol" || type === "waypoint") && typeof data.symbol !== "string") throw new Error(`Point Crawl and Zone Maps: a ${type}'s symbol is a name`);
    if (type === "line" && !name(data.style)) throw new Error("Point Crawl and Zone Maps: a line's style is a name");
    if (["area", "zone", "gridArea", "gridZone"].includes(type) && !name(data.pattern)) throw new Error("Point Crawl and Zone Maps: an area's pattern is a name");
    if (data.sort != null && !Number.isFinite(data.sort)) throw new Error("Point Crawl and Zone Maps: an object's sort is a number");
    if (ZONE_TYPES.includes(type) && data.tags != null && !Array.isArray(data.tags)) throw new Error("Point Crawl and Zone Maps: a zone's tags are a list of words");
    if (ZONE_TYPES.includes(type) && data.namePoint != null && !isPoint(data.namePoint)) throw new Error("Point Crawl and Zone Maps: a zone's namePoint is two numbers, [x, y], or null");
    if (["area", "zone"].includes(type) && data.ellipse != null && typeof data.ellipse !== "boolean") throw new Error("Point Crawl and Zone Maps: an area's ellipse is true or null");
    if (type === "gridArea" || type === "gridZone") {
        if (data.ellipse) throw new Error("Point Crawl and Zone Maps: a grid area or zone is cells, never an ellipse");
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
