import type { Vec2 } from "../dto.js";
import { Cell, CellGeometry, GridSnapshot, MAX_CELLS, cellAt, cellKey, gridFor, sameGrid, snapshotOf } from "../helpers/grid-cells.js";
import type { GridArea, GridZone } from "../objects/grid-shape.js";
import type { DrawAreaTool } from "./draw-area.js";

/** How many cells a stroke's preview draws one by one; past that, its outline only. */
const PREVIEW_CELLS = 1500;

/**
 * The area and zone tools with their Grid toggle on: a stroke paints the cells of the Scene's grid it
 * crosses, into the grid area or zone selected (of the tool's kind), or into a new one; with Alt held or
 * the Eraser on it erases them, and erasing the last cell deletes the object. A click on another grid
 * object of the tool's kind selects it; a click elsewhere paints (or erases) one cell. A drag with Shift
 * paints a box of cells. Each stroke is one edit; its preview is drawn while it goes, and nothing changes
 * until the drop, so a stroke cut short leaves the map as it was.
 */
export class GridBrush {
    stroke: { cells: Map<string, Cell>, erase: boolean, start: Cell, last: Cell, box: boolean } | null = null;

    constructor(public tool: DrawAreaTool) {}

    get layer() {
        return this.tool.layer;
    }

    /** The Scene's grid, or null when it has none. */
    get snapshot(): GridSnapshot | null {
        return snapshotOf(canvas.grid);
    }

    /** The grid area or zone strokes paint into: the one selected, alone, when it is of the tool's kind. */
    target(): GridArea | GridZone | undefined {
        const sel = this.layer.selection;
        const o: any = sel.length === 1 ? sel[0] : undefined;
        return o && o.constructor === this.tool.gridClass ? o : undefined;
    }

    clear() {
        this.stroke = null;
        this.layer.clearPreview();
    }

    _point(event: any, which: "origin" | "destination" = "origin"): Vec2 {
        const p = event.interactionData[which];
        return [p.x, p.y];
    }

    _erasing(event: any): boolean {
        // As the pointer event has it: Foundry's key state keeps Alt down after Alt+Tab to another window.
        return this.tool.eraser || !!event?.altKey;
    }

    /** The topmost grid area or zone of the tool's kind under a point. */
    _hit(pt: Vec2): GridArea | GridZone | undefined {
        const list = this.layer.pickable.filter(o => (o.constructor as any) === this.tool.gridClass && o.testSelection(pt));
        return list[list.length - 1] as any;
    }

    _select(o: GridArea | GridZone) {
        this.layer.setSelection(o);
        this.tool.activePattern = o.pattern;
        this.tool.outline = o.outline;
        this.tool._updateOptionsElement();
        this.layer.clearPreview();
    }

    /** The cell under the pointer, outlined. */
    onMouseMove(event: any, point: any) {
        if (this.stroke) return;
        const s = this.snapshot;
        if (s) this._preview(s, [cellAt(s, [point.x, point.y])], false, true);
    }

    async onClickLeft(event: any) {
        const s = this.snapshot;
        if (!s) return;
        const pt = this._point(event);
        const hit = this._hit(pt);
        if (hit && hit !== this.target()) {
            this._select(hit);
            return;
        }
        await this.apply([cellAt(s, pt)], this._erasing(event));
    }

    onDragLeftStart(event: any) {
        const s = this.snapshot;
        if (!s) return;
        const c = cellAt(s, this._point(event));
        this.stroke = { cells: new Map([[cellKey(c[0], c[1]), c]]), erase: this._erasing(event), start: c, last: c, box: !!event?.shiftKey };
        this._preview(s, [c], this.stroke.erase);
    }

