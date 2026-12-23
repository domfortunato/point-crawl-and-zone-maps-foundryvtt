import { ConstrainedPoint } from "../classes/constrained-point.js";
import { ObjectData, ObjectDrawLayers, ObjectIdMapping, ObjectType, PointMover } from "../classes/object.js";
import { AdjustmentPoint, ELLIPSE_HANDLES, PointType, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { add2, boundsOf, compareDistance, distanceToLine, dotProduct, hundredth, length2, lengthAndUnitVector, mult2, nearestOnPath, pathLength, pointAlongPath, sub2 } from "../helpers/utils.js";

export interface AreaData extends ObjectData {
    points: Vec2[];
    pattern: string;
    /** The fill's opacity, 0.05 to 1; null or absent: the pattern's own (solid 35%, the others 100%). */
    opacity?: number | null;
    /** Drawn over lines (a lake over a road); null or absent: under them, as areas are. */
    over?: boolean | null;
    /**
     * An ellipse: its points are the corners of the ellipse filling their bounds (Area.EllipseCorners of
     * them), and it is reshaped by its sides. Null or absent: a polygon.
     */
    ellipse?: boolean | null;
}

/** A box: its left, top, right and bottom. */
export type Box = [number, number, number, number];

export class Area extends ObjectType {
    static type = "area"
    // The user knows these as zones: they share the Layers window's Zones row.
    static group = "zones"
    static pickRank = 2
    static lookKind = "area"

    points: Vec2[];
    pattern: string;
    /** Drawn over the lines, still under symbols and labels. */
    over = false;
    /** An ellipse filling its points' bounds, reshaped by its four sides instead of its corners. */
    ellipse = false;

    /** How many corners an ellipse is saved with: a multiple of four, so its right, bottom, left and top are corners. */
    static EllipseCorners = 64;
    /** The narrowest an ellipse may be made by dragging a side, in map pixels. */
    static MinEllipseSize = 8;

    /** The corners of the ellipse filling a box: from its right, clockwise (y down), to the hundredth of a pixel. */
    static ellipsePoints([left, top, right, bottom]: Box): Vec2[] {
        const cx = (left + right) / 2, cy = (top + bottom) / 2, rx = (right - left) / 2, ry = (bottom - top) / 2;
        const n = Area.EllipseCorners;
        return Array.from({ length: n }, (_, i) => {
            const a = i / n * 2 * Math.PI;
            return [hundredth(cx + rx * Math.cos(a)), hundredth(cy + ry * Math.sin(a))] as Vec2;
        });
    }

    /**
     * Whether points are the corners of the ellipse filling their bounds, give or take the rounding of a
     * paste. An object's ellipse flag outlives its points: an older build that moves a corner does not know
     * the flag, which stays saved, and a script can give an ellipse other points.
     */
    static isEllipse(points: Vec2[] | undefined): boolean {
        if (points?.length !== Area.EllipseCorners) return false;
        const box = boundsOf(points);
        const slack = 1.5 + 0.015 * Math.max(box[2] - box[0], box[3] - box[1]);
        return Area.ellipsePoints(box).every((pt, i) => compareDistance(pt, points[i], slack) <= 0);
    }

    /** The box its points fill. */
    get box(): Box {
        return boundsOf(this.points);
    }

    /** A pattern's own fill opacity. */
    static patternOpacity(pattern: string): number {
        return CONFIG.pczm.patterns[pattern]?.opacity ?? 1;
    }

    /** How opaque the fill is drawn: the area's own opacity, or its pattern's. */
    get fillOpacity(): number {
        return this.opacity ?? Area.patternOpacity(this.pattern);
    }

    /** How opaque the fill is on the canvas now: a hidden area's is dimmed for the Gamemaster. */
    get fillAlpha(): number {
        return (this.shownRevealed ? 1.0 : 0.2) * this.fillOpacity;
    }

    /**
     * How opaque its outline (and a zone's name and tags) is drawn: the fill's opacity against its
     * pattern's own, so a fainter fill fades the outline with it and a fuller one leaves it as it was.
     */
    get alphaShown(): number {
        return Math.max(0, Math.min(1, this.fillOpacity / (Area.patternOpacity(this.pattern) || 1)));
    }

    construct(points: Vec2[], pattern: string) {
        // A grid area or zone has cells, not points.
        this.points = [...(points ?? [])];
        this.pattern = pattern;
    }

    deserialize(data: AreaData, objectMap: ObjectIdMapping) {
        super.deserialize(data, objectMap);
        this.construct(
            data.points,
            data.pattern
        );
        this.opacity = Area.clampOpacity(data.opacity);
        this.over = !!data.over;
        this.ellipse = data.ellipse === true && Area.isEllipse(data.points);
    }

    get colorable(): boolean {
        return true;
    }

    static moveData(data: AreaData, move: PointMover): AreaData {
        const points = data.points?.map(move);
        // An ellipse is drawn again in its new box: rounded point by point, it would stray from one.
        return { ...data, points: data.ellipse && Area.isEllipse(data.points) ? Area.ellipsePoints(boundsOf(points)) : points };
    }

    get serialized(): AreaData {
        return { ...super.serialized, ...{
            points: this.points,
            pattern: this.pattern,
            // Where it has always been stored: a save's check compares the stored object with this one.
            opacity: this.opacity,
            over: this.over ? true : null,
            ellipse: this.ellipse ? true : null
        }};
    }

    /**
     * Scale the area around the middle of its bounds: from `from` (its points as they were; its own
     * points by default) by `factor`. An area has no size of its own, so the size slider and ] and [
     * move its points instead.
     */
    scale(factor: number, from: Vec2[] = this.points) {
        if (factor === 1) {
            this.points = from.map(pt => [...pt] as Vec2);
            return;
        }
        const [x0, y0, x1, y1] = boundsOf(from);
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        this.points = from.map(([x, y]) => [hundredth(cx + (x - cx) * factor), hundredth(cy + (y - cy) * factor)] as Vec2);
    }

    /** Whether it has anything to draw: its points (a grid area's cells). */
    get hasShape(): boolean {
        return !!this.points?.length;
    }

    /**
     * The shader that fills an area with its pattern, tinted: a custom shader ignores a mesh's alpha, so
     * the fill's opacity (and a hidden area's dimming) goes in as a uniform, as does the tint.
     */
    static fillShader(texture: any, tintColor: [number, number, number] = [1, 1, 1], fillAlpha = 1): any {
        return PIXI.Shader.from(`
            precision highp float;
            attribute vec2 aVertexPosition;
            attribute vec2 aTextureCoord;

            uniform mat3 projectionMatrix;
            uniform mat3 translationMatrix;

            varying vec2 vTextureCoord;

            void main(void){
                gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
                vTextureCoord = aTextureCoord;
            }
        `, `
            precision mediump float;
            varying vec2 vTextureCoord;

            uniform sampler2D uSampler;
            uniform vec3 tintColor;
            uniform float fillAlpha;

            void main(void){
                vec4 s = texture2D(uSampler, vTextureCoord);
                float a = s.a * fillAlpha;
                gl_FragColor.a = a;
                gl_FragColor.rgb = tintColor * a;
            }
        `, { uSampler: texture, tintColor, fillAlpha });
    }

    /**
     * A mesh filling triangles with a pattern laid across them in map space, at its texture's size. The
     * texture coordinates are of the positions' own kind: a plain array, or a Float32Array.
     */
    static fillMesh(positions: any, indices: any, texture: any, tintColor?: [number, number, number], fillAlpha?: number): any {
        const uvs = positions.map((v: number) => v / texture.width);
        const geometry = new PIXI.Geometry()
            .addAttribute("aVertexPosition", positions, 2)
            .addAttribute("aTextureCoord", uvs, 2)
            .addIndex(indices);
        return new PIXI.Mesh(geometry, Area.fillShader(texture, tintColor, fillAlpha), undefined, PIXI.DRAW_MODES.TRIANGLES);
    }

    /** How wide a pattern draws an outline. */
    static patternLineWidth(pattern: string): number {
        return CONFIG.pczm.patterns[pattern]?.lineWidth ?? 4;
    }

    /** Where its fill and outline go: over the lines, or with the other areas under them. */
    _targetIn(layers: ObjectDrawLayers): any {
        return this.over ? (layers.overAreas ?? layers.areas) : layers.areas;
    }

    get _polygon(): any {
        const poly = new PIXI.Polygon(...this.points.flatMap(pt => pt));
        poly.closeStroke = true;
        return poly;
    }

    draw(layers: ObjectDrawLayers) {
        if (this.isVisible && this.hasShape) this.drawShape(layers);
    }

    /** Its fill (a mesh with the pattern, tinted) and its outline, on the areas layer or over the lines. */
    drawShape(layers: ObjectDrawLayers) {
        const target = this._targetIn(layers);
        const poly = this._polygon;
        const texture = canvas.pczm.renderer.patternTextures[this.pattern]?.icon;
        if (texture) {
            target?.addChild(Area.fillMesh(poly.points, PIXI.utils.earcut(poly.points), texture, this._currentColor, this.fillAlpha));
        }

        const gfx = new PIXI.Graphics()
            .lineStyle(Area.patternLineWidth(this.pattern), this._currentColorHex)
            .drawPolygon(poly);
        this._fadeWhole(gfx, 0.2, layers);
        target?.addChild(gfx);
    }

    testSelection(pt1: Vec2, pt2?: Vec2): boolean {
        if (pt2) {
            const d = sub2(pt2, pt1);
            return !!new PIXI.Rectangle(...pt1, ...d).intersectPolygon(this._polygon).points.length;
        } else {
            return this._polygon.contains(...pt1);
        }
    }

    lineHitTest(point: Vec2): [number, number] {
        for (let i = 0; i < this.points.length; i++) {
            const pt1 = this.points[i];
            const pt2 = this.points[(i+1) % this.points.length];
            if (distanceToLine(point, pt1, pt2, false) < 5) {
                const d = sub2(pt2, pt1);
                const [l, u] = lengthAndUnitVector(d);
                const t = dotProduct(u, sub2(point, pt1)) / l;
                return [i, t];
            }
        }
        return undefined;
    }

    /** Its outline as a closed ring: its corners, and the first again. */
    get _ring(): Vec2[] {
        return [...this.points, this.points[0]];
    }

    /** Whether its outline can be snapped to and linked to: a polygon or an ellipse, not a shape of cells. */
    get _snappable(): boolean {
        return this.hasShape && !this.isGrid && this.points.length >= 2;
    }

    /**
     * Its corners (SnapType.lineEnd) and the nearest point of its edges (lineContour): a zone's corner
     * placed or dragged near them lands on them, so sections of a settlement share their borders. A
     * line's end, a symbol or a label snapped there is linked to it, at t along its outline.
     */
    getSnapPoints(pt: Vec2, types: SnapType[]): SnapPoint[] {
        if (!this._snappable) return [];
        const config = CONFIG.pczm.snap;
        const result: SnapPoint[] = [];
        if (types.includes(SnapType.lineEnd)) {
            const total = pathLength(this._ring) || 1;
            let run = 0;
            for (let i = 0; i < this.points.length; i++) {
                if (i) run += length2(sub2(this.points[i], this.points[i - 1]));
                if (length2(sub2(pt, this.points[i])) <= config.lineEnd) result.push(new SnapPoint(this.points[i], this, run / total, SnapType.lineEnd));
            }
        }
        if (!result.length && types.includes(SnapType.lineContour)) {
            const near = nearestOnPath(this._ring, pt);
            if (near.dist <= config.line) result.push(new SnapPoint(near.pt, this, near.t, SnapType.lineContour));
        }
        return result;
    }

    /** The point at t along its outline, a fraction of the ring's length from its first corner, for what is linked there. */
    getParametricPoint(t: number, type: PointType): Vec2 {
        if (!this._snappable) return undefined;
        return pointAlongPath(this._ring, t).pt;
    }

    getParametricOrientation(t: number): number {
        if (!this._snappable) return 0;
        const { dir } = pointAlongPath(this._ring, t);
        return Math.atan2(dir[1], dir[0]);
    }

    getAdjustmentPoints(): AdjustmentPoint[] {
        return this.points.map((pt, i) => new AdjustmentPoint(PointType.line, this, i, pt, false));
    }

    /**
     * The handles that reshape it, in the adjust tool and the zone tool: an ellipse's four sides (its right,
     * bottom, left and top), or a polygon's corners. A move still takes every corner (getAdjustmentPoints).
     */
    shapeHandles(): AdjustmentPoint[] {
        if (!this.ellipse || !this.hasShape) return this.getAdjustmentPoints();
        const [l, t, r, b] = this.box;
        const cx = (l + r) / 2, cy = (t + b) / 2;
        const at: Vec2[] = [[r, cy], [cx, b], [l, cy], [cx, t]];
        return ELLIPSE_HANDLES.map((index, i) => new AdjustmentPoint(PointType.line, this, index, at[i], false));
    }

    getHandles(): AdjustmentPoint[] {
        return this.shapeHandles();
    }

    /** An ellipse's handle stays on its side, which moves along one axis only, and not past the other side. */
    handlePlace(index: number): Vec2 | undefined {
        return ELLIPSE_HANDLES.includes(index) ? this.shapeHandles().find(pt => pt.index === index)?.original : undefined;
    }

    setAdjustmentPoint(index: number, point: ConstrainedPoint, isFinal: boolean): boolean {
        const side = ELLIPSE_HANDLES.indexOf(index);
        if (side >= 0) return this._moveSide(side, point.point);
        if (!(index >= 0 && index < this.points.length)) return false;
        this.points[index] = [...point.point];
        return true;
    }

    /**
     * Move one side of an ellipse's box to a point (0 its right, 1 its bottom, 2 its left, 3 its top), the
     * opposite side staying, and draw it again in the new box. A side stops short of the one opposite.
     */
    _moveSide(side: number, [x, y]: Vec2): boolean {
        if (!this.ellipse || !this.hasShape) return false;
        const box = this.box;
        const min = Area.MinEllipseSize;
        if (side === 0) box[2] = Math.max(x, box[0] + min);
        else if (side === 1) box[3] = Math.max(y, box[1] + min);
        else if (side === 2) box[0] = Math.min(x, box[2] - min);
        else box[1] = Math.min(y, box[3] - min);
        this.points = Area.ellipsePoints(box);
        return true;
    }

    /** Take corners away, down to three; not its name's handle. An ellipse keeps its corners: it is reshaped by its sides. */
    removeAdjustmentPoints(indexes: number[]): boolean {
        if (this.ellipse) return false;
        const drop = [...new Set(indexes.filter(i => i >= 0 && i < this.points.length))].sort((a, b) => b - a);
        if (!drop.length || this.points.length - drop.length < 3) return false;
        for (const i of drop) this.points.splice(i, 1);
        return true;
    }
    /**
     * Add a corner where a point lies on an edge, on the edge itself, so its outline and what is linked
     * along it stay put; the index it takes. An ellipse takes none: it is reshaped by its sides.
     */
    addAdjustmentPoint(point: Vec2): number | undefined {
        const hit = this.ellipse ? undefined : this.lineHitTest(point);
        if (!hit) return undefined;
        const [index, t] = hit;
        const pt1 = this.points[index];
        const pt2 = this.points[(index + 1) % this.points.length];
        const [l, u] = lengthAndUnitVector(sub2(pt2, pt1));
        this.points.splice(index + 1, 0, add2(pt1, mult2(u, l * t)));
        return index + 1;
    }
}