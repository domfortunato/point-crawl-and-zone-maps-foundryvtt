import type { MapLayer } from "../map-layer.js";
import { FontOption } from "../apps/context-menu.js";
import { ObjectType } from "./object.js";

/**
 * Per-object fonts (the right-click menu's row of fonts), for what draws text: labels, and zones with
 * their names and tags. An object with no font of its own (null) is drawn in the map's label font and
 * follows it when it changes.
 */
export function fontOption(layer: MapLayer, selection: ObjectType[]): FontOption | undefined {
    const fontable = selection.filter(o => o.fontable);
    if (!fontable.length) return undefined;
    // Found again by id when picked: another user's save, or an undo, rebuilds the map's objects while the menu is open.
    const ids = new Set(fontable.map(o => o.id));
    const current = new Set(fontable.map(o => o.font));
    const fonts: string[] = CONFIG.pczm.labelFonts ?? [];
    return {
        options: [
            { key: "", label: "pczm.menu.font.map", family: layer.labelFont, active: current.size === 1 && current.has(null) },
            ...fonts.map(f => ({ key: f, label: f, family: f, active: current.size === 1 && current.has(f) }))
        ],
        pick: (key: string) => setFont(layer, layer.objects.filter(o => ids.has(o.id)), key || null)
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
