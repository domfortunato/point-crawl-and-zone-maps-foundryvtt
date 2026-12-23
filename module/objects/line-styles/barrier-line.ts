import { Vec2 } from "../../dto.js";
import { add2, eq2, mult2, normal, normalize, sub2 } from "../../helpers/utils.js";
import { Line } from "../line.js";

export class BarrierLine extends Line {
    get hiddenAlpha(): number {
        return 0.2;
    }

    get strokeWidth(): number {
        return 12 * this.size;
    }

    makeGraphics(): any {
        const poly = new PIXI.Polygon(...this.drawPath.flat());
        poly.closeStroke = false;
        const gfx = new PIXI.Graphics()
            .lineStyle(this.strokeWidth, this._currentColorHex)
            .drawPolygon(poly);

        // A tick across each end, square to the end segment a to b, at the point at.
        const tick = (at: Vec2, a: Vec2, b: Vec2) => {
            const n = normalize(normal(sub2(b, a)));
            gfx
                .lineStyle(4 * this.size, this._currentColorHex)
                .moveTo(...add2(at, mult2(n, 20 * this.size)))
                .lineTo(...add2(at, mult2(n, -20 * this.size)));
        };
        // None at an end with an arrowhead, and none on a closed line (a wall drawn back to its start).
        const path = this.drawPath;
        const closed = eq2(this.points[0].point, this.points.at(-1).point);
        const ends = this.arrowEnds;
        if (!closed && !ends.includes(0)) tick(path[0], path[0], path[1]);
        if (!closed && !ends.includes(1)) tick(path.at(-1), path.at(-2), path.at(-1));
        return gfx;
    }
}