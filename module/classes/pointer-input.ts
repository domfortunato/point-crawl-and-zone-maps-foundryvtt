import type { MapLayer } from "../map-layer.js";
import type { SelectTool } from "../tools/select-tool.js";
import { MapAccess } from "./access.js";

/** A mouse button held on the stage: where it went down (on screen and on the map), where it is now, and whether it is a drag. */
export interface PointerPress {
    screenOrigin: { x: number, y: number };
    origin: any;
    destination: any;
    isDragging?: boolean;
    /** Pressed within a double click's time and distance of the last click, whatever it becomes. */
    second?: boolean;
    timer?: any;
}

/**
 * The pointer on the stage while the map layer is active: the stage's mouse handlers, bound once so
 * they are removed by identity, and the presses they follow. A left press becomes a click, a drag or a
 * double click (a second click within 250 ms and 3 px) for the active tool, and the export's one-off
 * drag (the layer's capture) takes the mouse first. Made once with the layer, which attaches and
 * detaches the handlers and reads and clears the presses through its interactionData accessors.
 */
export class PointerInput {
    // Stage handlers bound once, so _deactivate removes exactly what _activate added.
    stageHandlers: Record<string, (event: any) => void>;
    // The left and right buttons held now, and the last left click (a second within 250 ms and 3 px is a double click).
    declare interactionData: PointerPress | undefined;
    declare lastInteractionData: PointerPress | undefined;
    declare interactionDataRight: PointerPress | undefined;

    constructor(public layer: MapLayer) {
        // A release off the canvas (over the sidebar, a window, the options bar) reaches the stage as
        // mouseupoutside, as core's own drags take it: the drag is dropped there.
        const leftUp = this._leftMouseUp.bind(this);
        this.stageHandlers = {
            mousedown: this._leftMouseDown.bind(this),
            mouseup: leftUp,
            mouseupoutside: leftUp,
            rightdown: this._rightMouseDown.bind(this),
            rightup: this._rightMouseUp.bind(this),
            rightupoutside: this._rightMouseUpOutside.bind(this),
            pointermove: this._pointerMove.bind(this),
            pointerout: this._pointerOut.bind(this)
        };
    }

    /** Add the stage handlers; safe to repeat, since each is removed by identity first. */
    attach() {
        for (const [type, handler] of Object.entries(this.stageHandlers)) {
            canvas.stage.removeEventListener(type, handler);
            canvas.stage.addEventListener(type, handler);
        }
    }

    detach() {
        for (const [type, handler] of Object.entries(this.stageHandlers)) {
            canvas.stage.removeEventListener(type, handler);
        }
    }

    _leftMouseDown(event) {
        // PIXI sends mousedown for every button but the right: the middle and side buttons do nothing here.
        if (event.button !== 0) return;
        (this.layer.tools.selectObject as SelectTool)?.closeMenu();
        // A record still due (a nudge) is made before this press makes another edit.
        this.layer.recordNow();
        const pt = event.data.getLocalPosition(canvas.app.stage);
        if (this.layer.capture) {
            this.layer.capture.down(pt);
            return;
        }
        // A player, while the game is paused, can select and look, and draw nothing.
        if (game.activeTool !== "selectObject" && MapAccess.refusePaused()) return;
        // What a right-click selected for its menu, in a tool that selects nothing itself.
        if (!this.layer.tools[game.activeTool]?.keepsSelection && this.layer.selection.length) this.layer.setSelection();
        const last = this.lastInteractionData?.screenOrigin;
        this.interactionData = {
            screenOrigin: { x: event.global.x, y: event.global.y },
            origin: pt,
            destination: pt,
            second: !!last && Math.hypot(event.global.x - last.x, event.global.y - last.y) <= 3
        };
    }
    
