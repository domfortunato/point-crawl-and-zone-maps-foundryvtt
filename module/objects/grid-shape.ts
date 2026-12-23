import type { ConstrainedPoint } from "../classes/constrained-point.js";
import type { ObjectDrawLayers, ObjectIdMapping, PointMover } from "../classes/object.js";
import { AdjustmentPoint, NAME_HANDLE, PointType, Vec2 } from "../dto.js";
import { Cell, CellGeometry, GridSnapshot, cellAt, centreOf, normalizeCells, readSnapshot, resampleCells, sameGrid, snapshotOf, translateCells } from "../helpers/grid-cells.js";
import { Area, AreaData } from "./area.js";
import { Zone } from "./zone.js";

export interface GridShapeData extends AreaData {
    /** Its cells, as [i, j] grid offsets, row by row, each once. */
    cells: Cell[];
    /** The grid they were painted on. */
    grid: GridSnapshot;
    /** "cells": a line around every cell; null: along the outer border only. */
    outline?: "cells" | null;
}

/** The outline a grid area or zone is drawn with: around every cell, or (null) along the outer border. */
export type GridOutline = "cells" | null;

const FALLBACK: GridSnapshot = { type: 1, size: 100 };

type AreaClass = new (...args: any[]) => Area;

/** A point moved as a rigid move of cells moves them: by the step from one cell's centre to another's. */
function shiftedBy(pt: Vec2, s: GridSnapshot, from: Cell, to: Cell): Vec2 {
    const a = centreOf(s, from), b = centreOf(s, to);
    return [pt[0] + b[0] - a[0], pt[1] + b[1] - a[1]];
}

/**
 * An area or zone made of cells of a grid instead of a polygon: painted cell by cell with the area and
 * zone tools' Grid toggle on. It keeps the grid it was painted on, so it stays on its cells when the
 * Scene's grid changes, until "Fit to the scene's grid" moves it onto the new one. It moves by whole
 * cells, has no corners to adjust and no scale, and is drawn from its cells' outline: the outer border,
 * or every cell's.
 */
