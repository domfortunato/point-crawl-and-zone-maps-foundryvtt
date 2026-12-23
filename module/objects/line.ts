import { ObjectData, ObjectDrawLayers, ObjectIdMapping, ObjectType, PointMover } from "../classes/object.js";
import { ConstrainedPoint, ConstrainedPointData } from "../classes/constrained-point.js";
import { Vec2, SnapPoint, SnapType, AdjustmentPoint, PointType } from "../dto.js";
import { add2, catmullRom, catmullRomStretch, distanceToLine, dotProduct, eq2, length2, lengthAndUnitVector, lineIntersectsBox, mult2, nearestOnPath, normal, pathLength, pointAlongPath, sub2, trimPath } from "../helpers/utils.js";
import { Symbol } from "./symbol.js";

/** Where a line has arrowheads: at its start, its end or both; null for none. */
export type LineArrows = "start" | "end" | "both" | null;

export interface LineData extends ObjectData {
    points: ConstrainedPointData[];
    style: string;
    /** A freehand line: a smooth curve through all its points. null (saved) or absent: straight. */
    smooth?: boolean | null;
    /** 1 to 4, multiplying the style's widths, dashes, waves and dots; null at 1. */
    size?: number | null;
    /** Arrowheads at its ends (the right-click menu's Arrowheads row); null or absent: none. */
    arrows?: LineArrows;
}

export class Line extends ObjectType {
    static type = "line"
    static group = "lines"
    static lookKind = "line"

    points: ConstrainedPoint[];
    style: string;
    /**
     * A freehand line holds any number of points and is drawn as a Catmull–Rom curve through them;
     * only its two ends snap and link. A straight line has two points, and keeps the geometry it
     * always had (none of the path code below runs for it), or more (one drawn on the grid's edges):
     * straight from corner to corner, with the path code.
     */
    smooth = false;
    /** Thickness: every measure of the style's drawing is multiplied by it (the size slider, ] and [). */
    size = 1;
    /** Arrowheads at its start, its end or both; null for none. */
    arrows: LineArrows = null;
    _centerlineKey: string;
    _centerline: Vec2[];

    static getType(data: { id?: string, style: string }): typeof ObjectType {
        const styles = CONFIG.pczm.lineStyles;
        return styles[data.style]?.lineClass ?? styles[Object.keys(styles)[0]].lineClass;
    }

    construct(points: ConstrainedPoint[], style: string, smooth = false) {
        this.points = points;
        this.style = style;
        this.smooth = smooth && points.length > 2;
    }

    deserialize(data: LineData, objectMap: ObjectIdMapping) {
        super.deserialize(data, objectMap);
        this.construct(
            data.points.map(ptData => ConstrainedPoint.fromData(PointType.line, ptData, objectMap)),
            data.style,
            !!data.smooth
        );
        this.size = this.clampSize(data.size);
        this.arrows = Line.arrowsOf(data.arrows);
    }

    /** A saved arrows value, or null for none or one this build does not know. */
    static arrowsOf(value: any): LineArrows {
        return value === "start" || value === "end" || value === "both" ? value : null;
    }

    get sizeRange(): [number, number] {
        return [1, 4];
    }

    /** Whether it was drawn back to its start (a town wall): three corners or more, the last point a copy of the first. */
    get closesItself(): boolean {
        return this.points.length >= 4 && eq2(this.points[0].point, this.points.at(-1).point);
    }

    /** Whether it runs through more than its two ends: smooth, or straight with corners. */
    get isPath(): boolean {
        return this.smooth || (this.points?.length ?? 0) > 2;
    }

    /** Where a straight line's corners are, as fractions of its length (none on a smooth line or a two-point one). */
    get cornerTs(): number[] {
        const path = this.points?.map(pt => pt.point) ?? [];
        if (this.smooth || path.length <= 2) return [];
        const total = pathLength(path) || 1;
        const ts: number[] = [];
        let run = 0;
        for (let i = 1; i < path.length - 1; i++) {
            run += length2(sub2(path[i], path[i - 1]));
            ts.push(run / total);
        }
        return ts;
    }

    get colorable(): boolean {
        return true;
    }

    get opacityable(): boolean {
        return true;
    }

