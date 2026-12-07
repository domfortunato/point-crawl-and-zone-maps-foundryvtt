import { Vec2, SnapPoint, SnapType, AdjustmentPoint, PointType } from "../dto.js";
import { generateId } from "../helpers/generate-id.js";
import { ConstrainedPoint } from "./constrained-point.js";

export interface ObjectData {
    id: string;
    type: string;
    isRevealed: boolean;
    /** A color of its own (#rrggbb); null or absent: the scene's content color. */
    color?: string | null;
    /** Drawing order, lowest first; set once when the object is made. */
    sort?: number;
}

export interface ObjectDrawLayers {
    // Pictures, untinted, under everything else.
    images?: any;
    areas?: any;
    lines?: any;
    footprints?: any;
    // Halos behind revealed and hidden symbols, each painted in the halo color as a whole.
    halos?: any;
    hiddenHalos?: any;
    // Symbols in the map color and in the selection color: each container is tinted as a whole.
    symbols?: any;
    selectedSymbols?: any;
    /** Areas drawn over the lines (still under symbols and labels). */
    overAreas?: any;
    /** The container for the next symbol in drawing order, in its own color or (null) the map's: runs of one color, each tinted as a whole. */
    tinted?: (color: string | null) => any;
    labels?: any;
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

    /** Whether this type takes a color of its own (lines, symbols, waypoints, areas, labels; not images). */
    get colorable(): boolean {
        return false;
    }

    /** A saved color, or null when there is none or it is not a #rrggbb color. */
    static colorOf(value: any): string | null {
        return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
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
        const range = this.sizeRange;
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
    setAdjustmentPoint(index: number, point: ConstrainedPoint, isFinal: boolean): boolean {
        return true;
    }

    getParametricPoint(t: number, type: PointType): Vec2 {
        return [0, 0];
    }
    getParametricOrientation(t: number): number {
        return 0;
    }

    hasConstraintTo(object: ObjectType): boolean {
        return false;
    }
}

/**
 * An object of a type this build does not know. It is not drawn, cannot be selected, and saves back
 * exactly as it was loaded, so opening a map in this build never loses another build's objects.
 */
export class UnknownObject extends ObjectType {
    raw: any;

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
