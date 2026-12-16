import type { MapLayer } from "../map-layer.js";
import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Tool, ToolHotkey } from "../classes/tool.js"
import { Point, PointType, SnapPoint, SnapType, Vec2 } from "../dto.js";
import { Text, TextStyle } from "../objects/text.js";
import { ObjectType } from "../classes/object.js";
import { templatePath } from "../constants.js";
import { fontChoices } from "../classes/fonts.js";
import { MapAccess } from "../classes/access.js";

const { renderTemplate } = foundry.applications.handlebars;

const isBold = (style?: TextStyle) => style === TextStyle.bold || style === TextStyle.bolditalic;
const isItalic = (style?: TextStyle) => style === TextStyle.italic || style === TextStyle.bolditalic;
const styleOf = (bold: boolean, italic: boolean) =>
    bold ? (italic ? TextStyle.bolditalic : TextStyle.bold) : (italic ? TextStyle.italic : TextStyle.normal);

/** How a text is drawn, as picked in the box it is written in. */
export interface TextLook {
    /** A label font's name, or null for the map's. */
    font: string | null;
    size: number;
    /** A label's bold and italic; a zone's name has neither. */
    style?: TextStyle;
}

export class DrawTextTool extends Tool {
    snapPoint: SnapPoint;

    /** What the next new label starts with: the last one's look, until the page is reloaded. */
    look: TextLook = { font: null, size: 1, style: TextStyle.normal };

    get keepsSelection(): boolean {
        return true;
    }

    activate() {
        this.layer.setSelection();
    }

    _updatePreview() {
        this.layer.clearPreview();

        if (this.snapPoint) {
            this.drawSnapMarker(this.snapPoint.pt);
        }
    }

