import type { MapLayer } from "../map-layer.js";
import type { ObjectType } from "./object.js";
import { compareSort } from "../map-data.js";
import { Area } from "../objects/area.js";
import { Text } from "../objects/text.js";
import { MapImage } from "../objects/image.js";
import type { GridArea, GridZone } from "../objects/grid-shape.js";
import { MAX_CELLS, sameGrid, snapshotOf } from "../helpers/grid-cells.js";

// Edits of the drawing order and of sizes, each recorded as one edit (resizeObjects excepted: its
// callers record it).

/** Give objects one value of a field: only those that differ change. Whether any did. Not recorded: the caller records it. */
export function assignEach<T, K extends keyof T>(objects: T[], key: K, value: T[K]): boolean {
    const changed = objects.filter(o => o[key] !== value);
    for (const o of changed) o[key] = value;
    return changed.length > 0;
}

/** Give objects one value of a field, as one edit: only those that differ change, and with none nothing is recorded. */
export function setEach<T, K extends keyof T>(layer: MapLayer, objects: T[], key: K, value: T[K]) {
    if (assignEach(objects, key, value)) layer.commitEdit();
}

/**
 * Move images one place up (1) or down (-1) among the map's images, as one edit: each swaps its
 * drawing order with the next image that way. Other objects are drawn above every image anyway.
 */
export function reorderImages(layer: MapLayer, images: MapImage[], direction: 1 | -1) {
    // A player picked to draw swaps places only with images players can see.
    const all = layer.objects.filter(o => o instanceof MapImage && (game.user.isGM || o.isRevealed)).sort(compareSort) as MapImage[];
    const moving = new Set(images);
    const order = direction > 0 ? [...all].reverse() : all;
    let changed = false;
    for (const image of order) {
        if (!moving.has(image)) continue;
        const i = all.indexOf(image);
        const other = all[i + direction];
        if (!other || moving.has(other)) continue;
        [image.sort, other.sort] = [other.sort, image.sort];
        [all[i], all[i + direction]] = [other, image];
        changed = true;
    }
    if (!changed) return;
    layer.objects.sort(compareSort);
    layer.commitEdit();
}

/**
 * Draw objects above (front) or below (back) every other object, as one edit, keeping their order
 * among themselves. The drawing order only counts within a group: images, areas, lines, then
 * symbols, waypoints and labels are each drawn above the one before, whatever their order.
 */
export function reorderObjects(layer: MapLayer, objects: ObjectType[], where: "front" | "back") {
    const moving = [...objects].sort(compareSort);
    if (!moving.length) return;
    const set = new Set(moving);
    const others = layer.objects.filter(o => !set.has(o)).map(o => o.sort ?? 0);
    if (!others.length) return;
    if (where === "front") {
        const top = Math.max(...others);
        moving.forEach((o, i) => { o.sort = top + 1 + i; });
    } else {
        const bottom = Math.min(...others);
        moving.forEach((o, i) => { o.sort = bottom - moving.length + i; });
    }
    layer.objects.sort(compareSort);
    layer.commitEdit();
}

/** Draw areas over the lines (a lake over a road) or back under them, as one edit. */
export function setAreasOver(layer: MapLayer, areas: ObjectType[], over: boolean) {
    setEach(layer, areas.filter((a): a is Area => a instanceof Area), "over", over);
}

/** Make each image cover the Scene, so one can be the map's background. */
export function fitImagesToScene(layer: MapLayer, images: MapImage[]) {
    const r = canvas.dimensions.sceneRect;
    for (const image of images) image.rect = [r.x, r.y, r.width, r.height];
    if (images.length) {
        layer.commitEdit();
    }
}

/**
 * Resize every object in the list that has a size, each kept within its own range. A label linked
 * to a symbol that grows moves out with the symbol's edge, and a linked label that grows moves out
 * by half its own growth, so neither ends up over the other. Not recorded: the caller records it.
 * Whether anything changed.
 */
export function resizeObjects(layer: MapLayer, objects: ObjectType[], next: (size: number) => number): boolean {
    let changed = false;
    for (const obj of objects) {
        const range = obj.sizeRange;
        const old = (obj as any).size;
        if (!range || typeof old !== "number") continue;
        const size = obj.clampSize(next(old));
        if (size === old) continue;
        changed = true;
        const height = (obj as any).sprite?.height ?? 0;
        (obj as any).size = size;
        // The drawn height scales with the size; the gap from the anchor is half of it.
        const grow = height * (size / old - 1) / 2;
        if (obj instanceof Text) {
            if (obj.point.sourceObject) Text.pushOut(obj, grow);
        } else {
            for (const label of layer.objects) {
                if (label instanceof Text && label.point.sourceObject === obj && (game.user.isGM || label.isRevealed)) Text.pushOut(label, grow);
            }
        }
    }
    return changed;
}

/**
 * Grow or shrink the sized objects of the selection by half a size, and its areas by a quarter
 * (shrinking by the inverse, so [ takes back ]), as one edit.
 */
export function stepSizes(layer: MapLayer, delta: number) {
    const areas = layer.selection.filter(o => o instanceof Area && !o.isGrid) as Area[];
    areas.forEach(a => a.scale(delta > 0 ? 1.25 : 0.8));
    if (resizeObjects(layer, layer.selection, size => size + delta) || areas.length) {
        layer.commitEdit();
    }
}

/** Draw grid areas and zones with a line around every cell ("cells") or along the outer border (null), as one edit. */
export function setGridOutline(layer: MapLayer, shapes: (GridArea | GridZone)[], outline: "cells" | null) {
    setEach(layer, shapes, "outline", outline);
}

/**
 * Put grid areas and zones on the Scene's grid, covering the ground they cover, as one edit. One that
 * would need more cells than one may have stays as it is, with the cap's notice.
 */
export function fitToGrid(layer: MapLayer, shapes: (GridArea | GridZone)[]) {
    const grid = snapshotOf(canvas.grid);
    if (!grid) return;
    let fitted = 0, tooBig = 0;
    for (const s of shapes.filter(s => !sameGrid(s.grid, grid))) {
        const data = (s.constructor as any).resampleData(s.serialized, grid);
        if (!data) {
            tooBig++;
            continue;
        }
        s.setCells(data.cells, data.grid);
        fitted++;
    }
    if (tooBig) ui.notifications.warn("pczm.grid.tooMany", { localize: true, format: { max: String(MAX_CELLS) } });
    if (!fitted) return;
    layer.commitEdit();
}
