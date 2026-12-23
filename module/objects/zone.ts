import type { ConstrainedPoint } from "../classes/constrained-point.js";
import { ObjectDrawLayers, ObjectIdMapping, ObjectType, PointMover } from "../classes/object.js";
import { AdjustmentPoint, NAME_HANDLE, PointType, Vec2 } from "../dto.js";
import { poleOfInaccessibility } from "../helpers/utils.js";
import { isLight } from "../map-data.js";
import { Area, AreaData } from "./area.js";
import { Text } from "./text.js";

export interface ZoneData extends AreaData {
    /** The zone's name, drawn inside it; "" for none. */
    name: string;
    /** Short tags drawn under the name ("slippery", "on fire"), added and removed during play. */
    tags: string[];
    /** The UUID of a document it links to, or null. */
    link?: string | null;
    /** Where its name and tags are centred, placed by hand; null: in the middle (its pole). */
    namePoint?: Vec2 | null;
    /** 0.5 to 12, multiplying its name's size and its tags'; null at 1. */
    nameSize?: number | null;
    /** The label font its name and tags are drawn in (a CONFIG.pczm.labelFonts name), or null for the map's. */
    font?: string | null;
}

/**
 * A zone of a zone map: an area with a name and tags, drawn inside it. Tokens stand anywhere in a zone;
 * zones that touch are next to each other, so a zone map draws no lines between them. The tags say what
 * a zone is like now, and change as play goes.
 */
export class Zone extends Area {
    static type = "zone"
    // The user knows it as an area (the Grimwild book's word), in the Layers window's Areas row.
    static group = "areas"

    /** The most tags a zone keeps, and the longest a tag or a name may be. */
    static MaxTags = 12;
    static MaxTagLength = 40;
    static MaxNameLength = 80;
    /** From this opacity on, an even fill hides a name in the zone's own color. */
    static StrongFill = 0.5;

    name = "";
    tags: string[] = [];
    /** The UUID of a document this zone opens (DocumentLinks), or null. */
    link: string | null = null;
    /** Where its name and tags are centred, placed with the adjust tool; null: in the middle. */
    namePoint: Vec2 | null = null;
    /** How big its name and tags are drawn, times their usual size (the menu's Name size slider). */
    nameSize = 1;

    /** Drawn this redraw (the layer's display cache owns them), or undefined when not drawn. */
    nameSprite: any;
    tagsSprite: any;

    _poleKey: string;
    _pole: { point: Vec2, distance: number };

    get fontable(): boolean {
        return true;
    }

    /** A name size within a label's range, in quarter steps; anything unreadable is 1. */
    static clampNameSize(size: any): number {
        return ObjectType.sizeWithin(Text.SizeRange, size);
    }

