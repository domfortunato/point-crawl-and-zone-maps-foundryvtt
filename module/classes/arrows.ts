import type { MapLayer } from "../map-layer.js";
import { ArrowOption } from "../apps/context-menu.js";
import { ObjectType } from "./object.js";
import { Line, LineArrows } from "../objects/line.js";

/** The row's four choices, in order. */
const CHOICES: { key: string, value: LineArrows, icon: string }[] = [
    { key: "none", value: null, icon: "fa-minus" },
    { key: "start", value: "start", icon: "fa-arrow-left" },
    { key: "end", value: "end", icon: "fa-arrow-right" },
    { key: "both", value: "both", icon: "fa-arrows-left-right" }
];

/**
 * Arrowheads on lines (the right-click menu's Arrowheads row): none, at the start, at the end, both.
 * Offered for a selection of lines only; the choice they all share is marked.
 */
export function arrowsOption(layer: MapLayer, selection: ObjectType[]): ArrowOption | undefined {
    if (!selection.length || !selection.every(o => o instanceof Line)) return undefined;
    const lines = selection as Line[];
    // Found again by id when picked: another user's save, or an undo, rebuilds the map's objects while the menu is open.
    const ids = new Set(lines.map(o => o.id));
    const live = () => layer.objects.filter((o): o is Line => o instanceof Line && ids.has(o.id));
    const current = new Set(lines.map(o => o.arrows));
    const one = current.size === 1 ? [...current][0] : undefined;
    return {
        label: "pczm.menu.arrows.label",
        options: CHOICES.map(c => ({ key: c.key, icon: c.icon, label: `pczm.menu.arrows.${c.key}`, active: one !== undefined && one === c.value })),
        pick: (key: string) => {
            const choice = CHOICES.find(c => c.key === key);
            if (choice) setArrows(layer, live(), choice.value);
        }
    };
}

/** Give lines arrowheads (null: none), as one edit. */
export function setArrows(layer: MapLayer, lines: Line[], arrows: LineArrows) {
    const changed = lines.filter(o => o.arrows !== arrows);
    if (!changed.length) return;
    for (const o of changed) o.arrows = arrows;
    layer.registerHistory();
    layer.redraw();
}
