import { ConstrainedPoint } from "../classes/constrained-point.js";
import { AdjustmentPoint, Vec2 } from "../dto.js";
import { add2, compareDistance } from "../helpers/utils.js";

/** What a drag with the select or adjust tool does: move what it grabbed, or draw a box to select. */
export enum DragOperation {
    move,
    select
}

/** How near a point a click must be to grab it, in map pixels. */
export const PointRadius = 10;

/** Whether a click at a point closes a shape placed corner by corner: on its first corner, with three or more down. */
export function closesAt(corners: Vec2[], pt: Vec2): boolean {
    return corners.length >= 3 && compareDistance(corners[0], pt, PointRadius) <= 0;
}

/** The corners [min, max] of the box spanned by two points. */
export function boxOf(pt1: Vec2, pt2: Vec2): [Vec2, Vec2] {
    const min: Vec2 = [Math.min(pt1[0], pt2[0]), Math.min(pt1[1], pt2[1])];
    const max: Vec2 = [Math.max(pt1[0], pt2[0]), Math.max(pt1[1], pt2[1])];
    return [min, max];
}

/**
 * The points a move takes, from the points grabbed, spot by spot: with linked objects following
 * (adjustLinked), the free points there, and the ones linked to them follow; otherwise the first
 * linked one only, which comes loose. All the points at a spot when it has none of those.
 */
export function affectedPoints(points: AdjustmentPoint[], adjustLinked: boolean): AdjustmentPoint[] {
    const pointGroups: Record<string, AdjustmentPoint[]> = {};
    for (const pt of points) {
        const key = `${pt.original[0]},${pt.original[1]}`;
        pointGroups[key] = [...(pointGroups[key] ?? []), pt];
    }

    return Object.values(pointGroups).flatMap(pts => {
        let candidates;
        if (adjustLinked) {
            candidates = pts.filter(pt => !pt.isConstrained);
        } else {
            candidates = pts.filter(pt => !!pt.isConstrained).slice(0, 1);
        }
        return candidates.length ? candidates : pts;
    });
}

/** Move each point to where it was plus d: a step of a drag (final false), or its end (true). */
export function moveBy(points: AdjustmentPoint[], d: Vec2, final: boolean) {
    for (const apt of points) {
        apt.object.setAdjustmentPoint(apt.index, new ConstrainedPoint(apt.type, add2(apt.original, d)), final);
    }
}