    /** How far from the line's middle a click selects it: the style's tolerance, grown with the line. */
    get selectTolerance(): number {
        return (CONFIG.pczm.lineStyles[this.style]?.selectTolerance ?? 5) * this.size;
    }

    /** The line as drawn, before any style's own shape: the curve of a smooth line, else its points. */
    get centerline(): Vec2[] {
        const pts = this.points.map(pt => pt.point);
        if (!this.smooth) return pts;
        const key = JSON.stringify(pts);
        if (key !== this._centerlineKey) {
            this._centerlineKey = key;
            this._centerline = catmullRom(pts);
        }
        return this._centerline;
    }

    static moveData(data: LineData, move: PointMover): LineData {
        return { ...data, points: data.points?.map(pt => pt.point ? { ...pt, point: move(pt.point) } : pt) };
    }

    get constrainedPoints(): ConstrainedPoint[] {
        return this.points ?? [];
    }

    get serialized(): LineData {
        return { ...super.serialized, ...{
            points: this.points.map(pt => pt.serialized),
            style: this.style,
            smooth: this.smooth ? true : null,
            size: this.size === 1 ? null : this.size,
            arrows: this.arrows,
            // Last: an object saved before opacity is stored with it added at its end, and a save's
            // check compares the stored object with this one.
            opacity: this.opacity
        }};
    }

    /** Opacity of a hidden line, as the Gamemaster sees it. */
    get hiddenAlpha(): number {
        return 0.4;
    }

    /** This line's graphics, built from scratch (each style draws its own, along drawPath). */
    makeGraphics(): any {
        return new PIXI.Graphics();
    }

    /** Graphics with an open stroke along points, at the line's width and colour (each style's main stroke). */
    _strokeOpen(points: Vec2[]): any {
        const poly = new PIXI.Polygon(...points.flat());
        poly.closeStroke = false;
        return new PIXI.Graphics()
            .lineStyle(this.strokeWidth, this._currentColorHex)
            .drawPolygon(poly);
    }

    /** The ends that have an arrowhead: 0 the start, 1 the end. */
    get arrowEnds(): (0 | 1)[] {
        return this.arrows === "both" ? [0, 1] : this.arrows === "start" ? [0] : this.arrows === "end" ? [1] : [];
    }

    /** How wide the style strokes it, as drawn: the configured width times the size (a style with its own says so). */
    get strokeWidth(): number {
        return (CONFIG.pczm.lineStyles[this.style]?.width ?? 4) * this.size;
    }

    /**
     * The stroke width an arrowhead is sized for: the line's, but at most 6 px per size step. A barrier
     * is 12 px wide, and an arrowhead five times that would be a shape of its own.
     */
    get arrowWidth(): number {
        return Math.min(this.strokeWidth, 6 * this.size);
    }

    /** An arrowhead's length, and the width of its base: a filled triangle five stroke widths long. */
    get arrowLength(): number {
        return 5 * this.arrowWidth;
    }

    /** The unit vector pointing out of the line at an end, along its direction there. */
    _outward(end: 0 | 1): Vec2 {
        const dir = pointAlongPath(this.centerline, end).dir;
        return end === 0 ? mult2(dir, -1) : dir;
    }

    /**
     * How far back from its point an arrowhead's tip at an end stops: at the edge of a symbol the end
     * is linked to, so the tip is not cut away under it (lines are cut where a symbol's footprint is);
     * 0 anywhere else.
     */
    _tipPullback(end: 0 | 1): number {
        const cp = end === 0 ? this.points[0] : this.points.at(-1);
        const src = cp?.sourceObject;
        if (!(src instanceof Symbol)) return 0;
        return src.edgeDistance(mult2(this._outward(end), -1));
    }

    /**
     * The centreline as the styles stroke it: cut short at an arrowed end, so the stroke ends inside
     * the arrowhead and pokes out of neither its tip nor its sides.
     */
    get drawPath(): Vec2[] {
        const path = this.centerline;
        const ends = this.arrowEnds;
        if (!ends.length || path.length < 2) return path;
        // Two and a half arrow widths behind the tip the triangle is wider than any stroke it is sized for.
        const w = this.arrowWidth;
        const cut = (end: 0 | 1) => ends.includes(end) ? this._tipPullback(end) + 2.5 * w : 0;
        return trimPath(path, cut(0), cut(1));
    }