    onDragLeftMove(event: any) {
        const s = this.snapshot, st = this.stroke;
        if (!s || !st) return;
        const c = cellAt(s, this._point(event, "destination"));
        if (st.box) {
            st.cells = new Map();
            const [i0, i1] = [Math.min(st.start[0], c[0]), Math.max(st.start[0], c[0])];
            const [j0, j1] = [Math.min(st.start[1], c[1]), Math.max(st.start[1], c[1])];
            const target = this.target();
            if (st.erase && target) {
                // Erasing: the target's cells inside the box, however big it is.
                for (const [i, j] of target.cells) if (i >= i0 && i <= i1 && j >= j0 && j <= j1) st.cells.set(cellKey(i, j), [i, j]);
            } else {
                // Painting: one cell past the cap is enough for apply() to refuse it with the notice.
                for (let i = i0; i <= i1 && st.cells.size <= MAX_CELLS; i++) {
                    for (let j = j0; j <= j1 && st.cells.size <= MAX_CELLS; j++) st.cells.set(cellKey(i, j), [i, j]);
                }
            }
        } else if (c[0] !== st.last[0] || c[1] !== st.last[1]) {
            // Every cell on the way from the last one, so a quick drag leaves no gaps.
            for (const o of gridFor(s).getDirectPath([{ i: st.last[0], j: st.last[1] }, { i: c[0], j: c[1] }])) {
                st.cells.set(cellKey(o.i, o.j), [o.i, o.j]);
            }
        }
        st.last = c;
        this._preview(s, [...st.cells.values()], st.erase);
    }

    async onDragLeftDrop(event: any) {
        const st = this.stroke;
        if (!st) return;
        this.onDragLeftMove(event);
        this.stroke = null;
        this.layer.clearPreview();
        await this.apply([...st.cells.values()], st.erase);
    }

    onDragLeftCancel() {
        this.clear();
    }

    /** Delete deletes the grid area or zone strokes paint into. */
    onDeleteKey() {
        const target = this.target();
        if (target) this.layer.deleteObjects(target);
    }

    /** Paint (or erase) cells, as one edit. */
    async apply(cells: Cell[], erase: boolean) {
        const s = this.snapshot;
        if (!s || !cells.length) return;
        const target = this.target();
        if (target && !sameGrid(target.grid, s)) {
            ui.notifications.warn("pczm.grid.otherGrid", { localize: true });
            return;
        }
        if (erase) {
            if (!target) return;
            const gone = new Set(cells.map(c => cellKey(c[0], c[1])));
            const next = target.cells.filter(c => !gone.has(cellKey(c[0], c[1])));
            if (next.length === target.cells.length) return;
            if (!next.length) {
                this.layer.deleteObjects(target);
                return;
            }
            target.setCells(next);
            await this.layer.registerHistory();
            this.layer.redraw();
            return;
        }
        const have = new Set((target?.cells ?? []).map(c => cellKey(c[0], c[1])));
        const add = cells.filter(c => !have.has(cellKey(c[0], c[1])));
        if (!add.length) return;
        if (have.size + add.length > MAX_CELLS) {
            ui.notifications.warn("pczm.grid.tooMany", { localize: true, format: { max: String(MAX_CELLS) } });
            return;
        }
        if (target) {
            target.setCells([...target.cells, ...add]);
            await this.layer.registerHistory();
            this.layer.redraw();
            return;
        }
        // A new one: the zone tool asks its name first.
        const scene = canvas.scene;
        const shape = await this.tool.createGridShape();
        if (!shape || scene !== canvas.scene) return;
        shape.points = [];
        shape.setCells(add, s);
        shape.pattern = this.tool.activePattern;
        shape.outline = this.tool.outline;
        this.layer.addObject(shape);
        this.layer.setSelection(shape);
    }

    /** Cells drawn over the map: the cell under the pointer (hover), or a stroke's, to paint or to erase. */
    _preview(s: GridSnapshot, cells: Cell[], erase: boolean, hover = false) {
        this.layer.clearPreview();
        const g = gridFor(s);
        const color = erase ? 0xd04040 : canvas.pczm._selectionColorHex;
        const width = Math.max(2, 2 / (canvas.stage.scale.x || 1));
        const gfx = new PIXI.Graphics();
        if (cells.length > PREVIEW_CELLS) {
            gfx.lineStyle(width * 2, color, 1);
            for (const ring of new CellGeometry(cells, s).rings) gfx.drawPolygon(ring.flat());
        } else {
            for (const [i, j] of cells) {
                const pts = g.getVertices({ i, j }).flatMap((v: any) => [v.x, v.y]);
                if (!hover) gfx.beginFill(color, 0.3);
                gfx.lineStyle(width, hover ? 0xffffff : color, hover ? 0.8 : 1).drawPolygon(pts);
                if (!hover) gfx.endFill();
            }
        }
        this.layer.preview.addChild(gfx);
    }
}
