import type { SelectTool } from "../tools/select-tool.js";
import type { MenuOption, SliderOption, ZoneOption } from "../apps/context-menu.js";
import type { Vec2 } from "../dto.js";
import { DocumentLinks } from "./links.js";
import { ringOf, zoneOfRing } from "./enclose.js";
import { keyOf, tip, withKey } from "./tips.js";
import { ObjectType } from "./object.js";
import { ToolHotkey } from "./tool.js";
import { assignEach, fitImagesToScene, fitToGrid, reorderImages, reorderObjects, resizeObjects, setAreasOver, setGridOutline } from "./arrange.js";
import { sameGrid, snapshotOf } from "../helpers/grid-cells.js";
import { Text } from "../objects/text.js";
import { MapImage } from "../objects/image.js";
import { Area } from "../objects/area.js";
import type { GridArea, GridZone } from "../objects/grid-shape.js";
import { Zone } from "../objects/zone.js";

/**
 * What the right-click menu shows for the selection: its buttons, its sliders and a zone's name and tag
 * fields. Made afresh each time the menu opens (SelectTool.openMenu); its looks, colours, fonts and
 * arrows come from their own files.
 */
export class MenuContent {
    constructor(readonly tool: SelectTool) {}

    get layer() { return this.tool.layer; }

    /** The one object selected, or null. */
    get single(): any {
        const sel = this.layer.selection;
        return sel.length === 1 ? sel[0] : null;
    }

    /**
     * The objects of a list as the map holds them now, found by id at each call: another user's save, or
     * an undo, rebuilds the map's objects while the menu is open, and the menu acted on the old ones.
     */
    _live<T extends ObjectType>(objects: T[]): () => T[] {
        const ids = objects.map(o => o.id);
        return () => ids.map(id => this.layer.objects.find(o => o.id === id)).filter(o => o) as T[];
    }

    /** One of the menu's actions, after which another active tool's handles show what it did. */
    _thenRefresh<A extends any[], R>(act: (...args: A) => R): (...args: A) => R {
        return (...args: A) => {
            const result = act(...args);
            this.tool._refreshActiveTool();
            return result;
        };
    }

    /** One button of the right-click menu, labelled by its key unless told otherwise; the tool is refreshed after it. */
    _button(key: string, icon: string, handler: () => any, label = `pczm.menu.${key}`): Record<string, MenuOption> {
        return { [key]: { icon, label, handler: this._thenRefresh(handler) } };
    }

    /** The menu's buttons, in the order it shows them; the GM's hide and reveal are its two round ones. */
    buttons(): Record<string, MenuOption> {
        const images = this.layer.selection.filter(o => o instanceof MapImage) as MapImage[];
        const areas = this.layer.selection.filter(o => o instanceof Area) as Area[];
        const liveImages = this._live(images);
        const liveAreas = this._live(areas);
        const allOver = areas.length && areas.every(a => a.over);
        const grids = this.layer.selection.filter(o => o.isGrid) as (GridArea | GridZone)[];
        const liveGrids = this._live(grids);
        const sceneGrid = snapshotOf(canvas.grid);
        const single = this.single;
        const liveSingle = this._live(single ? [single] : []);
        const linkable = game.user.isGM && DocumentLinks.linkable(single);
        // A ring of lines (a town wall: one closed line, or several joined end to end): a zone with its
        // corners, laid under it for a fill and a name.
        const ring = ringOf(this.layer, this.layer.selection);
        const liveRing = this._live(ring?.lines ?? []);
        // Zones whose names were placed with the adjust tool: back in the middle, as one edit.
        const placed = this.layer.selection.filter(o => o instanceof Zone && !!o.namePoint) as Zone[];
        const livePlaced = this._live(placed);
        const options: Record<string, MenuOption> = {
            ...this._button("duplicate", "fa-clone", () => { this.layer.duplicateSelection().catch((err: any) => console.error(err)); }),
            ...this._button("bringToFront", "fa-angles-up", () => reorderObjects(this.layer, this.layer.selection, "front")),
            ...this._button("sendToBack", "fa-angles-down", () => reorderObjects(this.layer, this.layer.selection, "back")),
            ...(!areas.length ? {} : allOver
                ? this._button("underLines", "fa-arrow-down-short-wide", () => setAreasOver(this.layer, liveAreas(), false))
                : this._button("overLines", "fa-arrow-up-wide-short", () => setAreasOver(this.layer, liveAreas(), true))),
            ...(!grids.length ? {} : grids.every(g => g.outline === "cells")
                ? this._button("outlineOuter", "fa-square", () => setGridOutline(this.layer, liveGrids(), null))
                : this._button("outlineCells", "fa-table-cells", () => setGridOutline(this.layer, liveGrids(), "cells"))),
            ...(grids.length && sceneGrid && grids.some(g => !sameGrid(g.grid, sceneGrid))
                ? this._button("fitGrid", "fa-border-all", () => fitToGrid(this.layer, liveGrids())) : {}),
            ...(images.length ? {
                ...this._button("fitToScene", "fa-expand", () => fitImagesToScene(this.layer, liveImages())),
                ...this._button("bringForward", "fa-arrow-up", () => reorderImages(this.layer, liveImages(), 1)),
                ...this._button("sendBack", "fa-arrow-down", () => reorderImages(this.layer, liveImages(), -1))
            } : {}),
            ...(linkable ? this._button("linkDocument", "fa-link", () => this.layer.links.prompt(single)) : {}),
            ...(linkable && single.link ? this._button("unlinkDocument", "fa-link-slash", () => this.layer.links.setLink(liveSingle(), null)) : {}),
            ...(ring ? this._button("makeZone", "fa-fill-drip", () => {
                const live = ringOf(this.layer, liveRing());
                if (live) zoneOfRing(this.layer, live);
            }) : {}),
            ...(placed.length ? this._button("centreName", "fa-crosshairs", () => {
                const zones = livePlaced().filter(z => z.namePoint);
                if (!zones.length) return;
                zones.forEach(z => { z.namePoint = null; });
                this.layer.commitEdit();
            }) : {}),
            ...(game.user.isGM ? {
                ...this._button("left", "fa-eye-slash", () => { this.tool.setRevealed(false, false); },
                    this._actsNow(ToolHotkey.hide) ? withKey('pczm.menu.hide', 'hideObjects') : 'pczm.menu.hide'),
                ...this._button("right", "fa-eye", () => { this.tool.setRevealed(true, false); },
                    this._actsNow(ToolHotkey.reveal) ? withKey('pczm.menu.reveal', 'revealObjects') : 'pczm.menu.reveal')
            } : {})
        };
        return options;
    }

