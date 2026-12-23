import { ConstrainedPoint, ConstrainedPointData } from "../classes/constrained-point.js";
import { ObjectData, ObjectIdMapping, ObjectType, PointMover } from "../classes/object.js";
import { PointType, Vec2 } from "../dto.js";

export interface AnchoredData extends ObjectData {
    point: ConstrainedPointData;
    size?: number | null;
    /** The UUID of a document it links to, or null. */
    link?: string | null;
}

/**
 * An object drawn at one point, linked to another object or not, with a size, a document link and a
 * sprite: a symbol (and so a waypoint) or a label. Each takes a color of its own and an opacity.
 */
export abstract class AnchoredObject extends ObjectType {
    point: ConstrainedPoint;
    size = 1;
    /** The UUID of a document it opens (DocumentLinks), or null. */
    link: string | null = null;

    sprite: any;

    /** The size and link saved; the type's own deserialize makes its point and the rest. */
    deserialize(data: AnchoredData, objectMap: ObjectIdMapping) {
        super.deserialize(data, objectMap);
        this.size = this.clampSize(data.size);
        this.link = ObjectType.nameOf(data.link);
    }

    static moveData(data: AnchoredData, move: PointMover): AnchoredData {
        return data.point?.point ? { ...data, point: { ...data.point, point: move(data.point.point) } } : data;
    }

    get constrainedPoints(): ConstrainedPoint[] {
        return [this.point];
    }

    get colorable(): boolean {
        return true;
    }

    get opacityable(): boolean {
        return true;
    }

    undraw() {
        this.sprite = undefined;
    }

    getParametricPoint(t: number, type: PointType): Vec2 {
        return this.point.point;
    }
}
