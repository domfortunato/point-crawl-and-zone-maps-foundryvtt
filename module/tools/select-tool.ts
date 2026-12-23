import { DocumentLinks } from "../classes/links.js";
import { lookOption } from "../classes/looks.js";
import { arrowsOption } from "../classes/arrows.js";
import { ringOf, zoneOfRing } from "../classes/enclose.js";
import { colorOption } from "../classes/colors.js";
import { fontOption } from "../classes/fonts.js";
import { keyOf, tip, withKey } from "../classes/tips.js";
import { ObjectType } from "../classes/object.js";
import { MapAccess } from "../classes/access.js";
import { Tool, ToolHotkey } from "../classes/tool.js";
import { AdjustmentPoint, Vec2 } from "../dto.js";
import { eq2, sub2 } from "../helpers/utils.js";
import { ContextMenu, SliderOption, ZoneOption } from "../apps/context-menu.js";
import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Waypoint } from "../objects/waypoint.js";
import { Text } from "../objects/text.js";
import { DrawTextTool } from "./draw-text.js";
import { MapImage } from "../objects/image.js";
import { Area } from "../objects/area.js";
import type { GridArea, GridZone } from "../objects/grid-shape.js";
import { sameGrid, snapshotOf } from "../helpers/grid-cells.js";
import { fitImagesToScene, fitToGrid, reorderImages, reorderObjects, resizeObjects, setAreasOver, setGridOutline, stepSizes } from "../classes/arrange.js";
import { Zone } from "../objects/zone.js";
import { DragOperation, affectedPoints, boxOf, moveBy } from "./linked-move.js";
import { pickable } from "../classes/groups.js";

/**
 * Which of the objects under a click is picked first: symbols, then lines and labels, then areas and
 * zones, then images; the topmost first within each. Areas and zones are hit anywhere inside, so a
 * label or line in one was picked only if drawn before it; an image is under everything else, and may
 * cover the Scene.
 */
function pickOrder(a: ObjectType, b: ObjectType): number {
    const rank = (o: ObjectType) => (o.constructor as typeof ObjectType).pickRank;
    return (rank(a) - rank(b)) || ((b.sort ?? 0) - (a.sort ?? 0));
}

export class SelectTool extends Tool {
    menu: ContextMenu;
    /** Where the menu was opened, in the canvas view's pixels. */
    menuAt: { x: number, y: number };

    dragOperation: DragOperation;
    adjustmentPoints: AdjustmentPoint[];

    _updateSelection(preserve: boolean, pt1: Vec2, pt2?: Vec2) {
        const selection = preserve ? this.layer.selection : [];

        if (pt2) {
            const [min, max] = boxOf(pt1, pt2);
    
            const selected = pickable(this.layer)
                .filter(obj => obj.testSelection(min, max))
                .filter(obj => !selection.includes(obj));
            this.layer.setSelection(...selection, ...selected);
        } else {
            const selected: ObjectType[] = pickable(this.layer).filter(obj => obj.testSelection([pt1[0], pt1[1]]));
            selected.sort(pickOrder);
            const target = selected[0];
            if (preserve) {
                if (selection.includes(target)) {
                    this.layer.setSelection(...selection.filter(o => o !== target));
                } else {
                    this.layer.setSelection(...selection, target);
                }
            } else {
                this.layer.setSelection(target);
            }
        }
    }

    onClickLeft(event: any): void {
        const point: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        this._updateSelection(event.shiftKey, point);
    }

    async onDoubleClick(event: any) {
        await DrawTextTool.editTextAt(this.layer, [event.interactionData.destination.x, event.interactionData.destination.y]);
    }

    get keepsSelection(): boolean {
        return true;
    }

