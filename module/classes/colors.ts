import type { MapLayer } from "../map-layer.js";
import { ColorOption } from "../apps/context-menu.js";
import { ObjectType } from "./object.js";

/**
 * Per-object colors (the right-click menu's row of colors). An object with no color of its own
 * (null) is drawn in the scene's content color and follows it when it changes.
 */
export function colorOption(layer: MapLayer, selection: ObjectType[]): ColorOption | undefined {
    const colorable = selection.filter(o => o.colorable);
    if (!colorable.length) return undefined;
    // Found again by id when picked: another user's save, or an undo, rebuilds the map's objects while the menu is open.
    const ids = new Set(colorable.map(o => o.id));
    const live = () => layer.objects.filter(o => ids.has(o.id) && o.colorable);
    const current = new Set(colorable.map(o => o.color));
    const one = current.size === 1 ? [...current][0] : undefined;
    const palette: string[] = CONFIG.pczm.colors ?? [];
    return {
        label: "pczm.menu.color.label",
        options: [
            { key: "default", color: layer.color, label: "pczm.menu.color.default", icon: "fa-rotate-left", active: one === null },
            ...palette.map(c => ({ key: c, color: c, label: c, icon: "", active: one === c })),
            { key: "custom", color: "", label: "pczm.menu.color.custom", icon: "fa-palette", active: !!one && !palette.includes(one) }
        ],
        pick: (key: string) => {
            if (key === "custom") promptColor(layer, live(), one ?? null).catch((err: any) => console.error(err));
            else setColor(layer, live(), key === "default" ? null : key);
        }
    };
}

/** Give objects a color (null: the scene's), as one edit. */
export function setColor(layer: MapLayer, objects: ObjectType[], color: string | null) {
    const c = color === null ? null : ObjectType.colorOf(color);
    if (color !== null && !c) return;
    const changed = objects.filter(o => o.colorable && o.color !== c);
    if (!changed.length) return;
    for (const o of changed) o.color = c;
    layer.registerHistory();
    layer.redraw();
}

/** Ask for any color (a dialog: the browser's own picker would close the menu), and give it. */
async function promptColor(layer: MapLayer, objects: ObjectType[], current: string | null) {
    const ids = new Set(objects.map(o => o.id));
    const result = await foundry.applications.api.DialogV2.input({
        window: { title: "pczm.menu.color.custom" },
        content: `<input type="color" name="color" value="${current ?? layer.color}" autofocus>`,
        rejectClose: false
    });
    const color = ObjectType.colorOf(result?.color);
    if (!color) return;
    // The map may have been redrawn from another user's save while the dialog was open.
    setColor(layer, layer.objects.filter((o: ObjectType) => ids.has(o.id)), color);
}
