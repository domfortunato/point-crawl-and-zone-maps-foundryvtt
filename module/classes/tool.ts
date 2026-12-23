import type { Point, SnapType, Vec2 } from "../dto.js";
import type { MapLayer } from "../map-layer.js";
import { add2, length2, sub2 } from "../helpers/utils.js";
import { PointRadius } from "../tools/linked-move.js";

const { getTemplate } = foundry.applications.handlebars;

/** Where the press of a pointer event began, in map pixels. */
export function pressPoint(event: any): Vec2 {
    return [event.interactionData.origin.x, event.interactionData.origin.y];
}

/** Where the pointer of a press is now (where it was let go, on a drop), in map pixels. */
export function dragPoint(event: any): Vec2 {
    return [event.interactionData.destination.x, event.interactionData.destination.y];
}

export enum ToolHotkey {
    reveal,
    hide,
    reverse,
    bold,
    italic,
    grow,
    shrink
}

export class Tool {
    /**
     * Set by the layer when it activates this tool, cleared when it deactivates it. Work a tool
     * awaits in activate() checks it is still the same activation before it puts anything on screen.
     */
    activation: object | null = null;

    /** The tool's options bar at the top of the screen, while it is active (tools with a bar). */
    declare optionsElement: any;
    /** The bar's compiled template, once loaded. */
    declare optionsTemplate: any;

    constructor(public layer: MapLayer) {}

    /** A new, empty options bar for this tool, at the top of the screen (#ui-top). */
    static makeOptionsBar(): any {
        const bar = document.createElement("div");
        bar.className = "pczm-tool-ui";
        document.getElementById("ui-top")?.append(bar);
        return bar;
    }

    /**
     * Put a tool's rendered options in its bar, and answer a click on an element with a data-action
     * named in `actions` with that action's handler, given the element. Plain DOM: Foundry is
     * deprecating jQuery (13.341), and a later version may no longer ship it.
     */
    static fillOptionsBar(bar: any, html: string, actions: Record<string, (target: any) => void>) {
        if (!bar) return;
        bar.innerHTML = html;
        for (const [action, handler] of Object.entries(actions)) {
            bar.querySelectorAll(`[data-action="${action}"]`).forEach((el: any) => {
                el.addEventListener("click", () => handler(el));
            });
        }
    }

    /** The options bar's template, for a tool that has a bar (it sets one up in activate()). */
    get optionsTemplatePath(): string | undefined {
        return undefined;
    }

    /** What the options bar's template is rendered with. */
    optionsContext(): object {
        return {};
    }

    /** The options bar's data-action handlers, each given the element clicked. */
    optionsActions(): Record<string, (target: any) => void> {
        return {};
    }

    async _setupOptionsElement() {
        const activation = this.activation;
        this.optionsTemplate = await getTemplate(this.optionsTemplatePath);
        // Deactivated (or activated again) while the template loaded: the bar is not this activation's.
        if (!activation || this.activation !== activation) return;
        this.optionsElement = Tool.makeOptionsBar();

        this._updateOptionsElement();
    }

    _updateOptionsElement() {
        // Not before its template has loaded (a first activation): the bar is filled when it arrives.
        if (!this.optionsTemplate) return;
        const html = this.optionsTemplate(this.optionsContext());
        Tool.fillOptionsBar(this.optionsElement, html, this.optionsActions());
    }

    _removeOptionsElement() {
        this.optionsElement?.remove();
    }

    /** A handle's ring on the preview: thick, in the selection colour, when picked; else thin and white. */
    drawHandle(pt: Vec2, picked: boolean) {
        this.layer.preview.addChild(new PIXI.Graphics()
            .lineStyle(picked ? 4 : 2, picked ? canvas.pczm._selectionColorHex : 0xffffff)
            .drawCircle(pt[0], pt[1], PointRadius));
    }

    /** A dot on each corner placed so far, the first lit and larger when a click there closes the shape. */
    drawCornerDots(gfx: any, corners: Vec2[], closing: boolean) {
        const color = canvas.pczm._selectionColorHex;
        corners.forEach((pt, i) => {
            const lit = i === 0 && closing;
            gfx.lineStyle(2, lit ? color : 0xffffff).drawCircle(...pt, lit ? PointRadius * 1.5 : PointRadius * 0.6);
        });
    }

    /** The preview cleared, and the point under the pointer that a click would snap to, of the kinds given, marked. */
    _showSnap(pt: Vec2, types: SnapType[]) {
        const snap = this.layer.getSnapPoint(pt, types);
        this.layer.clearPreview();
        if (snap) this.drawSnapMarker(snap.pt);
    }

    /** The cyan cross on a snap point, added to the layer's preview over what is drawn there. */
    drawSnapMarker(pt: Vec2) {
        const gfx = this.layer.preview.addChild(new PIXI.Graphics());
        const size = 20;
        gfx
            .lineStyle(2, 0x00ffff)
            .moveTo(...sub2(pt, [size, size]))
            .lineTo(...add2(pt, [size, size]))
            .moveTo(...sub2(pt, [size, -size]))
            .lineTo(...add2(pt, [size, -size]));
    }

    /** A dragged box's outline, from pt1 by d, added to the preview once the drag is more than a wobble. */
    drawBoxOutline(pt1: Vec2, d: Vec2, width = 2, color = 0x00ffff) {
        if (length2(d) > 3) {
            const gfx = this.layer.preview.addChild(new PIXI.Graphics());
            gfx
                .lineStyle(width, color)
                .drawRect(...pt1, ...d)
        }
    }

    activate() {}
    deactivate() {}

    stateInvalidated() {}

    onMouseMove(event, point: Point) {}
    onDragLeftStart(event) {}
    onClickLeft(event) {}

    /**
     * The right-click menu, in every tool: the select tool's, for the object under the pointer. Not while
     * a shape is drawn corner by corner, nor with the left button down or the export's area being picked.
     */
    onClickRight(event: any) {
        if (this.drafting || this.layer.interactionData || this.layer.capture) return;
        this.layer.selectTool.openMenu(event);
    }

    /** Whether a shape is being drawn corner by corner (the line and zone tools). */
    get drafting(): boolean {
        return false;
    }

    /** Drop the shape being drawn corner by corner (Escape). */
    cancel() {}

    /** Put the shape being drawn corner by corner on the map (Enter). */
    finish() {}

    /**
     * Whether the tool works with a selection of its own (the select, text and zone tools). In the others
     * only a right-click selects, for its menu, and the next left press lets go of it.
     */
    get keepsSelection(): boolean {
        return false;
    }

    async onDoubleClick(event) {}
    onDragLeftMove(event) {}
    async onDragLeftDrop(event) {}
    /** A drag ended without a drop (MapLayer.cancelDrag): the tool lets go of its drag state. */
    onDragLeftCancel() {}
    /** Delete deletes what is selected, in every tool: a right-click selects in all of them. */
    async onDeleteKey(event) {
        if (!this.layer.selection.length) return;
        this.layer.deleteObjects(...this.layer.selection);
        this.stateInvalidated();
    }

    /** Whether hotkeyPressed edits on this key: only then is a drag under way cancelled first. */
    actsOn(key: ToolHotkey): boolean {
        return false;
    }

    hotkeyPressed(key: ToolHotkey) {}
}
