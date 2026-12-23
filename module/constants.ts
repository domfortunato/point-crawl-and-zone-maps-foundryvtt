/**
 * The package id and the paths built from it. A leaf: it imports nothing, so any module may import
 * it without making an import cycle. Every string here is part of saved data or a served URL and
 * must stay byte-identical.
 */
export const MODULE_ID = "point-crawl-and-zone-maps";
/** Update keys of the save format: `flags.<id>.objects` (one entry per object id) and `flags.<id>.map`. */
export const FLAG_OBJECTS = `flags.${MODULE_ID}.objects`;
export const FLAG_MAP = `flags.${MODULE_ID}.map`;
/** How far the halo reaches beyond a symbol's art and a label's glyphs, in Scene pixels. */
export const HALO_WIDTH = 4;
/** The keybindings only a Gamemaster has (revealing and hiding); the others go to whoever may draw (classes/access.ts). */
export const GM_KEYS = ["revealObjects", "hideObjects"];
/** A template's path: templatePath("export") is "modules/<id>/templates/export.hbs". */
export function templatePath(name: string): string {
    return `modules/${MODULE_ID}/templates/${name}.hbs`;
}
/** An asset's path: assetPath("lines/dotted.svg") is "modules/<id>/assets/lines/dotted.svg". */
export function assetPath(rel: string): string {
    return `modules/${MODULE_ID}/assets/${rel}`;
}
