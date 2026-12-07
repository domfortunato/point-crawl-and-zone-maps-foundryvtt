import type { MapLayer } from "../map-layer.js";
import type { ObjectType } from "./object.js";
import { MODULE_ID } from "../constants.js";
import { LayersApp } from "../apps/layers.js";

// The Layers window's groups: which group each object is drawn in, and the ones this user hides
// (not drawn for them) or locks (drawn, but not picked by their tools).

/** The groups the Layers window shows, bottom to top, as they are drawn. */
export const GROUPS = ["images", "areas", "zones", "lines", "symbols", "labels"];

/** An object's group: waypoints go with symbols; an unknown object has none. */
export function groupOf(obj: ObjectType): string | null {
    switch ((obj.constructor as any).type) {
        case "image": return "images";
        case "area": return "areas";
        case "zone": return "zones";
        case "line": return "lines";
        case "symbol": case "waypoint": return "symbols";
        case "text": return "labels";
        default: return null;
    }
}

/** The groups this user hides and locks (a client setting). */
export function groups(): { hidden: string[], locked: string[] } {
    let value: any;
    try { value = game.settings.get(MODULE_ID, "groups"); } catch { value = null; }
    const list = (v: any) => Array.isArray(v) ? v.filter((g: any) => GROUPS.includes(g)) : [];
    return { hidden: list(value?.hidden), locked: list(value?.locked) };
}

/** The objects this user's tools can click, box or grab: those in groups neither hidden nor locked. */
export function pickable(layer: MapLayer): ObjectType[] {
    const { hidden, locked } = layer.groups;
    if (!hidden.length && !locked.length) return layer.objects;
    return layer.objects.filter(o => {
        const group = groupOf(o);
        return !hidden.includes(group) && !locked.includes(group);
    });
}

/** Hide or lock a group for this user, or show or unlock it. */
export async function setGroup(layer: MapLayer, group: string, kind: "hidden" | "locked", on: boolean) {
    if (!GROUPS.includes(group)) return;
    const groups = layer.groups;
    const list = new Set(groups[kind]);
    if (on) list.add(group); else list.delete(group);
    await game.settings.set(MODULE_ID, "groups", { ...groups, [kind]: [...list] });
}

/** The groups changed: what can no longer be picked is deselected, and the map drawn again. */
export function groupsChanged(layer: MapLayer) {
    const pickable = new Set(layer.pickable);
    if (layer.selection.some(o => !pickable.has(o))) layer.setSelection(...layer.selection.filter(o => pickable.has(o)));
    if (layer.renderTexture) layer.redraw();
    layer.activeTool?.stateInvalidated?.();
    LayersApp.refresh();
}
