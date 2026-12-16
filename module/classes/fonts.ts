import type { MapLayer } from "../map-layer.js";
import { FontOption } from "../apps/context-menu.js";
import { ObjectType } from "./object.js";

/** One choice of a dropdown of fonts; "" is the map's. */
export interface FontChoice {
    value: string,
    label: string,
    selected: boolean
}

/**
 * The choices of a dropdown of fonts: the map's label font first, then every label font by name, and the
 * font in use when it is one this build does not know. `current`: null the map's, undefined none of them.
 */
export function fontChoices(current: string | null | undefined): FontChoice[] {
    const fonts: string[] = [...(CONFIG.pczm.labelFonts ?? [])];
    if (current && !fonts.includes(current)) fonts.push(current);
    return [
        { value: "", label: game.i18n.localize("pczm.ui.mapFont"), selected: current === null },
        ...fonts.map(f => ({ value: f, label: f, selected: f === current }))
    ];
}

/**
 * Per-object fonts (the right-click menu's dropdown), for what draws text: labels, and zones with their
 * names and tags. An object with no font of its own (null) is drawn in the map's label font and follows
 * it when it changes.
 */
export function fontOption(layer: MapLayer, selection: ObjectType[]): FontOption | undefined {
    const ids = new Set(selection.filter(o => o.fontable).map(o => o.id));
    if (!ids.size) return undefined;
    // Found again by id each time: another user's save, or an undo, rebuilds the map's objects while the menu is open.
    const live = () => layer.objects.filter(o => ids.has(o.id) && o.fontable);
    const fonts = () => [...new Set(live().map(o => o.font))];
    return {
        get several() { return fonts().length > 1; },
        get choices() {
            const now = fonts();
            return fontChoices(now.length === 1 ? now[0] : undefined);
        },
        pick: (font: string) => setFont(layer, live(), font || null)
    };
}

/** Give objects a label font (null: the map's), as one edit. */
export function setFont(layer: MapLayer, objects: ObjectType[], font: string | null) {
    const changed = objects.filter(o => o.fontable && o.font !== font);
    if (!changed.length) return;
    for (const o of changed) o.font = font;
    layer.registerHistory();
    layer.redraw();
}
