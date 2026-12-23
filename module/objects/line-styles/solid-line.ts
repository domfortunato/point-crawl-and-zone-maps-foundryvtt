import { Line } from "../line.js";

export class SolidLine extends Line {
    get hiddenAlpha(): number {
        return 0.2;
    }

    makeGraphics(): any {
        return this._strokeOpen(this.drawPath);
    }
}