    /**
     * The menu's name and tag fields, for the one zone in the selection: also with what is inside it
     * selected (a drag over the zone selects that too), never for two zones. The zone is found again by
     * its id at each change, since another user's save rebuilds the map's objects.
     */
    zoneOption(): ZoneOption | undefined {
        const zones = this.layer.selection.filter(o => o instanceof Zone);
        if (zones.length !== 1) return undefined;
        const id = zones[0].id;
        const layer = this.layer;
        const live = () => layer.objects.find(o => o.id === id) as Zone | undefined;
        const edit = (change: (zone: Zone) => boolean): boolean => {
            const zone = live();
            if (!zone || !change(zone)) return false;
            layer.commitEdit();
            // Its name's handle comes with the first name or tag, and goes with the last.
            this.tool._refreshActiveTool();
            return true;
        };
        return {
            get name() { return live()?.name ?? ""; },
            get tags() { return live()?.tags ?? []; },
            rename: (name: string) => void edit(zone => {
                const next = Zone.cleanName(name);
                if (next === zone.name) return false;
                zone.name = next;
                return true;
            }),
            addTag: (tag: string) => edit(zone => zone.addTag(tag)),
            removeTag: (tag: string) => void edit(zone => zone.removeTag(tag))
        };
    }

    /** The menu's sliders for the selection. */
    sliders(): SliderOption[] {
        return [this._sizeOption(), this._nameSizeOption(), this._scaleOption(), this._objectOpacityOption(), this._opacityOption(), this._rotationOption()].filter(o => o);
    }

    /**
     * One of the menu's sliders. Each step `apply` makes changes the objects and says whether it changed
     * any: then the map is drawn again, and another active tool's handles show it. The edit is recorded
     * once, when the slider is let go or the menu closes. Its value is read when the menu is drawn, so a
     * menu shown again (a zone's, after a change) keeps the thumb where it was slid.
     */
    _slider(spec: Omit<SliderOption, "value" | "input" | "commit"> & { value: () => number, apply: (value: number) => boolean }): SliderOption {
        const { value, apply, ...shown } = spec;
        let dirty = false;
        return {
            ...shown,
            get value() { return value(); },
            input: this._thenRefresh((v: number) => {
                if (!apply(v)) return;
                dirty = true;
                this.layer.redraw();
            }),
            commit: () => {
                if (!dirty) return;
                dirty = false;
                this.layer.registerHistory();
            }
        };
    }

    /** Whether a key acts on the selection now: the menu opens in every tool, and not every tool takes it. */
    _actsNow(key: ToolHotkey): boolean {
        return !!this.layer.tools[game.activeTool]?.actsOn(key);
    }

    /** A size slider's tooltip, naming the keys that do the same while they act. */
    _sizeLabel(label: string): string {
        const keys = this._actsNow(ToolHotkey.grow) && keyOf("growObjects") && keyOf("shrinkObjects");
        return keys ? tip(`${label}Keys`, { grow: "growObjects", shrink: "shrinkObjects" }) : label;
    }