    _leftMouseUp(event) {
        if (event.button !== 0) return;
        if (this.layer.capture) {
            this.layer.capture.up(event.data.getLocalPosition(canvas.app.stage));
            return;
        }
        try {
            if (this.interactionData) {
                const pt = event.data.getLocalPosition(canvas.app.stage);
                this.interactionData.destination = pt;
                event.interactionData = this.interactionData;

                let isDoubleClick = false;
                if (this.lastInteractionData) {
                    const dx = this.interactionData.screenOrigin.x - this.lastInteractionData.screenOrigin.x;
                    const dy = this.interactionData.screenOrigin.y - this.lastInteractionData.screenOrigin.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);

                    // A press that became a drag is a drag, however soon after a click it began:
                    // taken as a double click, it was never dropped, and what it moved never saved.
                    // But not while a shape is drawn corner by corner, where a drag only places a
                    // corner: there a double click that slipped still finishes the shape.
                    const drafting = this.layer.tools[game.activeTool]?.drafting;
                    if (dist <= 3 && (!this.interactionData.isDragging || drafting)) {
                        isDoubleClick = true;
                    }

                    this.lastInteractionData = undefined;
                }

                if (!isDoubleClick) {
                    if (!this.interactionData.isDragging) {
                        this.layer.tools[game.activeTool]?.onClickLeft(event);
                    } else {
                        // Saves that came in during the drag are taken in once it is dropped.
                        Promise.resolve(this.layer.tools[game.activeTool]?.onDragLeftDrop(event)).finally(() => this.layer._flushMerges());
                    }

                    // Only a click can be the first of a double click: a drag leaves none.
                    // Its timer lets go of this click only: an earlier click's timer let go of a
                    // later click's, which cut its double click short.
                    if (!this.interactionData.isDragging) {
                        const press = this.interactionData;
                        press.timer = setTimeout(() => {
                            if (this.lastInteractionData === press) this.lastInteractionData = undefined;
                        }, 250);
                        this.lastInteractionData = press;
                    }
                } else {
                    // A double click whose second press slipped into a drag (while drafting) ends that
                    // drag too: as on a drop, the saves that came in during it are taken in, and the
                    // edits waiting for it go on.
                    const dragged = this.interactionData.isDragging;
                    const done = this.layer.tools[game.activeTool]?.onDoubleClick(event);
                    if (dragged) Promise.resolve(done).finally(() => this.layer._flushMerges());
                }
            }
        } finally {
            // Even when the tool's handler throws: a press left held made the next move a drag.
            this.interactionData = undefined;
        }
    }

    _rightMouseDown(event) {
        (this.layer.tools.selectObject as SelectTool)?.closeMenu();
        this.layer.recordNow();
        const pt = event.data.getLocalPosition(canvas.app.stage);
        this.interactionDataRight = {
            screenOrigin: { x: event.global.x, y: event.global.y },
            origin: pt,
            destination: pt
        };
    }

    _rightMouseUp(event) {
        if (this.interactionDataRight && !this.interactionDataRight.isDragging) {
            event.interactionData = this.interactionDataRight;
            this.layer.tools[game.activeTool]?.onClickRight(event);
        }
        this.interactionDataRight = undefined;
    }

    /** A right press let go off the canvas: no menu. */
    _rightMouseUpOutside() {
        this.interactionDataRight = undefined;
    }

    _pointerMove(event) {
        if (this.layer.capture) {
            this.layer.capture.move(event.data.getLocalPosition(canvas.app.stage));
            return;
        }
        (this.layer.tools.selectObject as SelectTool)?.closeMenuIfAway(event.global);
        if (this.interactionData) {
            const pt = event.data.getLocalPosition(canvas.app.stage);
            this.interactionData.destination = pt;
            event.interactionData = this.interactionData;

            if (!this.interactionData.isDragging) {
                const dx = this.interactionData.screenOrigin.x - event.global.x;
                const dy = this.interactionData.screenOrigin.y - event.global.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist > 3) {
                    this.interactionData.isDragging = true;
                    this.layer.tools[game.activeTool]?.onDragLeftStart(event);
                }
            } else {
                this.layer.tools[game.activeTool]?.onDragLeftMove(event);
            }
        }

        if (this.interactionDataRight) {
            if (!this.interactionDataRight.isDragging) {
                const dx = this.interactionDataRight.screenOrigin.x - event.global.x;
                const dy = this.interactionDataRight.screenOrigin.y - event.global.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist > 3) {
                    this.interactionDataRight.isDragging = true;
                }
            }
        }

        if (!this.interactionData?.isDragging && event.srcElement === canvas.app.view) {
            const pt = event.data.getLocalPosition(canvas.app.stage);
            pt.x = Math.round(pt.x);
            pt.y = Math.round(pt.y);
            this.layer.tools[game.activeTool]?.onMouseMove(event, pt);
        }
    }

    /**
     * The pointer left the canvas (over the interface, or out of the window): a tool's hover goes. A drag
     * goes on, as core's do: the moves still reach the stage, and so does the release (mouseupoutside).
     * Cancelled here, a drag that passed over the options bar or a window lost everything it had moved.
     */
    _pointerOut(event) {
        event.interactionData = this.interactionData;
        this.layer.tools[game.activeTool]?.onMouseOut(event);
    }
}