    /**
     * The menu closes when the pointer leaves it. A pointer that had left before the menu appeared
     * (its template loads first) never left it, and the menu stayed on screen: a pointer moving on
     * the canvas well away from it closes it too. So does one that comes back from the menu's open list
     * of fonts, which reaches past the menu, and goes elsewhere.
     */
    closeMenuIfAway(pt: { x: number, y: number }) {
        // Over the menu itself (its row of looks reaches further): it stays.
        if (document.elementFromPoint(pt.x, pt.y)?.closest?.(".pczm-menu")) return;
        if (!this.menu || !this.menuAt) return;
        // Before it is drawn, from where it was opened.
        const away = this.menu.distanceTo(pt) ?? Math.hypot(pt.x - this.menuAt.x, pt.y - this.menuAt.y);
        if (away > 110) this.closeMenu();
    }

    /**
     * Close the right-click menu; whether one was open. One still being made (its template loads first)
     * counts: its close waits for the render. Left alone, it appeared afterwards with no owner, and only
     * the pointer could close it.
     */
    closeMenu(): boolean {
        const menu = this.menu;
        this.menu = undefined;
        if (!menu || menu.state <= foundry.applications.api.ApplicationV2.RENDER_STATES.CLOSED) return false;
        menu.close({ animate: false });
        return true;
    }

    /**
     * The objects of a list as the map holds them now, found by id at each call: another user's save, or
     * an undo, rebuilds the map's objects while the menu is open, and the menu acted on the old ones.
     */
    _live<T extends ObjectType>(objects: T[]): () => T[] {
        const ids = objects.map(o => o.id);
        return () => ids.map(id => this.layer.objects.find(o => o.id === id)).filter(o => o) as T[];
    }

    /**
     * Select what a right-click is on, unless it is selected already: then its menu is the whole
     * selection's. A picture, which often lies under the whole map, never takes over from a selection.
     */
    _selectForMenu(pt: Vec2) {
        const target = pickable(this.layer).filter(o => o.testSelection(pt)).sort(pickOrder)[0];
        if (!target || target.isSelected || (target instanceof MapImage && this.layer.selection.length)) return;
        this.layer.setSelection(target);
        this._refreshActiveTool();
    }

    /** Another active tool's handles (the zone tool's corners, the adjust tool's points) after the menu changed the map. */
    _refreshActiveTool() {
        const active = this.layer.tools[game.activeTool];
        if (active && active !== this) active.stateInvalidated();
    }

    /** One of the menu's actions, after which another active tool's handles show what it did. */
    _thenRefresh<A extends any[], R>(act: (...args: A) => R): (...args: A) => R {
        return (...args: A) => {
            const result = act(...args);
            this._refreshActiveTool();
            return result;
        };
    }

