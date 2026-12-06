import { ConstrainedPoint } from "../classes/constrained-point.js";
import { ObjectType } from "../classes/object.js";
import { Tool } from "../classes/tool.js"
import { Point, PointType, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { templatePath } from "../constants.js";

export class BaseIconTool extends Tool {
    snapPoint: SnapPoint;

    activeSymbol: string;

    get symbolCollection(): any { 
        return undefined;
    }

    get snapTypes(): SnapType[] {
        return [];
    }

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

    _updatePreview() {
        this.layer.clearPreview();

        if (this.snapPoint) {
            this.drawSnapMarker(this.snapPoint.pt);
        }
    }

    _createObject(point: ConstrainedPoint): ObjectType {
        return null;
    }

    onMouseMove(event: any, point: Point) {
        this.snapPoint = this.layer.getSnapPoint([point.x, point.y], this.snapTypes);
        this._updatePreview();
    }

    onClickLeft(event: any): void {
        const eventPt: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        this.snapPoint = this.layer.getSnapPoint(eventPt, this.snapTypes);
        const pt = this.snapPoint ? this.snapPoint.pt : eventPt;

        this.layer.clearPreview();
        
        const object = this._createObject(ConstrainedPoint.fromSnapOrPoint(PointType.point, pt, this.snapPoint));
        this.layer.addObject(object);
    }
}