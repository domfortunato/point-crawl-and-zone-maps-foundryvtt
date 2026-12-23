import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Tool } from "../classes/tool.js";
import { AdjustmentPoint, NAME_HANDLE, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { add2, compareDistance, containsAabb, eq2, length2, sub2 } from "../helpers/utils.js";
import { DragOperation, PointRadius, affectedPoints, boxOf } from "./linked-move.js";
import { pickable } from "../classes/groups.js";

export class AdjustTool extends Tool {
    static PointRadius = PointRadius;

    adjustmentPoints: AdjustmentPoint[];
    selectedAdjustmentPoints: AdjustmentPoint[] = [];
    dragOperation: DragOperation;
    snapPoint: SnapPoint;

    activate() {
        this.layer.setSelection();
        this.updatePoints();
        this.updateIndicators();
    }

    stateInvalidated() {
        this.updatePoints();
        this.updateIndicators();
    }

    updatePoints(preserveSelection = false) {
        const prev = this.selectedAdjustmentPoints.map(pt => ({ object: pt.object, index: pt.index }));
        // Only the groups this user can pick (the Layers window): a locked line's ends are not grabbed.
        const all = pickable(this.layer).flatMap(obj => obj.getHandles());
        const sel = [];
        for (const pt of all) {
            if (preserveSelection && prev.find(item => pt.object === item.object && pt.index === item.index)) {
                sel.push(pt);
            }
        }
        this.adjustmentPoints = all;
        this.selectedAdjustmentPoints = sel;
    }

    updateIndicators() {
        this.layer.clearPreview();

        const selectedPts: Vec2[] = [];
        const nonSelectedPts: Vec2[] = [];

        for (const adjPt of this.affectedAdjustmentPoints) {
            if (!selectedPts.find(pt => eq2(pt, adjPt.original))) {
                selectedPts.push(adjPt.current);
            }
        }
        for (const adjPt of this.adjustmentPoints) {
            if (!selectedPts.find(pt => eq2(pt, adjPt.original)) && !nonSelectedPts.find(pt => eq2(pt, adjPt.original))) {
                nonSelectedPts.push(adjPt.current);
            }
        }

        for (const pt of selectedPts) {
            this.layer.preview.addChild(
                new PIXI.Graphics()
                    .lineStyle(4, canvas.pczm._selectionColorHex)
                    .drawCircle(pt[0], pt[1], AdjustTool.PointRadius)
            );
        }
        if (this.dragOperation !== DragOperation.move) {
            for (const pt of nonSelectedPts) {
                this.layer.preview.addChild(
                    new PIXI.Graphics()
                        .lineStyle(2, 0xffffff)
                        .drawCircle(pt[0], pt[1], AdjustTool.PointRadius)
                );
            }
        }

        if (this.snapPoint) {
            this.drawSnapMarker(this.snapPoint.pt);
        }
    }

    /**
     * The handles a press reaches. A zone's name is at the zone's middle until it is placed, where a symbol
     * or a line's end often is: of the two, the press takes the nearer, and the other one when they are level.
     */
    _covered(point: Vec2): AdjustmentPoint[] {
        const covered = this.adjustmentPoints.filter(pt => compareDistance(pt.original, point, AdjustTool.PointRadius) <= 0);
        if (covered.find(pt => !pt.object)) return covered.filter(pt => !pt.object);
        const names = covered.filter(pt => pt.index === NAME_HANDLE);
        const others = covered.filter(pt => pt.index !== NAME_HANDLE);
        if (!names.length || !others.length) return covered;
        const nearest = (pts: AdjustmentPoint[]) => Math.min(...pts.map(pt => length2(sub2(pt.original, point))));
        return nearest(names) < nearest(others) ? names : others;
    }

    onClickLeft(event: any) {
        const point: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const covered = this._covered(point);
        if (!event.shiftKey) {
            this.selectedAdjustmentPoints = covered;
        } else {
            // Shift adds the covered points that are not selected yet: the old filter kept a point when
            // any selected point differed from it, so it added nothing to an empty selection
            // and added a selected point again once two were selected.
            this.selectedAdjustmentPoints.push(...covered.filter(p1 => !this.selectedAdjustmentPoints.some(p2 => p2.equals(p1))));
        }
        this.updateIndicators();
    }

    onDragLeftStart(event: any) {
        const point: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const adjPts = this._covered(point);
        const cmpPt = adjPts[0]?.original;
        event.interactionData.pointOffset = cmpPt ? sub2(point, cmpPt) : [0, 0];
        const coveredEqual = cmpPt && adjPts.slice(1).every(pt => eq2(pt.original, cmpPt));
        let selectedMatching = cmpPt && !!this.selectedAdjustmentPoints.find(pt => eq2(pt.original, cmpPt));

        if (!selectedMatching && adjPts.length) {
            this.selectedAdjustmentPoints = adjPts;
            selectedMatching = true;
        }

        if (cmpPt && coveredEqual && selectedMatching) {
            this.dragOperation = DragOperation.move;
        } else {
            this.dragOperation = DragOperation.select;
        }
    }

    /** Where a drag of the selected points snaps to: nowhere when they are only zones' names, which link to nothing. */
    _snapFor(pt: Vec2): SnapPoint {
        const pts = this.selectedAdjustmentPoints;
        if (pts.length && pts.every(apt => apt.index === NAME_HANDLE)) return undefined;
        return this.layer.getSnapPoint(pt, [SnapType.line, SnapType.lineContour, SnapType.lineEnd, SnapType.symbol], pts.map(apt => apt.object));
    }

    onDragLeftMove(event: any) {
        const pt1: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const pt2e: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        this.snapPoint = this._snapFor(pt2e);
        const pt2 = this.snapPoint ? this.snapPoint.pt : pt2e;

        const d = add2(sub2(pt2, pt1), event.interactionData.pointOffset ?? [0, 0]);

        if (this.dragOperation === DragOperation.select) {
            this.layer.clearPreview();
            this.updateIndicators();

            this.drawBoxOutline(pt1, d);
        } else {
            for (const apt of this.affectedAdjustmentPoints) {
                const pt = add2(apt.original, d);
                if (apt.object.setAdjustmentPoint(apt.index, new ConstrainedPoint(apt.type, pt, this.snapPoint?.object, this.snapPoint?.t), false)) {
                    apt.current = apt.object.handlePlace(apt.index) ?? pt;
                }
            }
            this.layer.redraw(false);
            this.updateIndicators();
        }
    }

    /** A move cut short (MapLayer.cancelDrag): every point's handle shows again, and no snap. */
    onDragLeftCancel(): void {
        this.dragOperation = undefined;
        this.snapPoint = undefined;
    }

    async onDragLeftDrop(event: any) {
        const pt1: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const pt2e: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        this.snapPoint = this._snapFor(pt2e);
        const pt2 = this.snapPoint ? this.snapPoint.pt : pt2e;

        const d = add2(sub2(pt2, pt1), event.interactionData.pointOffset ?? [0, 0]);

        if (this.dragOperation === DragOperation.select) {
            const [min, max] = boxOf(pt1, pt2);

            const covered = this.adjustmentPoints.filter(pt => containsAabb(pt.original, [min, max]));
            if (!event.shiftKey) {
                this.selectedAdjustmentPoints = covered;
            } else {
                // As a shift-click: add only what is not selected yet.
                this.selectedAdjustmentPoints.push(...covered.filter(p1 => !this.selectedAdjustmentPoints.some(p2 => p2.equals(p1))));
            }
        } else {
            for (const apt of this.affectedAdjustmentPoints) {
                const pt = add2(apt.original, d);
                if (this.snapPoint && eq2(pt, this.snapPoint.pt)) {
                    apt.object.setAdjustmentPoint(apt.index, new ConstrainedPoint(apt.type, pt, this.snapPoint.object, this.snapPoint.t), true);
                } else {
                    apt.object.setAdjustmentPoint(apt.index, new ConstrainedPoint(apt.type, pt), true);
                }
            }
            this.updatePoints(true);
            this.layer.registerHistory();

            this.layer.redraw();
        }

        this.dragOperation = undefined;
        this.snapPoint = undefined;
        
        this.updateIndicators();
    }

    get affectedAdjustmentPoints(): AdjustmentPoint[] {
        return affectedPoints(this.selectedAdjustmentPoints, this.layer.adjustLinked);
    }
}
