import { ConstrainedPoint, ConstrainedPointData } from "../classes/constrained-point.js";
import { ObjectData, ObjectDrawLayers, ObjectIdMapping, ObjectType, PointMover } from "../classes/object.js";
import { AdjustmentPoint, PointType, Vec2 } from "../dto.js";
import { add2, containsAabb, intersectAabb, length2, sub2, vec2fromXY } from "../helpers/utils.js";
import { maxTextureSize } from "../helpers/texture-size.js";
import { HALO_WIDTH } from "../constants.js";

const { PreciseText } = foundry.canvas.containers;

export enum TextStyle {
    normal = 'normal',
    bold = 'bold',
    italic = 'italic',
    bolditalic = 'bolditalic'
}

export interface TextData extends ObjectData {
    point: ConstrainedPointData;
    offset: Vec2;
    text: string;
    style: TextStyle;
    /** 0.5 to 12, multiplying the font size; null at 1. */
    size?: number | null;
    /** The UUID of a document it links to, or null. */
    link?: string | null;
    /** Degrees, -180 to 180, turned on top of the direction of a line it is on; null at 0. */
    rotation?: number | null;
    /** A label font of its own (a CONFIG.pczm.labelFonts name), or null for the map's. */
    font?: string | null;
}

export class Text extends ObjectType {
    static type = "text"
    static group = "labels"

    /** How small and how big a label, or a zone's name, can be drawn: times the usual 36 pixels. */
    static SizeRange: [number, number] = [0.5, 12];
    /** The longest side and the most pixels a text's picture has, however much more the graphics card allows. */
    static MaxPictureSide = 8192;
    static MaxPicturePixels = 4096 * 4096;

    point: ConstrainedPoint;
    offset: Vec2;
    text: string;
    style: TextStyle;
    size = 1;
    /** The UUID of a document this label opens (DocumentLinks), or null. */
    link: string | null = null;
    /** Degrees the label is turned in place (the right-click menu's slider), on top of a line's direction. */
    rotation = 0;

    sprite: any;

    construct(point: ConstrainedPoint, offset: Vec2, text: string, style: TextStyle = TextStyle.normal) {
        this.point = point;
        this.offset = offset;
        this.text = text;
        this.style = style;
    }

    deserialize(data: TextData, objectMap: ObjectIdMapping) {
        super.deserialize(data, objectMap);
        this.construct(
            new ConstrainedPoint(this.pointType, data.point.point, objectMap[data.point.sourceId], data.point.sourceT),
            data.offset,
            data.text,
            data.style
        );
        this.size = this.clampSize(data.size);
        this.link = typeof data.link === "string" && data.link ? data.link : null;
        this.rotation = Text.clampRotation(data.rotation);
    }

    /** An angle in degrees, from -180 to 180 in tenths; anything unreadable (an older save's null) is 0. */
    static clampRotation(value: any): number {
        const n = Number(value);
        if (value == null || !Number.isFinite(n)) return 0;
        const turned = ((n + 180) % 360 + 360) % 360 - 180;
        return Math.round(turned * 10) / 10 || 0;
    }

    get _rotationRadians(): number {
        return this.rotation * Math.PI / 180;
    }

    static moveData(data: TextData, move: PointMover): TextData {
        return data.point?.point ? { ...data, point: { ...data.point, point: move(data.point.point) } } : data;
    }

    get constrainedPoints(): ConstrainedPoint[] {
        return [this.point];
    }

    get serialized(): TextData {
        return { ...super.serialized, ...{
            point: this.point.serialized,
            offset: this.offset,
            text: this.text,
            style: this.style,
            size: this.size === 1 ? null : this.size,
            link: this.link,
            rotation: this.rotation === 0 ? null : this.rotation,
            // Last, in the order they came: an object saved before opacity (or the font) is stored with it
            // added at its end, and a save's check compares the stored object with this one.
            opacity: this.opacity,
            font: this.font
        }};
    }

    get sizeRange(): [number, number] {
        return Text.SizeRange;
    }

    get fontable(): boolean {
        return true;
    }

    get colorable(): boolean {
        return true;
    }

    get opacityable(): boolean {
        return true;
    }

    /** From the label's own frame to the anchor's: turned in place, put at its offset, along the line. */
    get _transform(): any {
        return new PIXI.Matrix()
            .rotate(this._rotationRadians)
            .translate(...this.offset)
            .rotate(this._adjustedOrientation);
    }

    get _transformedProperties(): [Vec2, number] {
        const adjustedOrientation = this._adjustedOrientation;
        const offset = new PIXI.Matrix()
            .translate(...this.offset)
            .rotate(adjustedOrientation)
            .apply({ x: 0, y: 0 });
        return [[offset.x, offset.y], adjustedOrientation];
    }

