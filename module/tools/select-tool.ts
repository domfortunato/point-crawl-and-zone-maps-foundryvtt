import { lookOption } from "../classes/looks.js";
import { arrowsOption } from "../classes/arrows.js";
import { colorOption } from "../classes/colors.js";
import { fontOption } from "../classes/fonts.js";
import { ObjectType } from "../classes/object.js";
import { MapAccess } from "../classes/access.js";
import { Tool, ToolHotkey } from "../classes/tool.js";
import { AdjustmentPoint, Vec2 } from "../dto.js";
import { eq2, sub2 } from "../helpers/utils.js";
import { ContextMenu } from "../apps/context-menu.js";
import { ConstrainedPoint } from "../classes/constrained-point.js";
import { Waypoint } from "../objects/waypoint.js";
import { DrawTextTool } from "./draw-text.js";
import { MapImage } from "../objects/image.js";
import type { GridArea, GridZone } from "../objects/grid-shape.js";
import { stepSizes } from "../classes/arrange.js";
import { DragOperation, affectedPoints, boxOf, moveBy } from "./linked-move.js";
import { pickable } from "../classes/groups.js";
import { MenuContent } from "../classes/menu-content.js";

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

    /** The right-click menu, in any tool (Tool.onClickRight): for the object under the pointer, or the selection. */
    openMenu(event: any): void {
        const { x, y } = event.interactionData.origin;
        this._selectForMenu([x, y]);
        if (!this.layer.selection.length || MapAccess.refusePaused()) return;
        this.closeMenu();
        const screenCoords = this.layer.worldTransform.apply({ x, y });
        const content = new MenuContent(this);
        const menu = new ContextMenu(content.buttons(), content.sliders(), lookOption(this.layer, this.layer.selection), colorOption(this.layer, this.layer.selection), content.zoneOption(), fontOption(this.layer, this.layer.selection), arrowsOption(this.layer, this.layer.selection));
        menu.render({ force: true, position: { left: screenCoords.x, top: screenCoords.y } });
        this.menu = menu;
        this.menuAt = { x: screenCoords.x, y: screenCoords.y };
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
        this.layer.commitEdit();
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
            this.layer.commitEdit();
        }
    }

    get affectedAdjustmentPoints(): AdjustmentPoint[] {
        return affectedPoints(this.adjustmentPoints, this.layer.adjustLinked);
    }
}
