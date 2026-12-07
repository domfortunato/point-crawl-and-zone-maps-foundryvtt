import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Tool } from "../classes/tool.js"
import { Point, PointType, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { length2, pathLength, simplifyPath, sub2 } from "../helpers/utils.js";
import { Line } from "../objects/line.js";
import { templatePath } from "../constants.js";
import { GridSnapshot, latticeKey, nearestVertex, snapshotOf, walkVertices } from "../helpers/grid-cells.js";

export class DrawLineTool extends Tool {
    stroke: ConstrainedPoint[];
    snapPoint: SnapPoint;

    activeStyle: string = Object.keys(CONFIG.pczm.lineStyles)[0];
    /** Freehand: a drag records the path it takes, and the line is a smooth curve along it. */
    freehand = false;
    /** The freehand drag's path so far, from its start. */
    trace: Vec2[];
    /** Grid: a drag runs along the edges of the Scene's grid, from corner to corner. */
    grid = false;
    /** A grid drag's corners so far, from the first (null: the drag is an ordinary one), on the grid it started on. */
    walk: Vec2[] | null = null;
    walkGrid: GridSnapshot | null = null;
    /** Where a grid drag started when it started on an object: linked there, its first point. */
    head: ConstrainedPoint | null = null;

    activate() {
        this._setupOptionsElement();
        this.layer.setSelection();
        if (!(this.activeStyle in this.styles)) this.activeStyle = Object.keys(this.styles)[0];
    }

    /** The line styles the scene's theme lists. */
    get styles(): Record<string, any> {
        return this.layer.themed(CONFIG.pczm.lineStyles, "lineStyles");
    }

    deactivate() {
        this._removeOptionsElement();
    }

    get optionsTemplatePath(): string {
        return templatePath("draw-line-tool-options");
    }

    optionsContext() {
        return {
            styles: this.styles,
            activeStyle: this.activeStyle,
            freehand: this.freehand,
            // Shown as the tool acts on this Scene: left on in a Scene with a grid, off in one without.
            grid: !!this.gridSnapshot,
            gridAvailable: !!snapshotOf(canvas.grid)
        };
    }

    optionsActions() {
        return {
            "toggle-freehand": () => {
                this.freehand = !this.freehand;
                if (this.freehand) this.grid = false;
                this._updateOptionsElement();
            },
            "toggle-grid": () => {
                if (!snapshotOf(canvas.grid)) return;
                this.grid = !this.grid;
                if (this.grid) this.freehand = false;
                this._updateOptionsElement();
            },
            "set-line-style": (target) => {
                this.activeStyle = target.dataset.lineStyle;
                this._updateOptionsElement();
            }
        };
    }

    _getLineObject(): Line {
        const style = CONFIG.pczm.lineStyles[this.activeStyle];
        if (style && this.stroke) {
            const line = new (style.lineClass as typeof Line)();
            line.construct(
                this.stroke,
                this.activeStyle,
                this.freehand && !this.walk
            );
            return line;
        }
        return undefined;
    }

    _updatePreview() {
        this.layer.clearPreview();

        const previewLine = this._getLineObject();
        if (previewLine) {
            const layers = {
                lines: this.layer.preview
            };
            previewLine.drawPreview(layers);
        }

        if (this.snapPoint) {
            this.drawSnapMarker(this.snapPoint.pt);
        }
    }

    _submitStroke() {
        this.layer.addObject(this._getLineObject());
    }

    /** Grid on, and the Scene has a grid: its snapshot. */
    get gridSnapshot(): GridSnapshot | null {
        return this.grid ? snapshotOf(canvas.grid) : null;
    }

    /**
     * With Grid on, a snap onto a line's body moves to the grid corner nearest it when that corner is on the
     * line, so lines drawn on the grid meet at its corners.
     */
    _onCorner(snap: SnapPoint | undefined, s: GridSnapshot | null): SnapPoint | undefined {
        if (!s || !snap || (snap.type !== SnapType.line && snap.type !== SnapType.lineContour)) return snap;
        const v = nearestVertex(s, snap.pt);
        return snap.object.getSnapPoints(v, [snap.type]).find(o => length2(sub2(o.pt, v)) < 0.5) ?? snap;
    }

    onMouseMove(event: any, point: Point) {
        const s = this.gridSnapshot;
        this.snapPoint = this._onCorner(this.layer.getSnapPoint([point.x, point.y], [SnapType.lineContour, SnapType.lineEnd, SnapType.symbol]), s);
        this._updatePreview();
        // With Grid on, the corner a drag would start from.
        if (s && !this.snapPoint) this.drawSnapMarker(nearestVertex(s, [point.x, point.y]));
    }

    /**
     * A grid drag's points: where it started when that was on an object (linked), its corners with those
     * along a straight run left out, and where it ends when that is on an object (linked). A linked end at
     * a corner takes that corner's place.
     */
    _gridStroke(end: SnapPoint | undefined): ConstrainedPoint[] {
        const key = latticeKey(this.walkGrid);
        const corners = this.walk.map(pt => new ConstrainedPoint(PointType.line, [pt[0], pt[1]]));
        const points = [...corners];
        if (this.head) {
            if (key(this.head.point) === key(points[0].point)) points[0] = this.head;
            else points.unshift(this.head);
        }
        if (end) {
            const tail = ConstrainedPoint.fromSnapOrPoint(PointType.line, end.pt, end);
            if (key(tail.point) === key(points.at(-1).point) && points.length > 1) points[points.length - 1] = tail;
            else points.push(tail);
        }
        if (points.length < 2) points.push(new ConstrainedPoint(PointType.line, [...points[0].point]));
        // Corners in the middle of a straight run are left out; where it turns, and its ends, stay.
        return points.filter((pt, i) => {
            if (i === 0 || i === points.length - 1) return true;
            const [a, b, c] = [points[i - 1].point, pt.point, points[i + 1].point];
            const u = sub2(b, a), v = sub2(c, b);
            const cross = u[0] * v[1] - u[1] * v[0], dot = u[0] * v[0] + u[1] * v[1];
            return Math.abs(cross) > 1e-6 * (length2(u) * length2(v) || 1) || dot <= 0;
        });
    }

    /** A grid drag walked on to the corner nearest a point: back over the way it came takes corners off. */
    _walkTo(pt: Vec2) {
        const key = latticeKey(this.walkGrid);
        for (const v of walkVertices(this.walkGrid, this.walk.at(-1), nearestVertex(this.walkGrid, pt))) {
            if (this.walk.length > 1 && key(this.walk.at(-2)) === key(v)) this.walk.pop();
            else this.walk.push(v);
        }
    }

    onDragLeftStart(event) {
        const eventPt: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        this.snapPoint = this.layer.getSnapPoint(eventPt, [SnapType.lineContour, SnapType.lineEnd, SnapType.symbol]);
        
        this.stroke = [
            ConstrainedPoint.fromSnapOrPoint(PointType.line, eventPt, this.snapPoint),
            ConstrainedPoint.fromSnapOrPoint(PointType.line, eventPt, this.snapPoint)
        ];
        this.trace = [eventPt];

        // Grid on (Shift held: an ordinary line): from the corner nearest where it starts, linked to
        // what it starts on.
        const s = this.gridSnapshot;
        // As the pointer event has it: Foundry's key state can keep a key down that was let go in another window.
        const shift = !!event?.shiftKey;
        if (s && !shift) {
            this.snapPoint = this._onCorner(this.snapPoint, s);
            const at: Vec2 = this.snapPoint ? [...this.snapPoint.pt] : eventPt;
            this.walkGrid = s;
            this.walk = [nearestVertex(s, at)];
            this.head = this.snapPoint ? ConstrainedPoint.fromSnapOrPoint(PointType.line, at, this.snapPoint) : null;
            this.stroke = this._gridStroke(undefined);
        } else {
            this.walk = null;
            this.head = null;
        }

        this._updatePreview();
    }

    onDragLeftMove(event) {
        const eventPt: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        this.snapPoint = this.layer.getSnapPoint(eventPt, [SnapType.lineContour, SnapType.lineEnd, SnapType.symbol]);
        
        if (this.walk) {
            this.snapPoint = this._onCorner(this.snapPoint, this.walkGrid);
            this._walkTo(this.snapPoint ? this.snapPoint.pt : eventPt);
            this.stroke = this._gridStroke(this.snapPoint);
            this._updatePreview();
            return;
        }

        const end = ConstrainedPoint.fromSnapOrPoint(PointType.line, eventPt, this.snapPoint);
        if (this.freehand) {
            if (length2(sub2(eventPt, this.trace.at(-1))) >= 2) this.trace.push(eventPt);
            // Only the ends snap and link; the points between are where the drag went, simplified
            // (Ramer–Douglas–Peucker, 4 px) so a curve holds tens of points, not hundreds.
            const middle = simplifyPath([this.stroke[0].point, ...this.trace.slice(1, -1), end.point], 4).slice(1, -1);
            this.stroke = [this.stroke[0], ...middle.map(pt => new ConstrainedPoint(PointType.line, pt)), end];
        } else {
            this.stroke[1] = end;
        }

        this._updatePreview();
    }

    /** A stroke cut short (MapLayer.cancelDrag): nothing is left to draw on to the pointer. */
    onDragLeftCancel(): void {
        this.stroke = undefined;
        this.trace = undefined;
        this.snapPoint = undefined;
        this.walk = null;
        this.head = null;
    }

    async onDragLeftDrop(event) {
        if (pathLength(this.stroke.map(pt => pt.point)) > 10) {
            this._submitStroke();
        }
        this.layer.clearPreview();
        this.stroke = undefined;
        this.trace = undefined;
        this.walk = null;
        this.head = null;
    }

}