import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Tool } from "../classes/tool.js";
import { AdjustmentPoint, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { add2, compareDistance, sub2 } from "../helpers/utils.js";
import { Area, Box } from "../objects/area.js";
import { Zone } from "../objects/zone.js";
import { AdjustTool } from "./adjust-tool.js";
import { templatePath } from "../constants.js";
import { snapshotOf } from "../helpers/grid-cells.js";
import { GridOutline, isGridShape } from "../objects/grid-shape.js";
import { GridBrush } from "./grid-brush.js";
import { pickable } from "../classes/groups.js";

/**
 * The zone tool: drag a rectangle (or, with the Ellipse toggle, an ellipse), click corner by corner, or with
 * the Grid toggle paint the Scene's cells. A finished shape goes straight on the map, unnamed: its name and
 * tags are in its right-click menu. Zones are solid by default, so they read as regions. It also edits the
 * areas of the old Area tool, still on older maps.
 */
export class DrawZoneTool extends Tool {
    /** The narrowest a dragged rectangle may be, in map pixels: anything thinner is a wobble. */
    static MinDragSize = 8;

    selectedAdjustmentPoint: AdjustmentPoint;

    /** A zone being drawn corner by corner: the corners placed so far. */
    corners: Vec2[] = [];
    /** Whether the last click closed the shape (at its first corner): a second one just after it edits nothing. */
    justClosed = false;
    /** Where the corner being placed or dragged snaps to, for the marker. */
    snapPoint: SnapPoint | undefined;

    get drafting(): boolean {
        return this.corners.length > 0;
    }

    get keepsSelection(): boolean {
        return true;
    }

    activePattern: string = CONFIG.pczm.patterns.solid ? "solid" : Object.keys(CONFIG.pczm.patterns)[0];

    /** The Grid toggle: strokes paint cells of the Scene's grid instead of drawing a polygon. */
    grid = false;
    /** The outline new grid shapes get, and the selected one is switched to: "cells", or null for the outer border. */
    outline: GridOutline = null;
    /** The Eraser toggle: strokes erase cells. Only with Grid on: turning Grid off turns it off. */
    eraser = false;
    /**
     * The Ellipse toggle: a drag draws an ellipse filling the box dragged (Shift: a circle), and a click on
     * the empty map starts no corner-by-corner shape. It and Grid exclude each other.
     */
    ellipse = false;
    brush = new GridBrush(this);

    /** Whether strokes paint cells: the Grid toggle on, on a Scene with a grid. */
    get gridActive(): boolean {
        return this.grid && !!snapshotOf(canvas.grid);
    }

    get selectedArea(): Area {
        const obj = this.layer.selection[0];
        return obj instanceof Area ? obj as Area : undefined;
    }

    activate() {
        this._setupOptionsElement();
        this.layer.setSelection();
    }

    deactivate() {
        this.cancel();
        this.brush.clear();
        this._removeOptionsElement();
    }

    get optionsTemplatePath(): string {
        return templatePath("draw-area-tool-options");
    }

    optionsContext() {
        return {
            styles: CONFIG.pczm.patterns,
            activePattern: this.activePattern,
            // Shown as the tool acts on this Scene: Grid and the Eraser left on in a Scene with a grid
            // show off (and greyed out) in one without.
            grid: this.gridActive,
            gridAvailable: !!snapshotOf(canvas.grid),
            // The Outline and Eraser toggles act on cells: greyed out while Grid is off.
            gridOn: this.gridActive,
            outlineCells: this.outline === "cells",
            eraser: this.eraser && this.gridActive,
            ellipse: this.ellipse
        };
    }

    optionsActions() {
        return {
            "set-area-pattern": (target) => {
                this.activePattern = target.dataset.areaPattern;
                this._updateOptionsElement();

                if (this.selectedArea) {
                    this.selectedArea.pattern = this.activePattern;
                    this.layer.registerHistory();
                    this.layer.redraw();
                }
            },
            "toggle-grid": () => {
                if (!snapshotOf(canvas.grid)) return;
                this.grid = !this.grid;
                if (!this.grid) this.eraser = false;
                if (this.grid) this.ellipse = false;
                this.cancel();
                this.brush.clear();
                this._updateOptionsElement();
                this.updateIndicators();
            },
            // New grid shapes, and the selected one (as one edit).
            "toggle-outline": () => {
                if (!this.gridActive) return;
                this.outline = this.outline === "cells" ? null : "cells";
                this._updateOptionsElement();
                const target = this.brush.target();
                if (target && target.outline !== this.outline) {
                    target.outline = this.outline;
                    this.layer.registerHistory();
                    this.layer.redraw();
                }
            },
            "toggle-eraser": () => {
                if (!this.gridActive) return;
                this.eraser = !this.eraser;
                this._updateOptionsElement();
            },
            "toggle-ellipse": () => {
                this.ellipse = !this.ellipse;
                if (this.ellipse) {
                    this.grid = false;
                    this.eraser = false;
                    this.brush.clear();
                }
                this.cancel();
                this._updateOptionsElement();
                this.updateIndicators();
            }
        };
    }

    updateIndicators() {
        this.layer.clearPreview();

        const adjPts = this.selectedArea?.shapeHandles() ?? [];

        for (let i = 0; i < adjPts.length; i++) {
            const pt = adjPts[i];
            const gfx = new PIXI.Graphics()
            if (pt.index === this.selectedAdjustmentPoint?.index) {
                gfx.lineStyle(4, canvas.pczm._selectionColorHex);
            } else {
                gfx.lineStyle(2, 0xffffff);
            }

            this.layer.preview.addChild(gfx.drawCircle(...pt.current, AdjustTool.PointRadius));
        }
    }

    stateInvalidated() {
        this.cancel();
        this.brush.clear();
        this.selectedAdjustmentPoint = undefined;
        this.updateIndicators();
    }

    /** Drop an unfinished shape. */
    cancel() {
        if (!this.corners.length) return;
        this.corners = [];
        this.snapPoint = undefined;
        this.layer.clearPreview();
    }

    /**
     * Where a corner placed or dragged to a point goes: onto a line's end or body, or another zone's
     * corner or edge, within the snap distances (the marker shows it), else the point to the pixel. A
     * dragged corner never snaps to its own zone.
     */
    _snapCorner(pt: Vec2, own?: Area): Vec2 {
        this.snapPoint = this.layer.getSnapPoint(pt, [SnapType.lineEnd, SnapType.lineContour], own ? [own] : undefined);
        return this.snapPoint ? [this.snapPoint.pt[0], this.snapPoint.pt[1]] : [Math.round(pt[0]), Math.round(pt[1])];
    }

    /** Whether a handle is a polygon's corner, which snaps: not an ellipse's side, nor a zone's name. */
    _snapsHandle(apt: AdjustmentPoint | undefined): boolean {
        return !!apt && apt.index >= 0 && apt.object instanceof Area && !apt.object.ellipse;
    }

    /** Make the shape drawn corner by corner an area, with 3 corners at least, as one edit. */
    finish() {
        const corners = this.corners;
        this.corners = [];
        this.layer.clearPreview();
        if (corners.length < 3) return;
        this.place(corners);
    }

    /** Put a finished shape on the map, as one edit, and select it; an ellipse's points are its corners. */
    place(points: Vec2[], ellipse = false) {
        const shape = new Zone();
        shape.construct(points, this.activePattern);
        shape.ellipse = ellipse;
        this.layer.addObject(shape);
        this.layer.setSelection(shape);
        this.selectedAdjustmentPoint = undefined;
        this.updateIndicators();
    }

    /** The unfinished shape: its corners joined, an edge on to the pointer, and a faint one back to the first. */
    drawDraft(pointer?: Vec2) {
        this.layer.clearPreview();
        if (!this.corners.length) return;
        const color = canvas.pczm._selectionColorHex;
        const width = (CONFIG.pczm.patterns[this.activePattern]?.lineWidth ?? 4) / (canvas.stage.scale.x || 1) * 0.75;
        const pts = pointer ? [...this.corners, pointer] : this.corners;
        const gfx = new PIXI.Graphics().lineStyle(Math.max(width, 2), color);
        gfx.moveTo(...pts[0]);
        for (const pt of pts.slice(1)) gfx.lineTo(...pt);
        if (pts.length > 2) {
            gfx.lineStyle(Math.max(width, 2), color, 0.35).lineTo(...pts[0]);
        }
        const closing = pointer && this.corners.length >= 3 && compareDistance(this.corners[0], pointer, AdjustTool.PointRadius) <= 0;
        this.corners.forEach((pt, i) => {
            gfx.lineStyle(2, i === 0 && closing ? color : 0xffffff).drawCircle(...pt, i === 0 && closing ? AdjustTool.PointRadius * 1.5 : AdjustTool.PointRadius * 0.6);
        });
        this.layer.preview.addChild(gfx);
        if (pointer && this.snapPoint) this.drawSnapMarker(this.snapPoint.pt);
    }

    /**
     * Whether a press is the second of a double-click on the first corner, whose first closed the shape: it
     * leaves the new zone alone, where it would take that corner off it, or drag the corner when it slips.
     */
    _afterClosing(event: any): boolean {
        return this.justClosed && !!event.interactionData.second;
    }

    /** Place a corner (snapped, else rounded to the pixel), or close the shape at the first one. */
    _addCorner(pt: Vec2) {
        const corner = this._snapCorner(pt);
        this.snapPoint = undefined;
        if (this.corners.length >= 3 && compareDistance(this.corners[0], corner, AdjustTool.PointRadius) <= 0) {
            this.finish();
            return;
        }
        const last = this.corners[this.corners.length - 1];
        if (last && compareDistance(last, corner, 3) <= 0) return;
        this.corners.push(corner);
        this.drawDraft();
    }

    onMouseMove(event: any, point: any) {
        if (this.gridActive) return this.brush.onMouseMove(event, point);
        if (this.drafting) this.drawDraft(this._snapCorner([point.x, point.y]));
    }

    onClickLeft(event: any) {
        if (this.gridActive) return void this.brush.onClickLeft(event);
        const eventPt: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        this.justClosed = false;

        // Drawing corner by corner: every click is a corner, except that with only the first one down, a
        // click on an area's edge selects that area instead (so "click away, then pick an area" works).
        if (this.drafting) {
            const onArea = this.corners.length === 1 && (pickable(this.layer).filter(o => o instanceof Area) as Area[]).some(a => a.lineHitTest(eventPt));
            if (!onArea) {
                this._addCorner(eventPt);
                this.justClosed = !this.drafting;
                return;
            }
            this.cancel();
        }

        const select = (area, pt) => {
            if (area) {
                this.layer.setSelection(area);

                this.activePattern = area.pattern;
                this._updateOptionsElement();
            } else {
                this.layer.setSelection();
            }
            this.selectedAdjustmentPoint = pt;
            this.updateIndicators();
        }

        const adjPts = this.selectedArea?.shapeHandles() ?? [];
        const adjPt = adjPts.find(pt => compareDistance(pt.original, eventPt, AdjustTool.PointRadius) <= 0);
        if (adjPt) {
            select(this.selectedArea, adjPt);
            return;
        }

        for (const area of pickable(this.layer).filter(o => o instanceof Area) as Area[]) {
            if (area.lineHitTest(eventPt)) {
                select(area, undefined);
                return;
            }
        }

        // Empty map: nothing selected, and the first corner of a new area (an ellipse is only dragged).
        select(undefined, undefined);
        if (!this.ellipse) this._addCorner(eventPt);
    }

    async onDoubleClick(event: any) {
        if (this.gridActive) return;
        const eventPt: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];

        // The double-click's first click placed the last corner.
        if (this.drafting) {
            this.finish();
            return;
        }
        if (this._afterClosing(event)) return;

        const area = this.selectedArea;
        const adjPts = area?.shapeHandles() ?? [];
        const adjPt = adjPts.find(pt => compareDistance(pt.original, eventPt, AdjustTool.PointRadius) <= 0);
        if (adjPt) {
            area.removeVertex(adjPt.index);
            this.selectedAdjustmentPoint = undefined;
            await this.layer.registerHistory();
        } else {
            for (const area of pickable(this.layer).filter(o => o instanceof Area) as Area[]) {
                const hit = area.lineHitTest(eventPt);
                if (hit) {
                    area.addVertex(...hit);
                    await this.layer.registerHistory();
                    break;
                }
            }
        }

        this.layer.redraw();
        this.updateIndicators();
    }

    onDragLeftStart(event: any): void {
        if (this.gridActive) return this.brush.onDragLeftStart(event);
        const pt1: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        if (this.drafting || this._afterClosing(event)) return;

        const adjPts = this.selectedArea?.shapeHandles() ?? [];
        const adjPt = adjPts.find(pt => compareDistance(pt.original, pt1, AdjustTool.PointRadius) <= 0);

        this.selectedAdjustmentPoint = adjPt;
    }

    onDragLeftMove(event: any) {
        if (this.gridActive) return this.brush.onDragLeftMove(event);
        if (this._afterClosing(event)) return;
        const pt1: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const pt2: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        const d = sub2(pt2, pt1);
        if (this.drafting) {
            this.drawDraft(this._snapCorner(pt2));
            return;
        }

        if (this.selectedAdjustmentPoint) {
            const apt = this.selectedAdjustmentPoint;
            const to = add2(apt.original, d);
            const pt = this._snapsHandle(apt) ? this._snapCorner(to, apt.object as Area) : to;
            if (apt.object.setAdjustmentPoint(apt.index, new ConstrainedPoint(apt.type, pt), false)) {
                apt.current = pt;
            }
            this.layer.redraw(false);
            this.updateIndicators();
            if (this.snapPoint) this.drawSnapMarker(this.snapPoint.pt);
        } else if (this.ellipse) {
            this.layer.clearPreview();
            const [l, t, r, b] = this._ellipseBox(pt1, pt2, !!event?.shiftKey);
            if (r - l > 3 || b - t > 3) {
                this.layer.preview.addChild(new PIXI.Graphics()
                    .lineStyle(CONFIG.pczm.patterns[this.activePattern]?.lineWidth ?? 4, 0x0)
                    .drawEllipse((l + r) / 2, (t + b) / 2, (r - l) / 2, (b - t) / 2));
            }
        } else {
            this.layer.clearPreview();

            this.drawBoxOutline(pt1, d, CONFIG.pczm.patterns[this.activePattern]?.lineWidth ?? 4, 0x0);
        }
    }

    /** The box an ellipse is dragged in, to the pixel: from one corner to the other, square with Shift (a circle as wide as the drag is long). */
    _ellipseBox(pt1: Vec2, pt2: Vec2, square: boolean): Box {
        let [dx, dy] = sub2(pt2, pt1);
        if (square) {
            const s = Math.max(Math.abs(dx), Math.abs(dy));
            dx = (dx < 0 ? -1 : 1) * s;
            dy = (dy < 0 ? -1 : 1) * s;
        }
        const x0 = Math.round(pt1[0]), y0 = Math.round(pt1[1]), x1 = Math.round(pt1[0] + dx), y1 = Math.round(pt1[1] + dy);
        return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
    }

    /** A stroke cut short: its preview goes, and nothing is painted. */
    onDragLeftCancel(): void {
        this.brush.onDragLeftCancel();
    }

    async onDragLeftDrop(event: any) {
        if (this.gridActive) return this.brush.onDragLeftDrop(event);
        if (this._afterClosing(event)) return;
        const pt1: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const pt2: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        const d = sub2(pt2, pt1);
        // Drawing corner by corner: a click that wobbled into a drag is still a corner.
        if (this.drafting) {
            this._addCorner(pt2);
            return;
        }

        if (this.selectedAdjustmentPoint) {
            const apt = this.selectedAdjustmentPoint;
            const to = add2(apt.original, d);
            const pt = this._snapsHandle(apt) ? this._snapCorner(to, apt.object as Area) : to;
            this.snapPoint = undefined;
            if (apt.object.setAdjustmentPoint(apt.index, new ConstrainedPoint(apt.type, pt), true)) {
                apt.current = pt;
            }
            await this.layer.registerHistory();
            this.layer.redraw(false);
            this.updateIndicators();
        } else {
            this.layer.clearPreview();
            if (this.ellipse) {
                const box = this._ellipseBox(pt1, pt2, !!event?.shiftKey);
                if (Math.min(box[2] - box[0], box[3] - box[1]) < DrawZoneTool.MinDragSize) return;
                this.place(Area.ellipsePoints(box), true);
                return;
            }
            // A drag only a few pixels wide or high (a wobble) is no shape: nothing to place.
            if (Math.min(Math.abs(d[0]), Math.abs(d[1])) < DrawZoneTool.MinDragSize) return;
            this.place([pt1, [pt2[0], pt1[1]], pt2, [pt1[0], pt2[1]]]);
        }
    }

    async onDeleteKey(event: any) {
        // Drawing corner by corner: take back the last corner.
        if (this.drafting) {
            this.corners.pop();
            this.drawDraft();
            return;
        }
        // A corner picked: that corner. Otherwise what is selected, as with a side of an ellipse or a shape
        // of cells, which have no corner to take.
        const area = this.selectedArea;
        if (!area || !this.selectedAdjustmentPoint || area.ellipse || isGridShape(area)) return super.onDeleteKey(event);
        area.removeVertex(this.selectedAdjustmentPoint.index);
        await this.layer.registerHistory();
        this.layer.redraw();
        this.updateIndicators();
    }
}