    /** A style's graphics with the arrowheads on: a filled triangle at each arrowed end, pointing out. */
    _withArrowheads(gfx: any): any {
        const path = this.centerline;
        if (path.length < 2) return gfx;
        const len = this.arrowLength;
        for (const end of this.arrowEnds) {
            const out = this._outward(end);
            const tip = sub2(end === 0 ? path[0] : path.at(-1), mult2(out, this._tipPullback(end)));
            const base = sub2(tip, mult2(out, len));
            const half = mult2(normal(out), len / 2);
            gfx.lineStyle(0).beginFill(this._currentColorHex).drawPolygon([...tip, ...add2(base, half), ...sub2(base, half)]).endFill();
        }
        return gfx;
    }

    /** What the line's graphics depend on: a change of any of it rebuilds them. */
    get _drawKey(): string {
        const pullbacks = this.arrowEnds.map(end => this._tipPullback(end));
        return JSON.stringify([this.style, this._currentColorHex, this.smooth, this.size, this.arrows, pullbacks, this.points.map(pt => pt.point)]);
    }

    draw(layers: ObjectDrawLayers) {
        if (!this.isVisible || !this.points) return;
        this._place(layers, canvas.pczm.renderer.cachedDisplay(this.id, this._drawKey, () => this._withArrowheads(this.makeGraphics())));
    }

    /** Draw a line that is not on the map (the line tool's preview), outside the layer's cache. */
    drawPreview(layers: ObjectDrawLayers) {
        if (this.points) this._place(layers, this._withArrowheads(this.makeGraphics()));
    }

    _place(layers: ObjectDrawLayers, gfx: any) {
        // Faded as a whole, so where its strokes cross (a barrier's ticks) it is no darker.
        this._fadeWhole(gfx, this.hiddenAlpha, layers);
        layers.lines?.addChild(gfx);
    }

    get pointType(): PointType {
        return PointType.line;
    }

    /** How far above the line a label put on it starts: further on a thicker line. */
    get textAscent(): number {
        return 15 * this.size;
    }

    getSnapPoints(pt: Vec2, types: SnapType[]) {
        if (this.isPath) return this._pathSnapPoints(pt, types);
        const result: SnapPoint[] = [];
        const config = CONFIG.pczm.snap;

        const pt0 = this.points[0].point;
        const pt1 = this.points[1].point;

        if (types.includes(SnapType.lineEnd)) {
            const d0 = length2(sub2(pt, pt0));
            const d1 = length2(sub2(pt, pt1));
            if (d0 <= config.lineEnd) {
                result.push(new SnapPoint(pt0, this, 0, SnapType.lineEnd));
            }
            if (d1 <= config.lineEnd) {
                result.push(new SnapPoint(pt1, this, 1, SnapType.lineEnd));
            }
        }
        if (!result.length && (types.includes(SnapType.line) || types.includes(SnapType.lineContour))) {
            const dLine = distanceToLine(pt, pt0, pt1);
            if (dLine <= config.line) {
                const d = sub2(pt1, pt0);
                const [l, u] = lengthAndUnitVector(d);
                const s = dotProduct(u, sub2(pt, pt0));
                const ptLine = add2(pt0, mult2(u, s));
                const t = s / l;
                result.push(new SnapPoint(ptLine, this, t, SnapType.line))
            }
        }

        return result;
    }

    /** A smooth line's snap points, or one with corners: its two ends, else the nearest point of its path. */
    _pathSnapPoints(pt: Vec2, types: SnapType[]): SnapPoint[] {
        const config = CONFIG.pczm.snap;
        const ends: [Vec2, number][] = [[this.points[0].point, 0], [this.points.at(-1).point, 1]];
        if (types.includes(SnapType.lineEnd)) {
            const near = ends.filter(([p]) => length2(sub2(pt, p)) <= config.lineEnd);
            if (near.length) return near.map(([p, t]) => new SnapPoint(p, this, t, SnapType.lineEnd));
        }
        if (types.includes(SnapType.line) || types.includes(SnapType.lineContour)) {
            const near = nearestOnPath(this.centerline, pt);
            if (near.dist <= config.line) return [new SnapPoint(near.pt, this, near.t, SnapType.line)];
        }
        return [];
    }

