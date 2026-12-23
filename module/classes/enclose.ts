import type { MapLayer } from "../map-layer.js";
import type { Vec2 } from "../dto.js";
import { Line } from "../objects/line.js";
import { ObjectType } from "./object.js";
import { Zone } from "../objects/zone.js";
import { eq2 } from "../helpers/utils.js";

/** Whether a line was drawn back to its start (a town wall): three corners or more, the last point a copy of the first. */
const closesItself = (line: Line): boolean => line.points.length >= 4 && eq2(line.points[0].point, line.points.at(-1).point);

export function isClosedLine(o: unknown): o is Line {
    return o instanceof Line && closesItself(o);
}

/** Lines that close a ring (one closed line, or several joined end to end), and the ring's corners in order. */
export interface Ring {
    lines: Line[];
    corners: Vec2[];
}

const ends = (line: Line): [Vec2, Vec2] => [line.points[0].point, line.points.at(-1).point];

/** Two ends meet when they lie within the distance at which a line's end snaps onto another's. */
const meet = (a: Vec2, b: Vec2): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= CONFIG.pczm.snap.lineEnd;

/**
 * The ring the selected lines close, for the right-click menu's "Make a zone of it": one closed line, or
 * lines joined end to end, each end meeting one other. With one open line selected, the ring is followed
 * through the other lines of the map and given up where the ends fork (a road leaving a corner of the
 * wall); the wall's lines selected together must then be exactly the ring. Undefined when there is none.
 */
export function ringOf(layer: MapLayer, selection: ObjectType[]): Ring | undefined {
    const chosen = selection.filter((o): o is Line => o instanceof Line);
    if (!chosen.length) return undefined;
    if (chosen.length === 1 && closesItself(chosen[0])) {
        return { lines: chosen, corners: chosen[0].points.slice(0, -1).map(cp => [...cp.point] as Vec2) };
    }
    const exact = chosen.length > 1;
    const pool = exact ? chosen
        : layer.objects.filter((o): o is Line => o instanceof Line).filter(l => !closesItself(l) && (game.user.isGM || l.isRevealed));
    const start = chosen[0];
    const segments: { line: Line, reversed: boolean }[] = [{ line: start, reversed: false }];
    const used = new Set<Line>([start]);
    const [origin, firstTail] = ends(start);
    let tail = firstTail;
    while (!meet(tail, origin)) {
        const next = pool.filter(l => !used.has(l)).flatMap(l => {
            const [a, b] = ends(l);
            return [...(meet(a, tail) ? [{ line: l, reversed: false }] : []), ...(meet(b, tail) ? [{ line: l, reversed: true }] : [])];
        });
        if (next.length !== 1) return undefined;
        segments.push(next[0]);
        used.add(next[0].line);
        const [a, b] = ends(next[0].line);
        tail = next[0].reversed ? a : b;
    }
    if (exact && used.size !== pool.length) return undefined;
    // Each line's points in the ring's direction, less its last, which the next line's first repeats.
    const corners = segments.flatMap(({ line, reversed }) => {
        const points = line.points.map(cp => [...cp.point] as Vec2);
        if (reversed) points.reverse();
        return points.slice(0, -1);
    });
    return corners.length >= 3 ? { lines: segments.map(s => s.line), corners } : undefined;
}

/**
 * Make a zone of a ring of lines: a zone with the ring's corners, in the first pattern and the first
 * line's color, laid under the lines as one edit and selected. The lines stay as they are, so a
 * settlement's wall keeps its look while the zone takes a fill and a name from its own menu. A line's
 * corners may be linked; a zone's are plain points, and the links stay with the lines.
 */
export function zoneOfRing(layer: MapLayer, ring: Ring): Zone {
    const zone = new Zone();
    zone.construct(ring.corners.map(c => [...c] as Vec2), Object.keys(CONFIG.pczm.patterns)[0]);
    zone.color = ring.lines[0].color ?? null;
    zone.isRevealed = ring.lines.every(l => l.isRevealed);
    // Above everything already there, as a new drawing is; areas are drawn under lines whatever their order.
    zone.sort = layer.objects.reduce((m, o) => Math.max(m, o.sort ?? 0), 0) + 1;
    layer.objects.push(zone);
    layer.registerHistory();
    layer.redraw();
    layer.setSelection(zone);
    return zone;
}
