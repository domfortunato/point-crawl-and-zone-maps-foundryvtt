import { Vec2, SnapPoint, SnapType, AdjustmentPoint, PointType } from "../dto.js";
import { generateId } from "../helpers/generate-id.js";
import { ConstrainedPoint } from "./constrained-point.js";

export interface ObjectData {
    id: string;
    type: string;
    isRevealed: boolean;
    /** A color of its own (#rrggbb); null or absent: the scene's content color. */
    color?: string | null;
    /**
     * How opaque it is drawn, 0.05 to 1 in 5% steps; null or absent: fully (symbols, waypoints, lines,
     * labels and images). An area's is its fill's, and null there is its pattern's own.
     */
    opacity?: number | null;
    /** Drawing order, lowest first; set once when the object is made. */
    sort?: number;
}

export interface ObjectDrawLayers {
    // Pictures, untinted, under everything else.
    images?: any;
    areas?: any;
    lines?: any;
    footprints?: any;
    /**
     * The container for halos drawn at this alpha, behind every symbol: painted in the halo color and
     * made see-through as a whole, so the overlapping copies of one halo never add up.
     */
    halo?: (alpha: number) => any;
    // Symbols in the map color and in the selection color: each container is tinted as a whole.
    symbols?: any;
    selectedSymbols?: any;
    /** Areas drawn over the lines (still under symbols and labels). */
    overAreas?: any;
    /** The container for the next symbol in drawing order, in its own color or (null) the map's: runs of one color, each tinted as a whole. */
    tinted?: (color: string | null) => any;
    labels?: any;
    /** A quick redraw (a drag's): see-through objects are drawn with plain alpha, without filters. */
    lowQuality?: boolean;
}

export type ObjectIdMapping = Record<string, ObjectType>;

/** Moves one point of the map (a Scene resize). */
export type PointMover = (pt: Vec2) => Vec2;

export class ObjectType {
    static type: string;

    // What each kind is, for the code that treats kinds apart; each class sets its own, and a subclass
    // inherits its parent's.
    /** The Layers window's group the kind is drawn in (groupOf in classes/groups.ts reads it by type string). */
    static group: string | null = null;
    /** Which kind a click picks first where objects overlap, lowest first (pickOrder in tools/select-tool.ts). */
    static pickRank = 1;
    /** The kind of look the select tool's menu offers (a key of Kinds in classes/looks.ts), or null for none. */
    static lookKind: string | null = null;

    id: string;

    isSelected = false;
    isRevealed = false;
    sort = 0;
    /** A color of its own (#rrggbb), or null for the scene's content color. */
    color: string | null = null;
    /** How opaque it is drawn (the right-click menu's Opacity), or null for fully; an area's fill opacity. */
    opacity: number | null = null;
    /** The font its text is drawn in (a CONFIG.pczm.labelFonts name), or null for the map's label font. */
    font: string | null = null;

    /** Whether this type takes a color of its own (lines, symbols, waypoints, areas, labels; not images). */
    get colorable(): boolean {
        return false;
    }

    /** Whether this type draws text, and so takes a font of its own (labels and zones). */
    get fontable(): boolean {
        return false;
    }

    /**
     * A saved name or id (a font, a document link, a theme): a string that is not empty, else null. A font or
     * theme this build does not know is kept, and drawn as the default.
     */
    static nameOf(value: any): string | null {
        return typeof value === "string" && value ? value : null;
    }

    /** A saved color, or null when there is none or it is not a #rrggbb color. */
    static colorOf(value: any): string | null {
        return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
    }

    /** Whether the menu's Opacity applies to this type (symbols, waypoints, lines, labels, images; not areas). */
    get opacityable(): boolean {
        return false;
    }

    /** An opacity in steps of 5%, from 5% to 100%; anything unreadable is null. */
    static clampOpacity(value: any): number | null {
        const n = Number(value);
        if (value == null || value === "" || !Number.isFinite(n)) return null;
        return Math.min(Math.max(Math.round(n * 20) / 20, 0.05), 1);
    }

    /** An object's saved opacity: clamped, and null when it is full. */
    static opacityOf(value: any): number | null {
        const v = ObjectType.clampOpacity(value);
        return v === 1 ? null : v;
    }

    /** The least a hidden object is drawn at for the Gamemaster, however faint its opacity. */
    static HIDDEN_FLOOR = 0.1;

    /** How opaque it is drawn when revealed. */
    get alphaShown(): number {
        return this.opacity ?? 1;
    }