    testSelection(pt1: Vec2, pt2?: Vec2): boolean {
        if (this.isPath) {
            const path = this.centerline;
            if (pt2) return path.slice(1).some((p, i) => lineIntersectsBox([path[i], p], [pt1, pt2]));
            return nearestOnPath(path, pt1).dist <= this.selectTolerance;
        }
        if (pt2) {
            return lineIntersectsBox(this.points.map(pt => pt.point), [pt1, pt2]);
        } else {
            const dist = distanceToLine(pt1, this.points[0].point, this.points[1].point, true);
            // A style this build does not know is drawn as the first style (getType), and selected like one.
            return dist <= this.selectTolerance;
        }
    }

    getAdjustmentPoints(): AdjustmentPoint[] {
        return this.points.map((pt, i) => new AdjustmentPoint(PointType.line, this, i, pt.point, !!pt.sourceObject));
    }
    setAdjustmentPoint(index: number, point: ConstrainedPoint, isFinal: boolean): boolean {
        this.points[index].setFrom(point, this, isFinal);
        return true;
    }

    /**
     * Take corners or ends away; a line keeps two points, and one drawn back to its start three corners. Its
     * start goes with the copy that closes it, and the next corner, copied to the end, closes it again. A
     * curve left with its two ends is straight.
     */
    removeAdjustmentPoints(indexes: number[]): boolean {
        const last = this.points.length - 1;
        const closed = this.closesItself;
        const drop = new Set(indexes.filter(i => i >= 0 && i <= last).map(i => closed && i === last ? 0 : i));
        if (!drop.size) return false;
        const kept = (closed ? this.points.slice(0, -1) : this.points).filter((_, i) => !drop.has(i));
        if (kept.length < (closed ? 3 : 2)) return false;
        if (closed) {
            const first = kept[0];
            kept.push(drop.has(0) ? new ConstrainedPoint(PointType.line, [...first.point] as Vec2, first.sourceObject, first.sourceT) : this.points[last]);
        }
        this.points = kept;
        if (kept.length <= 2) this.smooth = false;
        return true;
    }

    /**
     * Add a corner where a point lies on the line, as near as a click selects it, between the two points it
     * lies between; the index it takes. It goes on the line itself, so a straight line keeps its shape and
     * what is linked along it stays put; a curve, drawn again through it, shifts a little near it. Not at
     * a point it has (a few pixels off).
     */
    addAdjustmentPoint(pt: Vec2): number | undefined {
        const pts = this.points.map(p => p.point);
        let best: { i: number, at: Vec2, dist: number } | undefined;
        for (let i = 0; i < pts.length - 1; i++) {
            const near = nearestOnPath(this.smooth ? [pts[i], ...catmullRomStretch(pts, i)] : [pts[i], pts[i + 1]], pt);
            const apart = Math.min(length2(sub2(near.pt, pts[i])), length2(sub2(near.pt, pts[i + 1])));
            if (near.dist <= this.selectTolerance && apart > 2 && (!best || near.dist < best.dist)) best = { i, at: near.pt, dist: near.dist };
        }
        if (!best) return undefined;
        this.points.splice(best.i + 1, 0, new ConstrainedPoint(PointType.line, [...best.at] as Vec2));
        return best.i + 1;
    }

    getParametricPoint(t: number, type: PointType): Vec2 {
        // A path's t is a fraction of its length, curve or corners (a straight line's, of its one segment).
        if (this.isPath) return pointAlongPath(this.centerline, t).pt;
        const pt0 = this.points[0].point;
        const pt1 = this.points[1].point;
        const [l, u] = lengthAndUnitVector(sub2(pt1, pt0));
        return add2(pt0, mult2(u, l*t));
    }
    getParametricOrientation(t: number): number {
        if (this.isPath) {
            const { dir } = pointAlongPath(this.centerline, t);
            return Math.atan2(dir[1], dir[0]);
        }
        const d = sub2(this.points[1].point, this.points[0].point);
        return Math.atan2(d[1], d[0]);
    }

}
