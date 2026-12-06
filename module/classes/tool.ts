import { Point, Vec2 } from "../dto.js";
import type { MapLayer } from "../map-layer.js";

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

    activate() {}
    deactivate() {}

    stateInvalidated() {}

    onMouseMove(event, point: Point) {}
    onMouseOut(event) {}
    onDragLeftStart(event) {}
    onClickLeft(event) {}
    onClickRight(event) {}
    async onDoubleClick(event) {}
    onDragLeftMove(event) {}
    async onDragLeftDrop(event) {}
    async onDeleteKey(event) {}

    hotkeyPressed(key: ToolHotkey) {}
}