export function withCells<TBase extends AreaClass>(Base: TBase) {
    return class GridShape extends Base {
        cells: Cell[] = [];
        grid: GridSnapshot = FALLBACK;
        outline: GridOutline = null;
        _geometry: CellGeometry | undefined;
        /** How far a drag in progress has taken it, drawn moved without changing its cells; null when none. */
        _dragOffset: Vec2 | null = null;
        /** Drawn this redraw (the layer's display cache owns them), or undefined when not drawn. */
        border: any;
        fill: any;

        /** The shape a set of cells makes on a grid (an exported helper, for packages and probes). */
        static geometry(cells: Cell[], snapshot: GridSnapshot): CellGeometry {
            return new CellGeometry(normalizeCells(cells) ?? [], readSnapshot(snapshot) ?? FALLBACK);
        }

        /**
         * Its saved data moved (a paste, a Scene padding change): rigidly, by whole cells, so that its first
         * cell goes to the cell its centre moves into. The corners of its bounds go through `move` too, for a
         * caller that measures what it moves.
         */
        static moveData(data: any, move: PointMover): any {
            const s = readSnapshot(data?.grid), cells = normalizeCells(data?.cells);
            if (!s || !cells?.length) return data;
            const b = new CellGeometry(cells, s).bounds;
            move([b.x, b.y]);
            move([b.x + b.width, b.y + b.height]);
            const to = cellAt(s, move(centreOf(s, cells[0])));
            const np = Zone.readPoint(data?.namePoint);
            const moved = { ...data, cells: translateCells(cells, s, cells[0], to) };
            return np ? { ...moved, namePoint: shiftedBy(np, s, cells[0], to) } : moved;
        }

        /**
         * Its saved data put on grid s1, covering the ground it covered once the map has moved by `move`
         * (whose inverse is `unmap`): a Scene resized with autoReposition, or "Fit to the scene's grid".
         * Never empty: at least the cell its first cell's centre moves into. Null when s1 would need more
         * than MAX_CELLS cells: the caller leaves it on its own grid.
         */
        static resampleData(data: any, s1: GridSnapshot, move: PointMover = pt => pt, unmap: PointMover = pt => pt): any | null {
            const s0 = readSnapshot(data?.grid), cells = normalizeCells(data?.cells);
            if (!s0 || !cells?.length) return data;
            const next = resampleCells(cells, s0, s1, move, unmap);
            if (!next) return null;
            const np = Zone.readPoint(data?.namePoint);
            const out = { ...data, grid: { type: s1.type, size: s1.size }, cells: next.length ? next : [cellAt(s1, move(centreOf(s0, cells[0])))] };
            return np ? { ...out, namePoint: move(np) } : out;
        }

        get isGrid(): boolean {
            return true;
        }

        get hasShape(): boolean {
            return this.cells.length > 0;
        }

        /** Its cells' shape, worked out again only when its cells or grid change. */
        get geometry(): CellGeometry {
            const g = this._geometry;
            if (!g || g.cells !== this.cells || !sameGrid(g.snapshot, this.grid)) this._geometry = new CellGeometry(this.cells, this.grid);
            return this._geometry!;
        }

        /** Give it these cells (kept sorted, each once), on its grid or another. */
        setCells(cells: Cell[], grid?: GridSnapshot) {
            this.cells = normalizeCells(cells) ?? [];
            if (grid) this.grid = { type: grid.type, size: grid.size };
        }

        deserialize(data: any, objectMap: ObjectIdMapping) {
            super.deserialize(data, objectMap);
            this.points = [];
            this.grid = readSnapshot(data.grid) ?? snapshotOf(canvas?.grid) ?? FALLBACK;
            this.cells = normalizeCells(data.cells) ?? [];
            this.outline = data.outline === "cells" ? "cells" : null;
            // Cells, never an ellipse.
            this.ellipse = false;
        }

        get serialized(): any {
            const { points, ellipse, ...rest } = super.serialized as any;
            return {
                ...rest,
                cells: this.cells.map(c => [c[0], c[1]]),
                grid: { type: this.grid.type, size: this.grid.size },
                outline: this.outline
            };
        }

        /** No scale: cells stay cells (the size slider and ] and [ leave it). */
        scale(factor: number, from?: Vec2[]) {}

        get _polygon(): any {
            return new PIXI.Polygon();
        }

        /** Its anchor: the centre of its first cell, where it is now. */
        get anchor(): Vec2 {
            return centreOf(this.grid, this.cells[0]);
        }

        /** Where a zone's name goes, moved with a drag in progress. */
        get pole(): { point: Vec2, distance: number } {
            const p = this.geometry.pole();
            const o = this._dragOffset;
            return o ? { point: [p.point[0] + o[0], p.point[1] + o[1]], distance: p.distance } : p;
        }

        /** Where a zone's name is drawn now: where it was placed, moved with a drag in progress, or the middle. */
        get namePlace(): Vec2 {
            const np: Vec2 | null = (this as any).namePoint ?? null;
            if (!np) return this.pole.point;
            const o = this._dragOffset;
            return o ? [np[0] + o[0], np[1] + o[1]] : np;
        }

        /** Its cells stay where they are until a drag is dropped, while its name moves along: looked up without the drag. */
        get _nameInside(): boolean {
            const [x, y] = this.namePlace, [ox, oy] = this._dragOffset ?? [0, 0];
            return this.testSelection([x - ox, y - oy]);
        }

        /** A grid zone's placed name moved as its cells move, from one cell to another. */
        _shiftName(from: Cell, to: Cell) {
            const np: Vec2 | null = (this as any).namePoint ?? null;
            if (np) (this as any).namePoint = shiftedBy(np, this.grid, from, to);
        }

        testSelection(pt1: Vec2, pt2?: Vec2): boolean {
            if (!this.cells.length) return false;
            return pt2 ? this.geometry.intersectsBox(pt1, pt2) : this.geometry.contains(pt1);
        }

        lineHitTest(point: Vec2): [number, number] {
            return undefined;
        }

        /** No corners to adjust. */
        getAdjustmentPoints(): AdjustmentPoint[] {
            return [];
        }

        /** A move takes it by its anchor. */
        getMovePoints(): AdjustmentPoint[] {
            return this.cells.length ? [new AdjustmentPoint(PointType.line, this, 0, this.anchor, false)] : [];
        }

        /**
         * Its anchor dragged to a point: during the drag it is drawn moved by the drag; at the drop it
         * moves by whole cells, its first cell to the cell the point is in.
         */
        setAdjustmentPoint(index: number, point: ConstrainedPoint, isFinal: boolean): boolean {
            // A grid zone's name, dragged with the adjust tool: placed where it is dropped, as on any zone.
            if (index === NAME_HANDLE) return super.setAdjustmentPoint(index, point, isFinal);
            if (!this.cells.length) return false;
            const anchor = this.anchor;
            if (!isFinal) {
                this._dragOffset = [point.point[0] - anchor[0], point.point[1] - anchor[1]];
                return true;
            }
            this._dragOffset = null;
            const from = this.cells[0], to = cellAt(this.grid, point.point);
            this.setCells(translateCells(this.cells, this.grid, from, to));
            this._shiftName(from, to);
            return true;
        }

        /** Move one cell in a direction (the arrow keys): its first cell one row or column over, the rest with it. */
        nudgeCells(d: Vec2): boolean {
            const di = Math.sign(d[1]), dj = Math.sign(d[0]);
            const from = this.cells[0];
            if (!from || (!di && !dj)) return false;
            const to: Cell = [from[0] + di, from[1] + dj];
            this.setCells(translateCells(this.cells, this.grid, from, to));
            this._shiftName(from, to);
            return true;
        }

        removeVertex(index: number) {}
        addVertex(index: number, t: number) {}

        undraw() {
            super.undraw();
            this.border = undefined;
            this.fill = undefined;
        }

        draw(layers: ObjectDrawLayers) {
            this.border = undefined;
            this.fill = undefined;
            super.draw(layers);
        }

        /**
         * Its fill, a mesh of its cells' triangles with the pattern laid across them in map space (seamless
         * from cell to cell), and its outline in white tinted to its color: both kept across redraws until
         * its cells, pattern or outline change.
         */
        drawShape(layers: ObjectDrawLayers) {
            const target = this.over ? (layers.overAreas ?? layers.areas) : layers.areas;
            const geo = this.geometry;
            const [ox, oy] = this._dragOffset ?? [0, 0];
            const texture = canvas.pczm.renderer.patternTextures[this.pattern]?.icon;
            if (texture) {
                const mesh = canvas.pczm.renderer.cachedDisplay(`${this.id}:fill`, `${geo.serial}:${this.pattern}:${texture.width}`, () => {
                    const { positions, indices } = geo.fill;
                    const uvs = new Float32Array(positions.length);
                    for (let i = 0; i < positions.length; i++) uvs[i] = positions[i] / texture.width;
                    const geometry = new PIXI.Geometry()
                        .addAttribute("aVertexPosition", positions, 2)
                        .addAttribute("aTextureCoord", uvs, 2)
                        .addIndex(indices);
                    return new PIXI.Mesh(geometry, Area.fillShader(texture), undefined, PIXI.DRAW_MODES.TRIANGLES);
                });
                mesh.shader.uniforms.tintColor = this._currentColor;
                mesh.shader.uniforms.fillAlpha = this.fillAlpha;
                mesh.position.set(ox, oy);
                target?.addChild(mesh);
                this.fill = mesh;
            }
            const lineWidth = CONFIG.pczm.patterns[this.pattern]?.lineWidth ?? 4;
            const gfx = canvas.pczm.renderer.cachedDisplay(`${this.id}:border`, `${geo.serial}:${lineWidth}:${this.outline}`, () => {
                const g = new PIXI.Graphics().lineStyle(lineWidth, 0xffffff);
                for (const ring of geo.rings) g.drawPolygon(ring.flat());
                if (this.outline === "cells") {
                    for (const line of geo.interior) {
                        g.moveTo(...line[0]);
                        for (const pt of line.slice(1)) g.lineTo(...pt);
                    }
                }
                return g;
            });
            gfx.tint = this._currentColorHex;
            gfx.position.set(ox, oy);
            this._fadeWhole(gfx, 0.2, layers);
            target?.addChild(gfx);
            this.border = gfx;
        }
    };
}

/** An area painted on the grid. */
export class GridArea extends withCells(Area) {
    static type = "gridArea"
}

/** A zone painted on the grid: an area of cells with a name and tags. */
export class GridZone extends withCells(Zone) {
    static type = "gridZone"
}

/** Whether an object is a grid area or zone. */
export function isGridShape(o: any): o is GridArea | GridZone {
    return !!o?.isGrid;
}
