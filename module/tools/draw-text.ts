import type { MapLayer } from "../map-layer.js";
import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Tool, ToolHotkey } from "../classes/tool.js"
import { Point, PointType, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { add2, sub2 } from "../helpers/utils.js";
import { Text, TextStyle } from "../objects/text.js";
import { templatePath } from "../constants.js";

const { renderTemplate } = foundry.applications.handlebars;

export class DrawTextTool extends Tool {
    snapPoint: SnapPoint;

    activate() {
        this.layer.setSelection();
    }

    _updatePreview() {
        this.layer.clearPreview();

        if (this.snapPoint) {
            const gfx = this.layer.preview.addChild(new PIXI.Graphics());
            const size = 20;
            gfx
                .lineStyle(2, 0x00ffff)
                .moveTo(...sub2(this.snapPoint.pt, [size, size]))
                .lineTo(...add2(this.snapPoint.pt, [size, size]))
                .moveTo(...sub2(this.snapPoint.pt, [size, -size]))
                .lineTo(...add2(this.snapPoint.pt, [size, -size]));
        }
    }

    /** Ask for a text (a label's, a zone's name); undefined when the box is closed. */
    static async promptText(initial: string = '', { title = 'pczm.ui.enterTextTitle', button }: { title?: string, button?: string } = {}): Promise<string> {
        try {
            return await foundry.applications.api.DialogV2.prompt({
                window: { title: game.i18n.localize(title) },
                content: await renderTemplate(templatePath("text-entry"), { initial }),
                render: (event, dialog) => {
                    dialog.element.querySelector("textarea").addEventListener("keypress", e => {
                        if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            e.currentTarget.closest("form").querySelector("button").click();
                        }
                    });
                },
                ok: {
                    label: game.i18n.localize(button ?? (initial ? 'pczm.ui.updateTextButton' : 'pczm.ui.enterTextButton')),
                    callback: (event, button, dialog) => button.form.elements.content.value
                }
            });
        } catch {
            return undefined;
        }
    }

    async onClickLeft(event: any) {
        const eventPt: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        const snapPoint = this.layer.getSnapPoint(eventPt, [SnapType.lineContour, SnapType.symbol]);
        const pt = snapPoint ? snapPoint.pt : eventPt;

        const text = this.layer.pickable.find(obj => obj instanceof Text && obj.testSelection(eventPt));
        if (text) {
            this.layer.setSelection(text);
        } else {
            const scene = canvas.scene;
            const content = await DrawTextTool.promptText();
            // Another user's save while the dialog was open rebuilt the objects: link to the live one.
            const source = snapPoint && this.layer.objects.find(o => o.id === snapPoint.object.id);
            const snap = source ? { ...snapPoint, object: source } : undefined;
            if (content && scene === canvas.scene) {
                const height = Text.calculateHeight(content);
                const offset: Vec2 = [0, snap ? -(snap.object.textAscent + height / 2) : 0]
    
                const text = new Text();
                text.construct(ConstrainedPoint.fromSnapOrPoint(PointType.point, pt, snap), offset, content);
                // addObject saves and records the edit; a second record here made undo take two presses.
                this.layer.addObject(text);
                this.layer.setSelection(text);
            } else {
                this.layer.setSelection();
            }

            this.layer.clearPreview();
        }
    }

    async onDoubleClick(event: any) {
        await DrawTextTool.editTextAt(this.layer, [event.interactionData.destination.x, event.interactionData.destination.y]);
    }

    /**
     * Edit the label at a point (a double-click with the select or text tool). Another user's save
     * while the dialog is open rebuilds the map's objects, so the label is found again by its id.
     */
    static async editTextAt(layer: MapLayer, eventPt: Vec2) {
        const text = layer.pickable.find(obj => obj instanceof Text && obj.testSelection(eventPt)) as Text;
        // Only a double-click on a text edits it; anywhere else there is nothing to do.
        if (!text) return;
        const { id } = text;
        const scene = canvas.scene;
        const content = await DrawTextTool.promptText(text.text);
        const live = scene === canvas.scene && layer.objects.find(o => o.id === id) as Text;
        if (content && live) {
            live.text = content;
            layer.registerHistory();
            layer.redraw();
        }
    }

    onMouseMove(event: any, point: Point) {
        this.snapPoint = this.layer.getSnapPoint([point.x, point.y], [SnapType.lineContour, SnapType.symbol]);
        this._updatePreview();
    }

    hotkeyPressed(key: ToolHotkey): void {
        if (key === ToolHotkey.grow) this.layer.stepSizes(0.5);
        if (key === ToolHotkey.shrink) this.layer.stepSizes(-0.5);
        const text = this.layer.selection.filter(o => o instanceof Text)?.[0];
        if (text) {
            if (key === ToolHotkey.bold) {
                text.toggleStyle(TextStyle.bold);
                this.layer.registerHistory();
                this.layer.redraw();
            }
            if (key === ToolHotkey.italic) {
                text.toggleStyle(TextStyle.italic);
                this.layer.registerHistory();
                this.layer.redraw();
            }
        }
    }
}
