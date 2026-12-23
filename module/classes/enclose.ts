import type { MapLayer } from "../map-layer.js";
import type { Vec2 } from "../dto.js";
import { Line } from "../objects/line.js";
import { Zone } from "../objects/zone.js";
import { eq2 } from "../helpers/utils.js";

/** A line drawn back to its start (a town wall): three corners or more, the last point a copy of the first. */
export function isClosedLine(o: unknown): o is Line {
    return o instanceof Line && o.points.length >= 4 && eq2(o.points[0].point, o.points.at(-1).point);
}

/**
 * Make a zone of a closed line (the right-click menu's "Make a zone of it"): a zone with the line's
 * corners, in the first pattern and the line's color, laid under the line as one edit and selected. The
 * line stays as it is, so a settlement's wall keeps its look while the zone takes a fill and a name
 * from its own menu. A line's corners may be linked; a zone's are plain points, and the links stay
 * with the line.
 */
export function zoneOfLine(layer: MapLayer, line: Line): Zone | undefined {
    if (!isClosedLine(line)) return undefined;
    const zone = new Zone();
    zone.construct(line.points.slice(0, -1).map(cp => [...cp.point] as Vec2), Object.keys(CONFIG.pczm.patterns)[0]);
    zone.color = line.color ?? null;
    zone.isRevealed = line.isRevealed;
    // Above everything already there, as a new drawing is; areas are drawn under lines whatever their order.
    zone.sort = layer.objects.reduce((m, o) => Math.max(m, o.sort ?? 0), 0) + 1;
    layer.objects.push(zone);
    layer.registerHistory();
    layer.redraw();
    layer.setSelection(zone);
    return zone;
}
