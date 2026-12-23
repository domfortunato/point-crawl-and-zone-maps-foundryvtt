import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Tool, pressPoint, dragPoint } from "../classes/tool.js";
import { AdjustmentPoint, NAME_HANDLE, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { add2, compareDistance, containsAabb, eq2, length2, sub2 } from "../helpers/utils.js";
import { DragOperation, PointRadius, affectedPoints, boxOf } from "./linked-move.js";
import { pickable } from "../classes/groups.js";
import { MapAccess } from "../classes/access.js";
import type { ObjectType } from "../classes/object.js";

export class AdjustTool extends Tool {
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

        for (const pt of selectedPts) this.drawHandle(pt, true);
        if (this.dragOperation !== DragOperation.move) {
            for (const pt of nonSelectedPts) this.drawHandle(pt, false);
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
        const covered = this.adjustmentPoints.filter(pt => compareDistance(pt.original, point, PointRadius) <= 0);
        if (covered.find(pt => !pt.object)) return covered.filter(pt => !pt.object);
        const names = covered.filter(pt => pt.index === NAME_HANDLE);
        const others = covered.filter(pt => pt.index !== NAME_HANDLE);
        if (!names.length || !others.length) return covered;
        const nearest = (pts: AdjustmentPoint[]) => Math.min(...pts.map(pt => length2(sub2(pt.original, point))));
        return nearest(names) < nearest(others) ? names : others;
    }

    onClickLeft(event: any) {
        const point = pressPoint(event);
        this._choose(this._covered(point), event.shiftKey);
        this.updateIndicators();
    }

    /**
     * Points picked by a click or a box: they become the selection, or with Shift the ones not selected yet
     * are added (the old filter kept a point when any selected point differed from it, so it added nothing
     * to an empty selection and added a selected point again once two were selected).
     */
    _choose(covered: AdjustmentPoint[], add: boolean) {
        if (!add) this.selectedAdjustmentPoints = covered;
        else this.selectedAdjustmentPoints.push(...covered.filter(p1 => !this.selectedAdjustmentPoints.some(p2 => p2.equals(p1))));
    }

    onDragLeftStart(event: any) {
        const point = pressPoint(event);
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

    /**
     * A drag so far: where it began, where it is (snapped, the snap kept for the marker and the links), and
     * how far the grabbed points move, measured from the handle and not from where the press fell on it.
     */
    _dragged(event: any): { pt1: Vec2, pt2: Vec2, d: Vec2 } {
        const pt1 = pressPoint(event);
        const pt2e = dragPoint(event);
        this.snapPoint = this._snapFor(pt2e);
        const pt2 = this.snapPoint ? this.snapPoint.pt : pt2e;
        return { pt1, pt2, d: add2(sub2(pt2, pt1), event.interactionData.pointOffset ?? [0, 0]) };
    }

    onDragLeftMove(event: any) {
        const { pt1, d } = this._dragged(event);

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
        const { pt1, pt2, d } = this._dragged(event);

        if (this.dragOperation === DragOperation.select) {
            const [min, max] = boxOf(pt1, pt2);

            this._choose(this.adjustmentPoints.filter(pt => containsAabb(pt.original, [min, max])), event.shiftKey);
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

    /**
     * A double-click on points takes away those that can go: a line's corner or end, a zone's corner. Away
     * from every point, on a line or a zone's edge, it adds one there.
     */
    async onDoubleClick(event: any) {
        const pt = pressPoint(event);
        const covered = this._covered(pt);
        if (covered.length) await this._remove(covered);
        else await this._add(pt);
    }

    /**
     * Add a point where a point lies on a line or a zone's edge, to each one it lies on, as one edit (an edge
     * two zones share takes it on both), picked so a drag moves it.
     */
    async _add(pt: Vec2) {
        const added = pickable(this.layer).flatMap(object => {
            const index = object.addAdjustmentPoint(pt);
            return index === undefined ? [] : [{ object, index }];
        });
        if (!added.length) return;
        this.updatePoints();
        this.selectedAdjustmentPoints = this.adjustmentPoints.filter(apt => added.some(a => a.object === apt.object && a.index === apt.index));
        const saved = this.layer.registerHistory();
        this.layer.redraw();
        this.updateIndicators();
        await saved;
    }

    /**
     * Delete: what a right-click selected, as in every tool (a press of the left button lets go of that);
     * otherwise the points picked, those that can go.
     */
    async onDeleteKey(event: any) {
        if (this.layer.selection.length || !this.selectedAdjustmentPoints.length) return super.onDeleteKey(event);
        // The layer refuses a paused player's Delete only when objects are selected, and points are not.
        if (MapAccess.refusePaused()) return;
        await this._remove(this.selectedAdjustmentPoints);
    }

    /**
     * Take points away as one edit, each object's together (a wall drawn back to its start has two at its
     * start), so a corner two zones share goes from both. An object that would be left with too few keeps
     * them all.
     */
    async _remove(points: AdjustmentPoint[]) {
        const byObject = new Map<ObjectType, number[]>();
        for (const pt of points) if (pt.object) byObject.set(pt.object, [...(byObject.get(pt.object) ?? []), pt.index]);
        let removed = false;
        for (const [object, indexes] of byObject) removed = object.removeAdjustmentPoints(indexes) || removed;
        if (!removed) return;
        this.updatePoints();
        const saved = this.layer.registerHistory();
        this.layer.redraw();
        this.updateIndicators();
        await saved;
    }

    get affectedAdjustmentPoints(): AdjustmentPoint[] {
        return affectedPoints(this.selectedAdjustmentPoints, this.layer.adjustLinked);
    }
}