    /**
     * Its alpha as drawn: its opacity, times `hidden` (how much its kind is dimmed) while hidden, but
     * never below the hidden floor, so the Gamemaster can still find a faint hidden object.
     */
    _alpha(hidden: number): number {
        const a = this.alphaShown;
        return this.shownRevealed ? a : Math.max(a * hidden, Math.min(ObjectType.HIDDEN_FLOOR, hidden));
    }

    /**
     * Fade a display object of overlapping strokes (a line, an outline) as a whole: the hidden dimming
     * as its alpha, as before, and its opacity through a shared alpha filter, so where its strokes cross
     * it is no darker. A quick redraw uses plain alpha. Always assigned: line graphics are kept across
     * redraws.
     */
    _fadeWhole(display: any, hidden: number, layers: ObjectDrawLayers) {
        const dim = this.shownRevealed ? 1 : hidden;
        const alpha = this._alpha(hidden);
        const rest = alpha / dim;
        const filtered = rest < 0.999 && !layers.lowQuality;
        display.alpha = filtered ? dim : alpha;
        if (!filtered) {
            display.filters = null;
            return;
        }
        // The filter draws within the display's bounds, which leave out the tips of mitred corners:
        // padded by the widest stroke's reach at the miter limit (10, so 5 widths), and the anti-aliasing.
        const width = Math.max(0, ...(display.geometry?.graphicsData ?? []).map((d: any) => d.lineStyle?.width ?? 0));
        display.filters = canvas.pczm.renderer.alphaFilters(rest, Math.ceil(width * 5) + 2);
    }

    constructor(id?: string) {
        this.id = id ?? generateId();
    }

    static getType(data: any): typeof ObjectType {
        return this;
    }

    static create(data: any): ObjectType {
        const objType = CONFIG.pczm.objectTypes[data?.type];
        // A type this build does not know (a newer build's, or one a package that is now off added)
        // is kept as saved, not drawn. Before, it threw and the whole map failed to load.
        if (!objType) return new UnknownObject(data?.id);
        const subType = objType.getType(data);
        return new subType(data.id);
    }

    /** The saved data of one object of this type, with its points moved (a Scene resize). */
    static moveData(data: any, move: PointMover): any {
        return data;
    }

    /** The linked points this object has. */
    get constrainedPoints(): ConstrainedPoint[] {
        return [];
    }

    /** Unlink every point linked to one of these objects, leaving it where it is. */
    releaseConstraints(gone: Set<ObjectType>) {
        for (const cp of this.constrainedPoints) {
            if (cp?.sourceObject && gone.has(cp.sourceObject)) cp.release();
        }
    }

    deserialize(data: any, objectMap: ObjectIdMapping) {
        this.isRevealed = data.isRevealed;
        this.sort = data.sort ?? this.sort;
        this.color = this.colorable ? ObjectType.colorOf(data.color) : null;
        if (this.opacityable) this.opacity = ObjectType.opacityOf(data.opacity);
        if (this.fontable) this.font = ObjectType.nameOf(data.font);
    }

    /**
     * Revealed and selected as drawn. An export draws without the selection, and hidden objects as
     * revealed when asked, only while it builds its picture: the objects' own state is never changed,
     * since a save or merge made during an export (it awaits art and the background) would read it.
     */
    get shownRevealed(): boolean {
        return this.isRevealed || !!canvas.pczm?.exportView?.revealAll;
    }

    get shownSelected(): boolean {
        return this.isSelected && !canvas.pczm?.exportView;
    }

    get _currentColor(): [number, number, number] {
        if (this.shownSelected) return canvas.pczm._selectionColor;
        return this.color ? foundry.utils.Color.from(this.color).rgb : canvas.pczm._objectColor;
    }

    get _currentColorHex(): number {
        if (this.shownSelected) return canvas.pczm._selectionColorHex;
        return this.color ? Number(foundry.utils.Color.from(this.color)) : canvas.pczm._objectColorHex;
    }

    get serialized(): ObjectData {
        return {
            id: this.id,
            type: (this.constructor as typeof ObjectType).type,
            isRevealed: this.isRevealed,
            sort: this.sort,
            // Null when it follows the scene's color: a save merges each object into the saved one.
            ...(this.colorable ? { color: this.color } : {})
        };
    }

    get isVisible(): boolean {
        return this.shownRevealed || game.user.isGM;
    }