    /** A name as kept: one line, spaces collapsed, trimmed, cut to the longest allowed. */
    static cleanName(value: any): string {
        return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, Zone.MaxNameLength);
    }

    /** What a tag is matched by: cleaned and cut as a kept one is, in lower case. */
    static tagKey(value: any): string {
        return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, Zone.MaxTagLength).toLocaleLowerCase();
    }

    /** Tags as kept: each one cleaned like a name, no blanks, no repeats (in any case), at most MaxTags. */
    static cleanTags(value: any): string[] {
        const list = Array.isArray(value) ? value : [];
        const seen = new Set<string>();
        const tags: string[] = [];
        for (const raw of list) {
            const tag = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, Zone.MaxTagLength);
            const key = tag.toLocaleLowerCase();
            if (!tag || seen.has(key)) continue;
            seen.add(key);
            tags.push(tag);
            if (tags.length >= Zone.MaxTags) break;
        }
        return tags;
    }

    construct(points: Vec2[], pattern: string, name: string = "", tags: string[] = []) {
        super.construct(points, pattern);
        this.name = Zone.cleanName(name);
        this.tags = Zone.cleanTags(tags);
    }

    deserialize(data: ZoneData, objectMap: ObjectIdMapping) {
        super.deserialize(data, objectMap);
        this.name = Zone.cleanName(data.name);
        this.tags = Zone.cleanTags(data.tags);
        this.link = typeof data.link === "string" && data.link ? data.link : null;
        this.namePoint = Zone.readPoint(data.namePoint);
        this.nameSize = Zone.clampNameSize(data.nameSize);
    }

    get serialized(): ZoneData {
        return { ...super.serialized, ...{
            name: this.name,
            tags: [...this.tags],
            link: this.link,
            namePoint: this.namePoint ? [this.namePoint[0], this.namePoint[1]] : null,
            nameSize: this.nameSize === 1 ? null : this.nameSize,
            font: this.font
        }};
    }

    /** A saved name point: two numbers, or null. */
    static readPoint(value: any): Vec2 | null {
        return Array.isArray(value) && value.length === 2 && value.every((v: any) => Number.isFinite(v)) ? [value[0], value[1]] : null;
    }

    /** Its saved data moved (a paste, a Scene resize): its corners, and a placed name with them. */
    static moveData(data: ZoneData, move: PointMover): ZoneData {
        const moved = super.moveData(data, move) as ZoneData;
        const np = Zone.readPoint(data.namePoint);
        return np ? { ...moved, namePoint: move(np) } : moved;
    }

    /** Where its name and tags are drawn now: where they were placed, or the middle. */
    get namePlace(): Vec2 {
        return this.namePoint ?? this.pole.point;
    }

    /** The adjust tool's handles: its corners (an ellipse's sides), and its name when it shows one. */
    getHandles(): AdjustmentPoint[] {
        const handles = super.getHandles();
        if (this.hasShape && (this.name || this.tags.length)) handles.push(new AdjustmentPoint(PointType.line, this, NAME_HANDLE, [...this.namePlace] as Vec2, false));
        return handles;
    }

    /** A move with the select tool takes a placed name along; one in the middle follows the shape by itself. */
    getMovePoints(): AdjustmentPoint[] {
        const pts = super.getMovePoints();
        if (this.namePoint) pts.push(new AdjustmentPoint(PointType.line, this, NAME_HANDLE, [...this.namePoint] as Vec2, false));
        return pts;
    }

    setAdjustmentPoint(index: number, point: ConstrainedPoint, isFinal: boolean): boolean {
        if (index !== NAME_HANDLE) return super.setAdjustmentPoint(index, point, isFinal);
        this.namePoint = [point.point[0], point.point[1]];
        return true;
    }

    /** Scaled (the size slider, ] and [) with a placed name keeping its place within the zone's bounds. */
    scale(factor: number, from: Vec2[] = this.points) {
        const np = this.namePoint, b0 = Zone._bounds(this.points);
        super.scale(factor, from);
        const b1 = Zone._bounds(this.points);
        if (!np || !b0 || !b1) return;
        const round = (v: number) => Math.round(v * 100) / 100;
        this.namePoint = [round(b1.x + (np[0] - b0.x) / b0.w * b1.w), round(b1.y + (np[1] - b0.y) / b0.h * b1.h)];
    }

    static _bounds(points: Vec2[]): { x: number, y: number, w: number, h: number } | null {
        if (!points?.length) return null;
        const xs = points.map(pt => pt[0]), ys = points.map(pt => pt[1]);
        const b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
        return b.w > 0 && b.h > 0 ? b : null;
    }

    /** Add a tag; whether it was added (not blank, not there already, room for it). */
    addTag(tag: string): boolean {
        const next = Zone.cleanTags([...this.tags, tag]);
        if (next.length === this.tags.length) return false;
        this.tags = next;
        return true;
    }

    /** Remove a tag (in any case); whether it was there. */
    removeTag(tag: string): boolean {
        const key = Zone.tagKey(tag);
        const next = this.tags.filter(t => t.toLocaleLowerCase() !== key);
        if (next.length === this.tags.length) return false;
        this.tags = next;
        return true;
    }

    /** What hovering the zone shows: its name, then its tags on one line. */
    get hoverText(): string[] {
        return [this.name, this.tags.join(" · ")].filter(s => s);
    }

    /** Where the name goes, worked out again only when the shape changes. */
    get pole(): { point: Vec2, distance: number } {
        const key = JSON.stringify(this.points);
        if (this._poleKey !== key) {
            const xs = this.points.map(pt => pt[0]), ys = this.points.map(pt => pt[1]);
            const size = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
            this._pole = poleOfInaccessibility(this.points, Math.max(1, size / 100));
            this._poleKey = key;
        }
        return this._pole;
    }

    /** Whether its name is on the zone, not placed beside it. */
    get _nameInside(): boolean {
        return this.testSelection(this.namePlace);
    }

    /** Whether its name stands on a fill too strong to show it in the zone's color (not one placed beside the zone). */
    get _onStrongFill(): boolean {
        return !!CONFIG.pczm.patterns[this.pattern]?.even && this.fillAlpha >= Zone.StrongFill && this._nameInside;
    }

    _textOptions(scale: number, width: number): any {
        const base = Text.baseOptions(this.font);
        const color = this._currentColorHex;
        const strong = this._onStrongFill;
        return {
            ...base,
            // The halo, as labels have it; on a strong fill an edge in the zone's color, for a long name
            // that runs over the border.
            ...(strong ? Text.edgeStyle(color) : Text.haloStyle()),
            fontSize: Math.round(base.fontSize * scale * this.nameSize),
            fill: strong ? (isLight(color) ? 0x000000 : 0xffffff) : color,
            wordWrap: true,
            wordWrapWidth: width
        };
    }

    _text(id: string, content: string, options: any): any {
        return Text.cachedText(id, content, options);
    }

    undraw() {
        super.undraw();
        this.nameSprite = undefined;
        this.tagsSprite = undefined;
    }

    textSprites(): any[] {
        return [this.nameSprite, this.tagsSprite];
    }

    draw(layers: ObjectDrawLayers) {
        this.nameSprite = undefined;
        this.tagsSprite = undefined;
        super.draw(layers);
        if (!this.isVisible || !this.hasShape || (!this.name && !this.tags.length)) return;

        const point = this.namePlace;
        const { distance } = this.pole;
        // Wrapped to the widest line that stays clear of the edges at the middle, with a floor so a thin
        // zone's name still reads (a name placed by hand wraps the same).
        const width = Math.round(Math.max(160, distance * 1.8));
        // Faded with the outline: a fainter fill than the pattern's own fades the name and tags too.
        const alpha = this._alpha(0.4);
        const name = this.name ? this._text(`${this.id}:name`, this.name, this._textOptions(1, width)) : undefined;
        // A tag's own spaces do not break: the line wraps between tags only.
        const tagLine = this.tags.map(t => t.replace(/ /g, " ")).join(" · ");
        const tags = this.tags.length ? this._text(`${this.id}:tags`, tagLine, this._textOptions(0.6, width)) : undefined;

        // The name and the tags under it, as a block centred on the pole.
        const nameH = name?.height ?? 0, tagsH = tags?.height ?? 0;
        if (name) {
            name.x = point[0];
            name.y = point[1] - tagsH / 2;
            name.alpha = alpha;
            layers.labels?.addChild(name);
        }
        if (tags) {
            tags.x = point[0];
            tags.y = point[1] + nameH / 2;
            tags.alpha = alpha;
            layers.labels?.addChild(tags);
        }
        this.nameSprite = name;
        this.tagsSprite = tags;
    }
}