    get _adjustedOrientation(): number {
        const orientation = this.point.sourceObject?.getParametricOrientation(this.point.sourceT) ?? 0
        return Math.abs(orientation) > Math.PI / 2 ? orientation + Math.PI : orientation;
    }

    /** A text's plain look at size 1, in a font of its own or (null, or one this build does not know) the map's. */
    static baseOptions(font: string | null = null): any {
        const own = font && CONFIG.pczm.labelFonts.includes(font) ? font : null;
        return {
            // The label fonts are shipped with the module and registered at init, with a generic serif
            // fallback. 'Noticia Text' was named before but never loaded, so labels fell back to
            // whatever each browser had.
            fontFamily: [own ?? canvas.pczm?.labelFont ?? 'Alegreya', 'serif'],
            fontSize: 36,
            align: 'center'
        };
    }

    /**
     * The halo, for labels and zone names while the scene has it on: a stroke round the glyphs,
     * under their fill, twice as thick as it reaches out. {} when it is off.
     */
    static haloStyle(): any {
        const layer: any = canvas.pczm;
        return layer?.halo ? Text.edgeStyle(layer._haloColorHex) : {};
    }

    /** A stroke round the glyphs, under their fill, reaching as far out as the halo. */
    static edgeStyle(color: number): any {
        return { stroke: color, strokeThickness: 2 * HALO_WIDTH, lineJoin: 'round' };
    }

    /**
     * The layer's sprite for a label (or a zone's name or tags) under this id, kept across redraws
     * and made again only when its text or any of its options changed: every look input is in the key.
     */
    static cachedText(id: string, content: string, options: any): any {
        return canvas.pczm.renderer.cachedDisplay(id, JSON.stringify([content, options]), () => {
            const t = new PreciseText(content, options);
            t.anchor.set(0.5);
            t.resolution = Text.resolutionFor(t, t.resolution);
            return t;
        });
    }

    /**
     * The resolution to rasterise a text at: the wanted one, or as much of it as keeps its picture within
     * the graphics card's limit and this class's own. A long label at a big size was past what a card can
     * hold. Measured from the text and its style: the sprite's own size would rasterise it first.
     */
    static resolutionFor(text: any, wanted: number): number {
        const { width, height } = PIXI.TextMetrics.measureText(text.text || " ", text.style, text.style.wordWrap);
        // The picture's sides are rounded up to whole pixels, twice: kept clear of the limit.
        const side = Math.min(maxTextureSize(), Text.MaxPictureSide) - 4;
        const w = Math.max(width, 1) + 2, h = Math.max(height, 1) + 2;
        return Math.min(wanted, side / Math.max(w, h), Math.sqrt(Text.MaxPicturePixels / (w * h)));
    }

    get _pixiOptions(): any {
        const base = Text.baseOptions(this.font);
        return {
            ...base,
            ...Text.haloStyle(),
            fontSize: base.fontSize * this.size,
            fontStyle: this.style === TextStyle.italic || this.style === TextStyle.bolditalic ? 'italic' : 'normal',
            fontWeight: this.style === TextStyle.bold || this.style === TextStyle.bolditalic ? 'bold': 'normal',
            fill: this._currentColorHex,
        };
    }

    toggleStyle(style: TextStyle) {
        switch (style) {
            case TextStyle.bold:
                switch (this.style) {
                    case TextStyle.normal:
                        this.style = TextStyle.bold;
                        break;
                    case TextStyle.bold:
                        this.style = TextStyle.normal;
                        break;
                    case TextStyle.italic:
                        this.style = TextStyle.bolditalic;
                        break;
                    case TextStyle.bolditalic:
                        this.style = TextStyle.italic;
                        break;
                }
                break;
            case TextStyle.italic:
                switch (this.style) {
                    case TextStyle.normal:
                        this.style = TextStyle.italic;
                        break;
                    case TextStyle.bold:
                        this.style = TextStyle.bolditalic;
                        break;
                    case TextStyle.italic:
                        this.style = TextStyle.normal;
                        break;
                    case TextStyle.bolditalic:
                        this.style = TextStyle.bold;
                        break;
                }
                break;
        }
    }

    undraw() {
        this.sprite = undefined;
    }

    textSprites(): any[] {
        return [this.sprite];
    }