    get pointType(): PointType {
        return PointType.point;
    }

    get textAscent(): number {
        return 30;
    }

    /** The sizes this type can be drawn at, or none when it has no size (lines and areas). */
    get sizeRange(): [number, number] | null {
        return null;
    }

    /** A size within this type's range, in quarter steps; anything unreadable (an older save's null) is 1. */
    clampSize(size: any): number {
        return ObjectType.sizeWithin(this.sizeRange, size);
    }

    /** A size within a range, in quarter steps; anything unreadable, or no range, is 1. */
    static sizeWithin(range: [number, number] | null, size: any): number {
        const n = Number(size);
        if (!range || size == null || !Number.isFinite(n)) return 1;
        return Math.min(Math.max(Math.round(n * 4) / 4, range[0]), range[1]);
    }

    draw(layers: ObjectDrawLayers) {}

    /**
     * Left out of a drawing (its group hidden in the Layers window): forget the display objects the
     * last one made, which that drawing's end destroys. Hover, picking and snapping read them.
     */
    undraw() {}

    /** The text sprites an export draws again at its own scale: a label's, a zone's name and tags. */
    textSprites(): any[] {
        return [];
    }

    getSnapPoints(pt: Vec2, types: SnapType[]): SnapPoint[] {
        return [];
    }
    testSelection(pt1: Vec2, pt2?: Vec2): boolean {
        return false;
    }

    getAdjustmentPoints(): AdjustmentPoint[] {
        return [];
    }

    /**
     * The handles the adjust tool shows: its adjustment points, and, for a zone, one on its name. The
     * zone tool edits a zone's corners and a move matches corners, so those stay adjustment points only.
     */
    getHandles(): AdjustmentPoint[] {
        return this.getAdjustmentPoints();
    }

    /** Take some of its adjustment points away (the adjust tool), by index; whether any went. Most objects have none to spare. */
    removeAdjustmentPoints(indexes: number[]): boolean {
        return false;
    }

    /** Add an adjustment point where a point lies on it (the adjust tool); the index it takes, or undefined. Most objects take none. */
    addAdjustmentPoint(pt: Vec2): number | undefined {
        return undefined;
    }

    /**
     * Where it stands for a move with the select tool or the arrow keys, whichever tool is active: what moves
     * with it is found by these. A label has one point, where it is drawn, and a selected picture its centre;
     * the adjust tool's points (getAdjustmentPoints) move a label's anchor and a picture's corners.
     */
    getSelectPoints(): AdjustmentPoint[] {
        return this.getAdjustmentPoints();
    }

    /**
     * The points such a move takes: those, or, for an object moved whole (a grid area or zone, by whole
     * cells), one point standing for it.
     */
    getMovePoints(): AdjustmentPoint[] {
        return this.getSelectPoints();
    }

    /** Where a handle of the adjust tool goes while it is dragged, when that is not where the pointer is. */
    handlePlace(index: number): Vec2 | undefined {
        return undefined;
    }

    /** Whether it is made of grid cells (a grid area or zone). */
    get isGrid(): boolean {
        return false;
    }
    setAdjustmentPoint(index: number, point: ConstrainedPoint, isFinal: boolean): boolean {
        return true;
    }

    getParametricPoint(t: number, type: PointType): Vec2 {
        return [0, 0];
    }
    getParametricOrientation(t: number): number {
        return 0;
    }

    /** Whether one of its points is linked to an object, or to something linked to it, however far down. */
    hasConstraintTo(object: ObjectType): boolean {
        return this.constrainedPoints.some(cp => cp.sourceObject === object || !!cp.sourceObject?.hasConstraintTo(object));
    }
}

/**
 * An object of a type this build does not know. It is not drawn, cannot be selected, and saves back
 * exactly as it was loaded, so opening a map in this build never loses another build's objects.
 */
export class UnknownObject extends ObjectType {
    raw: any;
    /** Of a type this build knows, in a shape it could not read: what the reading threw. */
    unreadable: unknown = null;

    deserialize(data: any, objectMap: ObjectIdMapping) {
        super.deserialize(data, objectMap);
        this.raw = { ...structuredClone(data), id: this.id };
    }

    get serialized(): ObjectData {
        return { ...structuredClone(this.raw), sort: this.sort };
    }

    /** No point of its own: a point linked to it stays at the point saved with the link. */
    getParametricPoint(t: number, type: PointType): Vec2 {
        return undefined;
    }
}