    /** The right-click menu, in any tool (Tool.onClickRight): for the object under the pointer, or the selection. */
    openMenu(event: any): void {
        const { x, y } = event.interactionData.origin;
        this._selectForMenu([x, y]);
        if (this.layer.selection.length) {
            if (MapAccess.refusePaused()) return;
            this.closeMenu();
            const screenCoords = this.layer.worldTransform.apply({ x, y });
            const images = this.layer.selection.filter(o => o instanceof MapImage) as MapImage[];
            const areas = this.layer.selection.filter(o => o instanceof Area) as Area[];
            const liveImages = this._live(images);
            const liveAreas = this._live(areas);
            const allOver = areas.length && areas.every(a => a.over);
            const areaOptions = !areas.length ? {} : allOver ? {
                underLines: {
                    icon: 'fa-arrow-down-short-wide',
                    label: 'pczm.menu.underLines',
                    handler: () => setAreasOver(this.layer, liveAreas(), false)
                }
            } : {
                overLines: {
                    icon: 'fa-arrow-up-wide-short',
                    label: 'pczm.menu.overLines',
                    handler: () => setAreasOver(this.layer, liveAreas(), true)
                }
            };
            const grids = this.layer.selection.filter(o => o.isGrid) as (GridArea | GridZone)[];
            const liveGrids = this._live(grids);
            const sceneGrid = snapshotOf(canvas.grid);
            const gridOptions = !grids.length ? {} : {
                ...(grids.every(g => g.outline === "cells") ? {
                    outlineOuter: {
                        icon: 'fa-square',
                        label: 'pczm.menu.outlineOuter',
                        handler: () => setGridOutline(this.layer, liveGrids(), null)
                    }
                } : {
                    outlineCells: {
                        icon: 'fa-table-cells',
                        label: 'pczm.menu.outlineCells',
                        handler: () => setGridOutline(this.layer, liveGrids(), "cells")
                    }
                }),
                ...(sceneGrid && grids.some(g => !sameGrid(g.grid, sceneGrid)) ? {
                    fitGrid: {
                        icon: 'fa-border-all',
                        label: 'pczm.menu.fitGrid',
                        handler: () => fitToGrid(this.layer, liveGrids())
                    }
                } : {})
            };
            const imageOptions = images.length ? {
                fitToScene: {
                    icon: 'fa-expand',
                    label: 'pczm.menu.fitToScene',
                    handler: () => fitImagesToScene(this.layer, liveImages())
                },
                bringForward: {
                    icon: 'fa-arrow-up',
                    label: 'pczm.menu.bringForward',
                    handler: () => reorderImages(this.layer, liveImages(), 1)
                },
                sendBack: {
                    icon: 'fa-arrow-down',
                    label: 'pczm.menu.sendBack',
                    handler: () => reorderImages(this.layer, liveImages(), -1)
                }
            } : {};
            const single: any = this.layer.selection.length === 1 ? this.layer.selection[0] : null;
            const liveSingle = this._live(single ? [single] : []);
            const linkOptions = game.user.isGM && DocumentLinks.linkable(single) ? {
                linkDocument: {
                    icon: 'fa-link',
                    label: 'pczm.menu.linkDocument',
                    handler: () => this.layer.links.prompt(single)
                },
                ...(single.link ? {
                    unlinkDocument: {
                        icon: 'fa-link-slash',
                        label: 'pczm.menu.unlinkDocument',
                        handler: () => this.layer.links.setLink(liveSingle(), null)
                    }
                } : {})
            } : {};
            // A ring of lines (a town wall: one closed line, or several joined end to end): a zone with its
            // corners, laid under it for a fill and a name.
            const ring = ringOf(this.layer, this.layer.selection);
            const liveRing = this._live(ring?.lines ?? []);
            const wallOptions = ring ? {
                makeZone: {
                    icon: 'fa-fill-drip',
                    label: 'pczm.menu.makeZone',
                    handler: () => {
                        const live = ringOf(this.layer, liveRing());
                        if (live) zoneOfRing(this.layer, live);
                    }
                }
            } : {};
            // Zones whose names were placed with the adjust tool: back in the middle, as one edit.
            const placed = this.layer.selection.filter(o => o instanceof Zone && !!o.namePoint) as Zone[];
            const livePlaced = this._live(placed);
            const nameOptions = placed.length ? {
                centreName: {
                    icon: 'fa-crosshairs',
                    label: 'pczm.menu.centreName',
                    handler: () => {
                        const zones = livePlaced().filter(z => z.namePoint);
                        if (!zones.length) return;
                        zones.forEach(z => { z.namePoint = null; });
                        this.layer.registerHistory();
                        this.layer.redraw();
                    }
                }
            } : {};
            const options: Record<string, { icon: string, label: string, handler: () => any }> = {
                duplicate: {
                    icon: 'fa-clone',
                    label: 'pczm.menu.duplicate',
                    handler: () => { this.layer.duplicateSelection().catch((err: any) => console.error(err)); }
                },
                bringToFront: {
                    icon: 'fa-angles-up',
                    label: 'pczm.menu.bringToFront',
                    handler: () => reorderObjects(this.layer, this.layer.selection, "front")
                },
                sendToBack: {
                    icon: 'fa-angles-down',
                    label: 'pczm.menu.sendToBack',
                    handler: () => reorderObjects(this.layer, this.layer.selection, "back")
                },
                ...areaOptions,
                ...gridOptions,
                ...imageOptions,
                ...linkOptions,
                ...wallOptions,
                ...nameOptions,
                ...(game.user.isGM ? {
                    left: {
                        icon: 'fa-eye-slash',
                        label: this._actsNow(ToolHotkey.hide) ? withKey('pczm.menu.hide', 'hideObjects') : 'pczm.menu.hide',
                        handler: () => {
                            this.setRevealed(false, false);
                        }
                    },
                    right: {
                        icon: 'fa-eye',
                        label: this._actsNow(ToolHotkey.reveal) ? withKey('pczm.menu.reveal', 'revealObjects') : 'pczm.menu.reveal',
                        handler: () => {
                            this.setRevealed(true, false);
                        }
                    }
                } : {})
            };
            for (const option of Object.values(options)) option.handler = this._thenRefresh(option.handler);
            const menu = new ContextMenu(options, this._sliders(), lookOption(this.layer, this.layer.selection), colorOption(this.layer, this.layer.selection), this._zoneOption(single), fontOption(this.layer, this.layer.selection), arrowsOption(this.layer, this.layer.selection));
            menu.render({ force: true, position: { left: screenCoords.x, top: screenCoords.y } });
            this.menu = menu;
            this.menuAt = { x: screenCoords.x, y: screenCoords.y };
        }
    }