    draw(layers: ObjectDrawLayers) {
        // The sprite belongs to the layer's display cache, which destroys it once no redraw asks for it.
        this.sprite = undefined;
        // Hidden labels are not drawn for players, like every other object type.
        if (!this.isVisible) {
            return;
        }

        const pt = this.point.point;
        // The sprite is the layer's, kept across redraws while the label looks the same: rasterising
        // every label on every mouse move of a drag was most of a big map's redraw.
        const text = Text.cachedText(this.id, this.text, this._pixiOptions);
        text.alpha = this._alpha(0.4);

        const [offset, orientation] = this._transformedProperties;
        text.x = pt[0] + offset[0];
        text.y = pt[1] + offset[1];
        text.rotation = orientation + this._rotationRadians;

        this.sprite = text;

        layers.labels?.addChild(text);
    }

    testSelection(pt1: Vec2, pt2?: Vec2): boolean {
        const w = this.sprite?.width ?? 0;
        const h = this.sprite?.height ?? 0;
        const rPt1 = sub2(pt1, this.point.point);
        const rPt2 = pt2 && sub2(pt2, this.point.point);
        const mtx = this._transform;
        const tPt1 = vec2fromXY(mtx.applyInverse({ x: rPt1[0], y: rPt1[1] }));
        const tPt2 = rPt2 && vec2fromXY(mtx.applyInverse({ x: rPt2[0], y: rPt2[1] }));
        const spriteAabb: Vec2[] = [
            [-w / 2, -h / 2],
            [w / 2, h / 2]
        ];

        return tPt2 ? intersectAabb([tPt1, tPt2], spriteAabb) : containsAabb(tPt1, spriteAabb);
    }

    getAdjustmentPoints(): AdjustmentPoint[] {
        const anchor = this.point.point;
        const [offset] = this._transformedProperties;

        const result = [new AdjustmentPoint(this.pointType, this, 0, anchor, !!this.point.sourceObject)];
        if (length2(offset) > 0) {
            result.push(new AdjustmentPoint(this.pointType, this, 1, add2(anchor, offset), !!this.point.sourceObject));
        }
        return result;
    }

    /** Where it is drawn: moved, a linked label keeps its link and its offset changes. */
    getSelectPoints(): AdjustmentPoint[] {
        const anchor = this.point.point, linked = !!this.point.sourceObject;
        return [new AdjustmentPoint(this.pointType, this, 2, linked ? add2(anchor, this._transformedProperties[0]) : anchor, linked)];
    }

    setAdjustmentPoint(index: number, point: ConstrainedPoint, isFinal: boolean): boolean {
        if (index === 0) {
            if (isFinal) {
                if (!point.sourceObject) {
                    this.offset = [0, 0];
                } else if (length2(this.offset) === 0) {
                    // The text tool's gap (its height without the halo), scaled by the size as a
                    // linked label's gap is when it is resized. The drawn sprite's height counted the
                    // halo's stroke, so a dragged label sat further off than a written one.
                    this.offset = [0, -(point.sourceObject.textAscent + Text.calculateHeight(this.text, this.font) * this.size / 2)];
                }
            }
            this.point.setFrom(point, this, isFinal);
        } else if (index === 1) {
            const mtx = new PIXI.Matrix().rotate(this._adjustedOrientation);
            const visualOffset = sub2(point.point, this.point.point);
            const offset = mtx.applyInverse({ x: visualOffset[0], y: visualOffset[1] });
            this.offset = [offset.x, offset.y];
        } else {
            if (canvas.pczm.adjustLinked && this.point.sourceObject) {
                const mtx = new PIXI.Matrix().rotate(this._adjustedOrientation);
                const visualOffset = sub2(point.point, this.point.point);
                const offset = mtx.applyInverse({ x: visualOffset[0], y: visualOffset[1] });
                this.offset = [offset.x, offset.y];
            } else {
                this.offset = [0, 0];
                this.point.setFrom(point, this, isFinal);
            }
        }

        return true;
    }

    getParametricPoint(t: number, type: PointType): Vec2 {
        return this.point.point;
    }

    hasConstraintTo(object: ObjectType): boolean {
        return this.point.sourceObject === object || this.point.sourceObject?.hasConstraintTo(object);
    }

    /** Move a label along its offset, away from what it is linked to (or towards it, by a negative distance). */
    static pushOut(label: Text, distance: number) {
        const length = length2(label.offset);
        if (!length || !distance) return;
        const k = Math.max(length + distance, 0) / length;
        label.offset = [label.offset[0] * k, label.offset[1] * k];
    }

    /** A text's height at size 1 without a halo, in a font of its own or (null) the map's. */
    static calculateHeight(content: string, font: string | null = null): number {
        const text = new PreciseText(content, Text.baseOptions(font));
        const height = text.getLocalBounds().height;
        // A text owns a canvas and a texture: free them once measured.
        text.destroy(true);
        return height;
    }
}