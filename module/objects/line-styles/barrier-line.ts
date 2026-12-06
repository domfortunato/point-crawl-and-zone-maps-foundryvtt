import { Vec2 } from "../../dto.js";
import { add2, mult2, normal, normalize, sub2 } from "../../helpers/utils.js";
import { Line } from "../line.js";

export class BarrierLine extends Line {
    get hiddenAlpha(): number {
        return 0.2;
    }

    makeGraphics(): any {
        const poly = new PIXI.Polygon(...this.centerline.flat());
        poly.closeStroke = false;
        const gfx = new PIXI.Graphics()
            .lineStyle(12 * this.size, this._currentColorHex)
            .drawPolygon(poly);

        // A tick across each end, square to the end segment a to b, at the point at.
        const tick = (at: Vec2, a: Vec2, b: Vec2) => {
            const n = normalize(normal(sub2(b, a)));
            gfx
                .lineStyle(4 * this.size, this._currentColorHex)
                .moveTo(...add2(at, mult2(n, 20 * this.size)))
                .lineTo(...add2(at, mult2(n, -20 * this.size)));
        };
        const path = this.centerline;
        tick(path[0], path[0], path[1]);
        tick(path.at(-1), path.at(-2), path.at(-1));
        return gfx;
    }
}