    /**
     * The menu's name and tag fields, for one zone selected. The zone is found again by its id at each
     * change, since another user's save rebuilds the map's objects.
     */
    _zoneOption(single: any): ZoneOption | undefined {
        if (!(single instanceof Zone)) return undefined;
        const id = single.id;
        const layer = this.layer;
        const live = () => layer.objects.find(o => o.id === id) as Zone | undefined;
        const edit = (change: (zone: Zone) => boolean): boolean => {
            const zone = live();
            if (!zone || !change(zone)) return false;
            layer.registerHistory();
            layer.redraw();
            // Its name's handle comes with the first name or tag, and goes with the last.
            this._refreshActiveTool();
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

    /** The menu's sliders for the selection; each step shows in another active tool's handles too. */
    _sliders(): SliderOption[] {
        const sliders = [this._sizeOption(), this._nameSizeOption(), this._scaleOption(), this._objectOpacityOption(), this._opacityOption(), this._rotationOption()].filter(o => o);
        for (const slider of sliders) {
            slider.input = this._thenRefresh(slider.input);
        }
        return sliders;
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

    /**
     * The menu's size slider, for a selection with symbols, waypoints or labels. Sliding redraws the
     * map at each step; the edit is recorded once, when the slider is let go or the menu closes.
     */
    _sizeOption(): SliderOption | undefined {
        const sized = this.layer.selection.filter(o => o.sizeRange);
        if (!sized.length) return undefined;
        const live = this._live(sized);
        const min = Math.min(...sized.map(o => o.sizeRange[0]));
        const max = Math.max(...sized.map(o => o.sizeRange[1]));
        let dirty = false;
        return {
            name: 'size',
            label: this._sizeLabel('pczm.menu.size'),
            icon: 'fa-up-right-and-down-left-from-center',
            min, max, step: 0.25,
            reset: 1,
            long: max > 4,
            // Read when the menu is drawn, so a menu shown again (a zone's, after a change) keeps the thumb where it was slid.
            get value() { return (live()[0] as any)?.size ?? 1; },
            input: (size: number) => {
                if (resizeObjects(this.layer, live(), () => size)) {
                    dirty = true;
                    this.layer.redraw();
                }
            },
            commit: () => {
                if (!dirty) return;
                dirty = false;
                this.layer.registerHistory();
            }
        };
    }

    /**
     * The menu's slider for the size of zones' names, with their tags: apart from Area size, which
     * scales the zone itself. Recorded once, like the size slider.
     */
    _nameSizeOption(): SliderOption | undefined {
        const zones = this.layer.selection.filter(o => o instanceof Zone) as Zone[];
        if (!zones.length) return undefined;
        const live = this._live(zones);
        const [min, max] = Text.SizeRange;
        let dirty = false;
        return {
            name: 'nameSize',
            label: 'pczm.menu.nameSize',
            icon: 'fa-text-height',
            min, max, step: 0.25,
            reset: 1,
            long: true,
            get value() { return live()[0]?.nameSize ?? 1; },
            input: (value: number) => {
                const size = Zone.clampNameSize(value);
                const changed = live().filter(z => z.nameSize !== size);
                if (!changed.length) return;
                changed.forEach(z => { z.nameSize = size; });
                dirty = true;
                this.layer.redraw();
            },
            commit: () => {
                if (!dirty) return;
                dirty = false;
                this.layer.registerHistory();
            }
        };
    }

    /**
     * The menu's size slider for areas, which have no size of their own: it scales each selected area
     * around its middle, from how it was when the menu opened (1, and a double-click, put it back).
     * Recorded once, like the size slider.
     */
    _scaleOption(): SliderOption | undefined {
        const areas = this.layer.selection.filter(o => o instanceof Area && !o.isGrid) as Area[];
        if (!areas.length) return undefined;
        const live = this._live(areas);
        const start = new Map(areas.map(a => [a.id, a.points.map(pt => [...pt] as Vec2)]));
        let factor = 1;
        let dirty = false;
        return {
            name: 'scale',
            label: this._sizeLabel('pczm.menu.scale'),
            icon: 'fa-draw-polygon',
            min: 0.25, max: 4, step: 0.05,
            reset: 1,
            get value() { return factor; },
            input: (f: number) => {
                if (!Number.isFinite(f) || f <= 0 || f === factor) return;
                factor = f;
                for (const a of live()) {
                    const from = start.get(a.id);
                    if (from) a.scale(f, from);
                }
                dirty = true;
                this.layer.redraw();
            },
            commit: () => {
                if (!dirty) return;
                dirty = false;
                this.layer.registerHistory();
            }
        };
    }

    /**
     * The menu's opacity slider, for a selection with symbols, waypoints, lines, labels or images: how
     * opaque each is drawn, full saved as null (a double-click puts them all back to full). Areas keep
     * their own fill slider. Recorded once, like the size slider. The objects are found again by their
     * ids at each move, since another user's save rebuilds the map's objects.
     */
    _objectOpacityOption(): SliderOption | undefined {
        const objects = this.layer.selection.filter(o => o.opacityable);
        if (!objects.length) return undefined;
        const ids = new Set(objects.map(o => o.id));
        const live = () => this.layer.objects.filter(o => ids.has(o.id) && o.opacityable);
        let dirty = false;
        return {
            name: 'objectOpacity',
            label: 'pczm.menu.objectOpacity',
            icon: 'fa-circle-half-stroke',
            min: 0.05, max: 1, step: 0.05,
            reset: 1,
            get value() { return live()[0]?.opacity ?? 1; },
            input: (value: number) => {
                const next = ObjectType.opacityOf(value);
                let changed = false;
                for (const o of live()) {
                    if (o.opacity === next) continue;
                    o.opacity = next;
                    changed = true;
                }
                if (!changed) return;
                dirty = true;
                this.layer.redraw();
            },
            commit: () => {
                if (!dirty) return;
                dirty = false;
                this.layer.registerHistory();
            }
        };
    }

    /**
     * The menu's fill opacity slider, for a selection with areas. A value that is an area's pattern's
     * own opacity is saved as null, so the area follows its pattern; a double-click puts every selected
     * area back to its pattern's. Recorded once, like the size slider.
     */
    _opacityOption(): SliderOption | undefined {
        const areas = this.layer.selection.filter(o => o instanceof Area) as Area[];
        if (!areas.length) return undefined;
        const live = this._live(areas);
        const reset = Area.patternOpacity(areas[0].pattern);
        let dirty = false;
        return {
            name: 'opacity',
            label: 'pczm.menu.opacity',
            icon: 'fa-droplet',
            min: 0.05, max: 1, step: 0.05,
            reset,
            get value() { return live()[0]?.fillOpacity ?? reset; },
            input: (value: number) => {
                const v = Area.clampOpacity(value);
                let changed = false;
                for (const a of live()) {
                    const next = v === null || v === Area.patternOpacity(a.pattern) ? null : v;
                    if (a.opacity === next) continue;
                    a.opacity = next;
                    changed = true;
                }
                if (!changed) return;
                dirty = true;
                this.layer.redraw();
            },
            commit: () => {
                if (!dirty) return;
                dirty = false;
                this.layer.registerHistory();
            }
        };
    }

    /**
     * The menu's rotation slider, for a selection with labels: degrees on top of a line's direction.
     * Recorded once, like the size slider.
     */
    _rotationOption(): SliderOption | undefined {
        const labels = this.layer.selection.filter(o => o instanceof Text) as Text[];
        if (!labels.length) return undefined;
        const live = this._live(labels);
        let dirty = false;
        return {
            name: 'rotation',
            label: 'pczm.menu.rotation',
            icon: 'fa-rotate',
            min: -180, max: 180, step: 1,
            reset: 0,
            get value() { return live()[0]?.rotation ?? 0; },
            input: (degrees: number) => {
                const r = Text.clampRotation(degrees);
                const changed = live().filter(t => t.rotation !== r);
                if (!changed.length) return;
                changed.forEach(t => { t.rotation = r; });
                dirty = true;
                this.layer.redraw();
            },
            commit: () => {
                if (!dirty) return;
                dirty = false;
                this.layer.registerHistory();
            }
        };
    }

    onDragLeftStart(event: any): void {
        const pt: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const objects = pickable(this.layer).filter(obj => obj.testSelection(pt));
        objects.sort(pickOrder);
        const target = objects[0];
        const selection = this.layer.selection;
        const selected = selection.includes(target);
        
        this.dragOperation = (!objects.length || !selected) ? DragOperation.select : DragOperation.move;

        if (this.dragOperation === DragOperation.move) {
            if (MapAccess.refusePaused()) return this.layer.cancelDrag();
            this.adjustmentPoints = this._movePoints(selection);
        }
    }

    /**
     * The points a move of the selection takes along: its own, and the other objects' points on
     * them, unless linking is off (then those are unlinked, and stay).
     */
    _movePoints(selection: ObjectType[]): AdjustmentPoint[] {
        const pts = selection.flatMap(obj => obj.getMovePoints());
        // Matched against the selection's own points: a grid shape's anchor stands for it, and is no point
        // another object can be on.
        const own = selection.flatMap(obj => obj.getSelectPoints());
        const otherPts = this.layer.objects
            .filter(obj => !selection.includes(obj) && (game.user.isGM || obj.isRevealed))
            .flatMap(obj => obj.getSelectPoints())
            .filter(candidate => own.find(pt => eq2(pt.original, candidate.original)));
        if (this.layer.adjustLinked) {
            pts.push(...otherPts);
        } else {
            otherPts
                .filter(pt => pt.isConstrained)
                .forEach(pt => pt.object.setAdjustmentPoint(pt.index, new ConstrainedPoint(pt.object.pointType, pt.original), false));
        }
        return pts;
    }

    /**
     * Move the selection by a few pixels (the arrow keys), as a drag would, linked objects following.
     * A burst of presses is saved once, when they stop. Whether there was a selection to move.
     */
    nudge(d: Vec2): boolean {
        const selection = this.layer.selection;
        // Not during a drag, this tool's or another's: the drag holds the points it moves, and the
        // nudge's record, made 400 ms later, would fall in the middle of it.
        if (!selection.length || this.dragOperation !== undefined || this.layer.interactionData?.isDragging) return false;
        // Not while a shape is drawn corner by corner: the arrows would move the area before it.
        const active = this.layer.tools[game.activeTool];
        if ((active as { drafting?: boolean } | undefined)?.drafting) return false;
        if (MapAccess.refusePaused()) return true;
        // A grid shape moves a whole cell, in the arrow's direction.
        this.adjustmentPoints = this._movePoints(selection.filter(o => !o.isGrid));
        moveBy(this.affectedAdjustmentPoints, d, true);
        this.adjustmentPoints = undefined;
        selection.filter(o => o.isGrid).forEach(o => (o as GridArea | GridZone).nudgeCells(d));
        this.layer.redraw();
        // The active tool's handles (the zone tool's corners, the adjust tool's points) move too: left
        // where they were, a press on one missed the corner, and drew a new area instead.
        if (active && active !== this) active.stateInvalidated();
        this.layer.recordSoon();
        return true;
    }

    onDragLeftMove(event: any): void {
        const pt1: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const pt2: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        const d = sub2(pt2, pt1);

        if (this.dragOperation === DragOperation.select) {
            this.layer.clearPreview();

            this.drawBoxOutline(pt1, d);
        } else {
            moveBy(this.affectedAdjustmentPoints, d, false);
            this.layer.redraw(false);
        }
    }

    async onDragLeftDrop(event: any) {
        const pt1: Vec2 = [event.interactionData.origin.x, event.interactionData.origin.y];
        const pt2: Vec2 = [event.interactionData.destination.x, event.interactionData.destination.y];
        const d = sub2(pt2, pt1);
        // The drag's state is let go before the save's round trip, not after it: a drag begun in the
        // meantime set its own, which this drop then cleared halfway through (a box selection then
        // moved this drag's points by the box's size).
        const operation = this.dragOperation;
        const points = operation === DragOperation.select ? [] : this.affectedAdjustmentPoints;
        this.dragOperation = undefined;
        this.adjustmentPoints = undefined;

        if (operation === DragOperation.select) {
            this.layer.clearPreview();

            this._updateSelection(event.shiftKey, pt1, pt2);
        } else {
            moveBy(points, d, true);
            await this.layer.registerHistory();
            this.layer.redraw();
        }
    }

    /** A drag cancelled (a tool change, a release off the canvas): the arrow keys nudge again. */
    onDragLeftCancel(): void {
        this.dragOperation = undefined;
        this.adjustmentPoints = undefined;
    }

    /**
     * Reveal the selection to players (on) or hide it (off). From the menu (always false) only the
     * objects that change are set, and nothing is recorded or redrawn when none does; the R and H
     * keys (always true) set every selected object and call registerHistory either way.
     */
    setRevealed(on: boolean, always: boolean) {
        if (!game.user.isGM) return;
        const sel = this.layer.selection;
        const objs = always ? sel : sel.filter(o => !!o.isRevealed !== on);
        if (!always && !objs.length) return;
        objs.forEach(obj => { obj.isRevealed = on; });
        this.layer.registerHistory();
        this.layer.redraw();
    }

    actsOn(key: ToolHotkey): boolean {
        return [ToolHotkey.reveal, ToolHotkey.hide, ToolHotkey.reverse, ToolHotkey.grow, ToolHotkey.shrink].includes(key);
    }

    hotkeyPressed(key: ToolHotkey): void {
        if (key === ToolHotkey.reveal) this.setRevealed(true, true);
        if (key === ToolHotkey.hide) this.setRevealed(false, true);
        if (key === ToolHotkey.grow) stepSizes(this.layer, 0.5);
        if (key === ToolHotkey.shrink) stepSizes(this.layer, -0.5);
        if (key === ToolHotkey.reverse) {
            this.layer.selection.filter(obj => obj instanceof Waypoint).forEach(wp => wp.reverseDirection());
            this.layer.registerHistory();
            this.layer.redraw();
        }
    }

    get affectedAdjustmentPoints(): AdjustmentPoint[] {
        return affectedPoints(this.adjustmentPoints, this.layer.adjustLinked);
    }
}
