import { PointType, SnapPoint, SnapType, Vec2 } from "../../dto.js";
import { add2, dotProduct, lengthAndUnitVector, mult2, normal, pathLength, pointAlongPath, sub2 } from "../../helpers/utils.js";
import { Line } from "../line.js";

/** One wave of the path, from prevPt to nextPt along u, bulging to the side n. */
function waveTo(gfx: any, prevPt: Vec2, nextPt: Vec2, u: Vec2, n: Vec2, size: number) {
    const cp1 = add2(prevPt, mult2(add2(u, n), 8.0 * size));
    const cp2 = add2(nextPt, mult2(add2(mult2(u, -1), n), 8.0 * size));
    gfx.bezierCurveTo(...cp1, ...cp2, ...nextPt);
}

/** The points a Graphics' current path runs through, as [x, y] pairs. */
function pathPoints(gfx: any): Vec2[] {
    const points = gfx.currentPath.points;
    return [...Array(points.length / 2).keys()].map(i => [points[i * 2], points[i * 2 + 1]]);
}

export class WaveLine extends Line {
    get strokeWidth(): number {
        return 3 * this.size;
    }

    get path(): Vec2[] {
        // A path, curve or corners, waves on along it with no break at a corner.
        if (this.isPath) return this._curvedPath();
        const gfx = new PIXI.Graphics();
        const pts = this.drawPath;
        for (let i = 0; i < pts.length - 1; i++) {
            const pt1 = pts[i];
            const pt2 = pts[i+1];
            const d = sub2(pt2, pt1);
            const [l, u] = lengthAndUnitVector(d);
            let n = normal(u);

            const step = 32.0 * this.size;
            const intermediateCount = Math.max(Math.floor((l - step / 2) / step), 0);
            const stops = [
                ...[...Array(intermediateCount).keys()].map(j => add2(pt1, mult2(u, step * (j+1)))),
                pt2
            ];

            gfx.moveTo(...pt1);
            let prevPt = pt1;
            for (const nextPt of stops) {
                waveTo(gfx, prevPt, nextPt, u, n, this.size);

                prevPt = nextPt;
                n = mult2(n, -1);
            }
        }
        return pathPoints(gfx);
    }

    /**
     * The waves along a path (a smooth line's curve, or a straight line's corners): a crest every 32 px
     * of its length, as a straight line has, each bent to the path's direction between them.
     */
    _curvedPath(): Vec2[] {
        const base = this.drawPath;
        const l = pathLength(base);
        const step = 32.0 * this.size;
        const count = Math.max(Math.floor((l - step / 2) / step), 0);
        const stops = [...[...Array(count).keys()].map(j => step * (j + 1) / l), 1].map(t => pointAlongPath(base, t).pt);
        const gfx = new PIXI.Graphics();
        let prevPt = base[0];
        let side = 1;
        gfx.moveTo(...prevPt);
        for (const nextPt of stops) {
            const [, u] = lengthAndUnitVector(sub2(nextPt, prevPt));
            const n = mult2(normal(u), side);
            waveTo(gfx, prevPt, nextPt, u, n, this.size);
            prevPt = nextPt;
            side = -side;
        }
        return pathPoints(gfx);
    }

    /**
     * The point of a straight line's waves at distance pl along it from pt0 (u its direction): on
     * the path's segment that spans pl, as far along it as pl is between its ends. Undefined
     * beyond the path's ends.
     */
    _contourAt(pt0: Vec2, u: Vec2, pl: number): Vec2 | undefined {
        const path = this.path;
        const n = path.findIndex((pt, i) => (i < path.length - 1) && (dotProduct(u, sub2(pt, pt0)) <= pl) && (dotProduct(u, sub2(path[i+1], pt0)) > pl));
        if (n >= 0) {
            const pt1s = path[n];
            const pt2s = path[n+1];
            const ds = sub2(pt2s, pt1s);
            const l1 = dotProduct(u, sub2(pt1s, pt0));
            const l2 = dotProduct(u, sub2(pt2s, pt0));
            const t = (pl - l1) / (l2 - l1);
            const [ls, us] = lengthAndUnitVector(ds);
            return add2(pt1s, mult2(us, t * ls));
        }
        return undefined;
    }

    makeGraphics(): any {
        const gfx = new PIXI.Graphics()
            .lineStyle(this.strokeWidth, this._currentColorHex);
        const poly = new PIXI.Polygon(...this.path.flatMap(p => p));
        poly.closeStroke = false;
        return gfx.drawPolygon(poly);
    }

    getSnapPoints(pt: Vec2, types: SnapType[]) {
        // A path snaps to its centre (Line); its crests are 6 px (times its size) either side of it.
        if (this.isPath) return super.getSnapPoints(pt, types);
        const result: SnapPoint[] = [];
        const config = CONFIG.pczm.snap;

        if (types.includes(SnapType.lineEnd)) {
            // The ends, as a straight line of any style has them.
            result.push(...super.getSnapPoints(pt, [SnapType.lineEnd]));
        }
        if (!result.length && (types.includes(SnapType.lineContour) || types.includes(SnapType.line))) {
            // Either snap takes the whole band the line is drawn on: its waves, its centre line (a crest
            // is 6 px off it, times the size), what lies between, and a line's snap distance beyond.
            // The point snaps onto the waves, where getParametricPoint puts what is linked there.
            const pt0 = this.points[0].point;
            const pt1 = this.points[1].point;
            const p = sub2(pt, pt0);
            const d = sub2(pt1, pt0);
            const [l, u] = lengthAndUnitVector(d);
            const pl = dotProduct(u, p);
            const spt = this._contourAt(pt0, u, pl);
            const n = normal(u);
            const side = dotProduct(n, p);
            const wave = spt ? dotProduct(n, sub2(spt, pt0)) : 0;
            if (pl >= 0 && pl <= l && side >= Math.min(0, wave) - config.line && side <= Math.max(0, wave) + config.line) {
                const type = types.includes(SnapType.lineContour) ? SnapType.lineContour : SnapType.line;
                result.push(new SnapPoint(spt ?? add2(pt0, mult2(u, pl)), this, pl / l, type));
            }
        }

        return result;
    }

    /** A straight line's point at t, on its waves for whatever is linked there: a line's end, a waypoint, a label. */
    getParametricPoint(t: number, type: PointType): Vec2 {
        if (!this.isPath) {
            const pt0 = this.points[0].point;
            const pt1 = this.points[1].point;
            const [l, u] = lengthAndUnitVector(sub2(pt1, pt0));
            const spt = this._contourAt(pt0, u, l * t);
            if (spt) return spt;
        }
        return super.getParametricPoint(t, type);
    }
}