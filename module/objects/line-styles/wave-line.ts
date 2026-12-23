import { PointType, SnapPoint, SnapType, Vec2 } from "../../dto.js";
import { add2, dotProduct, lengthAndUnitVector, mult2, nearestOnPath, normal, pathLength, pointAlongPath, sub2 } from "../../helpers/utils.js";
import { Line } from "../line.js";

/** One wave of the path, from prevPt to nextPt along u, bulging to the side n. */
function waveTo(gfx: any, prevPt: Vec2, nextPt: Vec2, u: Vec2, n: Vec2, size: number) {
    const cp1 = add2(prevPt, mult2(add2(u, n), 8.0 * size));
    const cp2 = add2(nextPt, mult2(add2(mult2(u, -1), n), 8.0 * size));
    gfx.bezierCurveTo(...cp1, ...cp2, ...nextPt);
}

/** One wave of a path: from one stop to the next, bulging to the side n. */
interface Wave {
    from: Vec2;
    to: Vec2;
    n: Vec2;
}

/**
 * The point of a wave a distance `a` along its chord (from its start towards its end): the cubic waveTo draws,
 * found by halving, as its progress along the chord only grows (its control points are 8 px, times the size,
 * in from either end of a chord 16 px long or more).
 */
function waveAlong({ from, to, n }: Wave, a: number, size: number): Vec2 {
    const [c, u] = lengthAndUnitVector(sub2(to, from));
    const p1 = add2(from, mult2(add2(u, n), 8.0 * size));
    const p2 = add2(to, mult2(add2(mult2(u, -1), n), 8.0 * size));
    const at = (s: number): Vec2 => {
        const r = 1 - s;
        return add2(add2(mult2(from, r * r * r), mult2(p1, 3 * r * r * s)), add2(mult2(p2, 3 * r * s * s), mult2(to, s * s * s)));
    };
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        if (dotProduct(u, sub2(at(mid), from)) < Math.min(a, c)) lo = mid;
        else hi = mid;
    }
    return at((lo + hi) / 2);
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
    _waves(): Wave[] {
        const base = this.drawPath;
        const l = pathLength(base);
        const step = 32.0 * this.size;
        const count = Math.max(Math.floor((l - step / 2) / step), 0);
        const stops = [...[...Array(count).keys()].map(j => step * (j + 1) / l), 1].map(t => pointAlongPath(base, t).pt);
        const waves: Wave[] = [];
        let from = base[0];
        let side = 1;
        for (const to of stops) {
            const [, u] = lengthAndUnitVector(sub2(to, from));
            waves.push({ from, to, n: mult2(normal(u), side) });
            from = to;
            side = -side;
        }
        return waves;
    }

    _curvedPath(): Vec2[] {
        const waves = this._waves();
        const gfx = new PIXI.Graphics();
        gfx.moveTo(...waves[0].from);
        for (const wave of waves) {
            const [, u] = lengthAndUnitVector(sub2(wave.to, wave.from));
            waveTo(gfx, wave.from, wave.to, u, wave.n, this.size);
        }
        return pathPoints(gfx);
    }

    /**
     * A path's point on its waves at t along its centre line, for what is linked there: on the wave whose
     * chord spans it (the nearest, where a bend gives two), as far along that chord as it is. Undefined
     * beyond the waves' ends (an arrowhead's).
     */
    _waveAt(t: number): Vec2 | undefined {
        const pt = pointAlongPath(this.centerline, t).pt;
        let best: { at: Vec2, off: number } | undefined;
        for (const wave of this._waves()) {
            const [c, u] = lengthAndUnitVector(sub2(wave.to, wave.from));
            const a = dotProduct(u, sub2(pt, wave.from));
            if (!c || a < 0 || a > c) continue;
            const off = Math.abs(dotProduct(normal(u), sub2(pt, wave.from)));
            if (!best || off < best.off) best = { at: waveAlong(wave, a, this.size), off };
        }
        return best?.at;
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
        return this._strokeOpen(this.path);
    }

    getSnapPoints(pt: Vec2, types: SnapType[]) {
        const result: SnapPoint[] = [];
        const config = CONFIG.pczm.snap;
        if (this.isPath) {
            // Its ends as any line's; else the band its waves are drawn on, crests 6 px (times its size)
            // either side of its centre line and a line's snap distance beyond, onto the waves.
            const ends = types.includes(SnapType.lineEnd) ? super.getSnapPoints(pt, [SnapType.lineEnd]) : [];
            if (ends.length || !(types.includes(SnapType.lineContour) || types.includes(SnapType.line))) return ends;
            const near = nearestOnPath(this.centerline, pt);
            if (near.dist > config.line + 6 * this.size) return [];
            const type = types.includes(SnapType.lineContour) ? SnapType.lineContour : SnapType.line;
            return [new SnapPoint(this._waveAt(near.t) ?? near.pt, this, near.t, type)];
        }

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

    /**
     * Its point at t, on its waves for whatever is linked there (a line's end, a waypoint, a label), on a
     * straight line, one with corners or a curve alike: a corner added to a straight line moves nothing.
     */
    getParametricPoint(t: number, type: PointType): Vec2 {
        if (!this.isPath) {
            const pt0 = this.points[0].point;
            const pt1 = this.points[1].point;
            const [l, u] = lengthAndUnitVector(sub2(pt1, pt0));
            const spt = this._contourAt(pt0, u, l * t);
            if (spt) return spt;
        } else {
            const spt = this._waveAt(t);
            if (spt) return spt;
        }
        return super.getParametricPoint(t, type);
    }
}