import { ConstrainedPoint } from "../classes/constrained-point.js";
import { ObjectType } from "../classes/object.js";
import { Tool } from "../classes/tool.js"
import { Point, PointType, SnapType, Vec2 } from "../dto.js";
import { templatePath } from "../constants.js";

/** The symbol and waypoint tools: an icon picked in the bar, placed with a click on the kinds of point it snaps to. */
export abstract class BaseIconTool extends Tool {
    activeSymbol: string;

    abstract get symbolCollection(): any;

    abstract get snapTypes(): SnapType[];

    abstract _createObject(point: ConstrainedPoint): ObjectType;

    activate() {
        this._setupOptionsElement();
        this.layer.setSelection();

        if (!this.activeSymbol || !(this.activeSymbol in this.symbolCollection)) {
            this.activeSymbol = Object.keys(this.symbolCollection)[0];
        }
    }

    deactivate() {
        this._removeOptionsElement();
    }

    get optionsTemplatePath(): string {
        return templatePath("draw-symbol-tool-options");
    }

    optionsContext() {
        return {
            symbols: this.symbolCollection,
            activeSymbol: this.activeSymbol
        };
    }

    optionsActions() {
        return {
            "set-symbol": (target) => {
                this.activeSymbol = target.dataset.lineStyle;
                this._updateOptionsElement();
            }
        };
    }

    onMouseMove(event: any, point: Point) {
        this._showSnap([point.x, point.y], this.snapTypes);
    }

    onClickLeft(event: any): void {
        const eventPt: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        const snapPoint = this.layer.getSnapPoint(eventPt, this.snapTypes);
        const pt = snapPoint ? snapPoint.pt : eventPt;

        this.layer.clearPreview();
        
        const object = this._createObject(ConstrainedPoint.fromSnapOrPoint(PointType.point, pt, snapPoint));
        this.layer.addObject(object);
    }
}