    /** Ask for a text (a label's, a zone's name) and its look; undefined when the box is closed. `hint`: the line under the fields. */
    static async promptText(initial: string, look: TextLook, { title = 'pczm.ui.enterTextTitle', button, hint = 'pczm.ui.textHint' }: { title?: string, button?: string, hint?: string } = {}): Promise<{ text: string, look: TextLook } | undefined> {
        const styled = look.style !== undefined;
        const [min, max] = Text.SizeRange;
        // An element, which core shows as it is: a string's range-picker could be cleaned away.
        const content = document.createElement("div");
        content.innerHTML = await renderTemplate(templatePath("text-entry"), {
            initial, styled, min, max,
            hint,
            fonts: fontChoices(look.font),
            size: look.size,
            bold: isBold(look.style),
            italic: isItalic(look.style)
        });
        try {
            return await foundry.applications.api.DialogV2.prompt({
                window: { title: game.i18n.localize(title) },
                content,
                render: (event, dialog) => {
                    const textarea = dialog.element.querySelector("textarea");
                    const form = textarea.closest("form");
                    textarea.addEventListener("keypress", e => {
                        if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            form.querySelector('button[data-action="ok"]').click();
                        }
                    });
                    // The text is shown in the font and style picked (not its size).
                    const show = () => {
                        // An emptied number: the size the box opened with, not the slider's middle.
                        const { size } = form.elements;
                        if (!Number.isFinite(size.value)) size.value = look.size;
                        const options = Text.baseOptions(form.elements.font.value || null);
                        textarea.style.fontFamily = options.fontFamily.map((f: string) => f === "serif" ? f : `"${f}"`).join(", ");
                        textarea.style.fontWeight = form.elements.bold?.checked ? "bold" : "normal";
                        textarea.style.fontStyle = form.elements.italic?.checked ? "italic" : "normal";
                    };
                    form.addEventListener("change", show);
                    show();
                },
                ok: {
                    label: game.i18n.localize(button ?? (initial ? 'pczm.ui.updateTextButton' : 'pczm.ui.enterTextButton')),
                    callback: (event, button, dialog) => {
                        const { content, font, size, bold, italic } = button.form.elements;
                        return {
                            text: content.value,
                            look: {
                                font: font.value || null,
                                size: ObjectType.sizeWithin(Text.SizeRange, size.value),
                                ...(styled ? { style: styleOf(bold.checked, italic.checked) } : {})
                            }
                        };
                    }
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
            const { text: content, look } = await DrawTextTool.promptText('', this.look) ?? {};
            // Another user's save while the dialog was open rebuilt the objects: link to the live one.
            const source = snapPoint && this.layer.objects.find(o => o.id === snapPoint.object.id);
            const snap = source ? { ...snapPoint, object: source } : undefined;
            if (content && scene === canvas.scene) {
                this.look = look;
                const height = Text.calculateHeight(content, look.font) * look.size;
                const offset: Vec2 = [0, snap ? -(snap.object.textAscent + height / 2) : 0]
    
                const text = new Text();
                text.construct(ConstrainedPoint.fromSnapOrPoint(PointType.point, pt, snap), offset, content, look.style);
                text.font = look.font;
                text.size = look.size;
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
     * Edit the label at a point, its text and its look (a double-click with the select or text tool), as
     * one edit. Another user's save while the dialog is open rebuilds the map's objects, so the label is
     * found again by its id. Only what was changed in the box is set: the rest may have changed meanwhile.
     */
    static async editTextAt(layer: MapLayer, eventPt: Vec2) {
        const text = layer.pickable.find(obj => obj instanceof Text && obj.testSelection(eventPt)) as Text;
        // Only a double-click on a text edits it; anywhere else there is nothing to do.
        if (!text || MapAccess.refusePaused()) return;
        const { id } = text;
        const scene = canvas.scene;
        const was = { text: text.text, look: { font: text.font, size: text.size, style: text.style } };
        const now = await DrawTextTool.promptText(was.text, was.look);
        const live = scene === canvas.scene && layer.objects.find(o => o.id === id) as Text;
        if (!now?.text || !live) return;
        const { font, size } = now.look;
        // A style this build does not know shows as neither, and is kept unless one is ticked.
        const style = now.look.style === styleOf(isBold(was.look.style), isItalic(was.look.style)) ? was.look.style : now.look.style;
        if (now.text === was.text && font === was.look.font && size === was.look.size && style === was.look.style) return;
        // The size first: a linked label is moved out as it grows by the height it is drawn at.
        if (size !== was.look.size) layer.resizeObjects([live], () => size);
        if (now.text !== was.text) live.text = now.text;
        if (font !== was.look.font) live.font = font;
        if (style !== was.look.style) live.style = style;
        layer.registerHistory();
        layer.redraw();
    }

    onMouseMove(event: any, point: Point) {
        this.snapPoint = this.layer.getSnapPoint([point.x, point.y], [SnapType.lineContour, SnapType.symbol]);
        this._updatePreview();
    }

    actsOn(key: ToolHotkey): boolean {
        return [ToolHotkey.bold, ToolHotkey.italic, ToolHotkey.grow, ToolHotkey.shrink].includes(key);
    }

    hotkeyPressed(key: ToolHotkey): void {
        if (key === ToolHotkey.grow) this.layer.stepSizes(0.5);
        if (key === ToolHotkey.shrink) this.layer.stepSizes(-0.5);
        const texts = this.layer.selection.filter(o => o instanceof Text) as Text[];
        if (texts.length && (key === ToolHotkey.bold || key === ToolHotkey.italic)) {
            // Every selected label, as one edit: off on all of them when all have it, else on for
            // those without it. A label of a style this build does not know is left as it is, and
            // has no say.
            const style = key === ToolHotkey.bold ? TextStyle.bold : TextStyle.italic;
            const has = (t: Text) => t.style === style || t.style === TextStyle.bolditalic;
            const known = texts.filter(t => (Object.values(TextStyle) as string[]).includes(t.style));
            const on = !known.every(has);
            known.filter(t => has(t) !== on).forEach(t => t.toggleStyle(style));
            this.layer.registerHistory();
            this.layer.redraw();
        }
    }
}
