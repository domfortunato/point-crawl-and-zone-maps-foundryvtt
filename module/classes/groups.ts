import type { MapLayer } from "../map-layer.js";
import type { ObjectType } from "./object.js";
import { MODULE_ID } from "../constants.js";
import { MapAccess } from "./access.js";
import { LayersApp } from "../apps/layers.js";
import { PaletteApp } from "../apps/palette.js";
import { MapImage } from "../objects/image.js";
import { Area } from "../objects/area.js";
import { Zone } from "../objects/zone.js";
import { GridArea, GridZone } from "../objects/grid-shape.js";
import { Line } from "../objects/line.js";
import { Symbol } from "../objects/symbol.js";
import { Waypoint } from "../objects/waypoint.js";
import { Text } from "../objects/text.js";

// The Layers window's groups: which group each object is drawn in, and the ones this user hides
// (not drawn for them) or locks (drawn, but not picked by their tools).

/**
 * The groups the Layers window shows, bottom to top, as they are drawn. Zones and the areas of the old
 * Area tool share the Zones row: the user knows both as zones.
 */
export const GROUPS = ["images", "zones", "lines", "symbols", "labels"];

/** The old Areas row, in a setting saved before it joined the Zones row. */
const RENAMED: Record<string, string> = { areas: "zones" };

/** The map's own kinds by type string. */
const KINDS = new Map<string, typeof ObjectType>([MapImage, Area, Zone, GridArea, GridZone, Line, Symbol, Waypoint, Text].map(C => [C.type, C]));

/**
 * An object's group: waypoints go with symbols; an unknown object has none. Found by the object's
 * type string, so a class of another package with a type string of its own has none either, even
 * when it extends one of the map's kinds.
 */
export function groupOf(obj: ObjectType): string | null {
    return KINDS.get((obj.constructor as any).type)?.group ?? null;
}

/**
 * The groups this user hides and locks (a client setting). A client setting is kept per browser, not per
 * user: a player who logs in where a Gamemaster hid a group was shown the map without it, and has no
 * Layers window to bring it back. So only a user with the map's tools reads it (classes/access.ts).
 */
export function groups(): { hidden: string[], locked: string[] } {
    if (!MapAccess.toolsAvailable()) return { hidden: [], locked: [] };
    let value: any;
    try { value = game.settings.get(MODULE_ID, "groups"); } catch { value = null; }
    const list = (v: any) => Array.isArray(v) ? [...new Set(v.map((g: any) => RENAMED[g] ?? g).filter((g: any) => GROUPS.includes(g)))] as string[] : [];
    return { hidden: list(value?.hidden), locked: list(value?.locked) };
}

/** The objects this user's tools can click, box or grab: those in groups neither hidden nor locked. */
export function pickable(layer: MapLayer): ObjectType[] {
    const { hidden, locked } = layer.groups;
    // A player picked to draw (classes/access.ts) never reaches a hidden object.
    const objects = game.user.isGM ? layer.objects : layer.objects.filter(o => o.isRevealed);
    if (!hidden.length && !locked.length) return objects;
    return objects.filter(o => {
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
    PaletteApp.refresh();
}