    /** The menu's size slider, for a selection with symbols, waypoints or labels. */
    _sizeOption(): SliderOption | undefined {
        const sized = this.layer.selection.filter(o => o.sizeRange);
        if (!sized.length) return undefined;
        const live = this._live(sized);
        const min = Math.min(...sized.map(o => o.sizeRange[0]));
        const max = Math.max(...sized.map(o => o.sizeRange[1]));
        return this._slider({
            name: 'size',
            label: this._sizeLabel('pczm.menu.size'),
            icon: 'fa-up-right-and-down-left-from-center',
            min, max, step: 0.25,
            reset: 1,
            long: max > 4,
            value: () => (live()[0] as any)?.size ?? 1,
            apply: size => resizeObjects(this.layer, live(), () => size)
        });
    }

    /** The menu's slider for the size of zones' names, with their tags: apart from Zone size, which scales the zone itself. */
    _nameSizeOption(): SliderOption | undefined {
        const zones = this.layer.selection.filter(o => o instanceof Zone) as Zone[];
        if (!zones.length) return undefined;
        const live = this._live(zones);
        const [min, max] = Text.SizeRange;
        return this._slider({
            name: 'nameSize',
            label: 'pczm.menu.nameSize',
            icon: 'fa-text-height',
            min, max, step: 0.25,
            reset: 1,
            long: true,
            value: () => live()[0]?.nameSize ?? 1,
            apply: value => assignEach(live(), "nameSize", Zone.clampNameSize(value))
        });
    }

    /**
     * The menu's size slider for areas, which have no size of their own: it scales each selected area
     * around its middle, from how it was when the menu opened (1, and a double-click, put it back).
     */
    _scaleOption(): SliderOption | undefined {
        const areas = this.layer.selection.filter(o => o instanceof Area && !o.isGrid) as Area[];
        if (!areas.length) return undefined;
        const live = this._live(areas);
        const start = new Map(areas.map(a => [a.id, a.points.map(pt => [...pt] as Vec2)]));
        let factor = 1;
        return this._slider({
            name: 'scale',
            label: this._sizeLabel('pczm.menu.scale'),
            icon: 'fa-draw-polygon',
            min: 0.25, max: 4, step: 0.05,
            reset: 1,
            value: () => factor,
            apply: f => {
                if (!Number.isFinite(f) || f <= 0 || f === factor) return false;
                factor = f;
                for (const a of live()) {
                    const from = start.get(a.id);
                    if (from) a.scale(f, from);
                }
                return true;
            }
        });
    }

    /**
     * The menu's opacity slider, for a selection with symbols, waypoints, lines, labels or images: how
     * opaque each is drawn, full saved as null (a double-click puts them all back to full). Areas keep
     * their own fill slider.
     */
    _objectOpacityOption(): SliderOption | undefined {
        const objects = this.layer.selection.filter(o => o.opacityable);
        if (!objects.length) return undefined;
        const ids = new Set(objects.map(o => o.id));
        const live = () => this.layer.objects.filter(o => ids.has(o.id) && o.opacityable);
        return this._slider({
            name: 'objectOpacity',
            label: 'pczm.menu.objectOpacity',
            icon: 'fa-circle-half-stroke',
            min: 0.05, max: 1, step: 0.05,
            reset: 1,
            value: () => live()[0]?.opacity ?? 1,
            apply: value => assignEach(live(), "opacity", ObjectType.opacityOf(value))
        });
    }

    /**
     * The menu's fill opacity slider, for a selection with areas. A value that is an area's pattern's
     * own opacity is saved as null, so the area follows its pattern; a double-click puts every selected
     * area back to its pattern's.
     */
    _opacityOption(): SliderOption | undefined {
        const areas = this.layer.selection.filter(o => o instanceof Area) as Area[];
        if (!areas.length) return undefined;
        const live = this._live(areas);
        const reset = Area.patternOpacity(areas[0].pattern);
        return this._slider({
            name: 'opacity',
            label: 'pczm.menu.opacity',
            icon: 'fa-droplet',
            min: 0.05, max: 1, step: 0.05,
            reset,
            value: () => live()[0]?.fillOpacity ?? reset,
            apply: value => {
                const v = Area.clampOpacity(value);
                let changed = false;
                for (const a of live()) {
                    const next = v === null || v === Area.patternOpacity(a.pattern) ? null : v;
                    if (a.opacity === next) continue;
                    a.opacity = next;
                    changed = true;
                }
                return changed;
            }
        });
    }

    /** The menu's rotation slider, for a selection with labels: degrees on top of a line's direction. */
    _rotationOption(): SliderOption | undefined {
        const labels = this.layer.selection.filter(o => o instanceof Text) as Text[];
        if (!labels.length) return undefined;
        const live = this._live(labels);
        return this._slider({
            name: 'rotation',
            label: 'pczm.menu.rotation',
            icon: 'fa-rotate',
            min: -180, max: 180, step: 1,
            reset: 0,
            value: () => live()[0]?.rotation ?? 0,
            apply: degrees => assignEach(live(), "rotation", Text.clampRotation(degrees))
        });
    }
}
