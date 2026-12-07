import type { Vec2 } from "../dto.js";

/*
 * Cells of a Scene's grid, and the shape a set of them makes: its outline, the edges between its cells,
 * the triangles that fill it, and where a name fits. Needs no canvas: a grid is made from a snapshot of
 * the grid the cells were painted on ({ type, size }), so a Scene's map is worked out whether it is
 * viewed or not, and cells painted on one grid stay where they were when the Scene's grid changes.
 */

/** A cell, as Foundry's grid offsets: [i, j], the row and the column. */
export type Cell = [number, number];

/** The grid a set of cells was painted on: a Foundry grid type, 1 (square) to 5 (the four hex grids), and its size in pixels. */
export interface GridSnapshot {
    type: number;
    size: number;
}

/** The most cells a grid area or zone may have. */
export const MAX_CELLS = 10000;
/**
 * The most cells of a new grid one resample looks at: well over what MAX_CELLS cells of any shape need
 * (each cell's corners bound the cells looked at for it), so only a saved cell far too big for its grid
 * reaches it, as it would otherwise freeze the client working through it.
 */
const MAX_VISITS = MAX_CELLS * 8;

/** The snapshot of a grid (a Scene's, or the canvas's), or null when it is gridless or unreadable. */
export function snapshotOf(grid: any): GridSnapshot | null {
    return readSnapshot({ type: grid?.type, size: grid?.size });
}

/** A saved snapshot, or null when it is not one: a type 1 to 5 and a size above 0. */
export function readSnapshot(value: any): GridSnapshot | null {
    const type = Number(value?.type), size = Number(value?.size);
    if (!Number.isInteger(type) || type < 1 || type > 5 || !Number.isFinite(size) || size <= 0) return null;
    return { type, size };
}

export function sameGrid(a: GridSnapshot | null | undefined, b: GridSnapshot | null | undefined): boolean {
    return !!a && !!b && a.type === b.type && a.size === b.size;
}

const grids = new Map<string, any>();

/**
 * Foundry's grid for a snapshot, made once. A square grid without diagonals, so a path across it steps
 * from a cell to one that shares an edge with it.
 */
export function gridFor(s: GridSnapshot): any {
    const key = `${s.type}:${s.size}`;
    let g = grids.get(key);
    if (!g) {
        g = s.type === 1
            ? new foundry.grid.SquareGrid({ size: s.size, diagonals: CONST.GRID_DIAGONALS.ILLEGAL })
            : new foundry.grid.HexagonalGrid({ size: s.size, columns: s.type >= 4, even: s.type === 3 || s.type === 5 });
        grids.set(key, g);
    }
    return g;
}

export const cellKey = (i: number, j: number) => `${i},${j}`;

export function compareCells(a: Cell, b: Cell): number {
    return a[0] - b[0] || a[1] - b[1];
}

/** Cells as kept: whole numbers, each once, row by row; null when the value is not a list of cells. */
export function normalizeCells(value: any): Cell[] | null {
    if (!Array.isArray(value)) return null;
    const seen = new Set<string>();
    const cells: Cell[] = [];
    for (const c of value) {
        if (!Array.isArray(c) || c.length !== 2 || !c.every((v: any) => Number.isInteger(v))) return null;
        const k = cellKey(c[0], c[1]);
        if (seen.has(k)) continue;
        seen.add(k);
        cells.push([c[0], c[1]]);
    }
    return cells.sort(compareCells);
}

/** The cell a point is in. */
export function cellAt(s: GridSnapshot, pt: Vec2): Cell {
    const o = gridFor(s).getOffset({ x: pt[0], y: pt[1] });
    return [o.i, o.j];
}

/** A cell's centre. */
export function centreOf(s: GridSnapshot, cell: Cell): Vec2 {
    const p = gridFor(s).getCenterPoint({ i: cell[0], j: cell[1] });
    return [p.x, p.y];
}

/**
 * The cells moved together so that cell `from` lands on `to`: by rows and columns on a square grid,
 * by cube steps on a hex grid (moving offsets would bend the shape where odd and even rows differ).
 */
export function translateCells(cells: Cell[], s: GridSnapshot, from: Cell, to: Cell): Cell[] {
    if (from[0] === to[0] && from[1] === to[1]) return cells;
    if (s.type === 1) {
        const di = to[0] - from[0], dj = to[1] - from[1];
        return cells.map(([i, j]) => [i + di, j + dj] as Cell);
    }
    const g = gridFor(s);
    const a = g.offsetToCube({ i: from[0], j: from[1] }), b = g.offsetToCube({ i: to[0], j: to[1] });
    const dq = b.q - a.q, dr = b.r - a.r;
    return cells.map(([i, j]) => {
        const c = g.offsetToCube({ i, j });
        const o = g.cubeToOffset({ q: c.q + dq, r: c.r + dr });
        return [o.i, o.j] as Cell;
    }).sort(compareCells);
}

/**
 * The cells of grid s1 covering the ground the cells of grid s0 cover: those whose centre, taken back
 * through `unmap` (the inverse of how the map moved, the identity when it did not), falls in one of the
 * cells. `map` takes a point of s0 forward: each cell's corners bound the cells of s1 looked at for it,
 * so the work goes with the number of cells, however far apart they are. Null when s1 needs more than
 * MAX_CELLS of them, or when more than MAX_VISITS cells of s1 had to be looked at (a saved cell far
 * too big for its grid, which only crafted data has): nothing is cut short.
 */
export function resampleCells(cells: Cell[], s0: GridSnapshot, s1: GridSnapshot,
    map: (pt: Vec2) => Vec2 = pt => pt, unmap: (pt: Vec2) => Vec2 = pt => pt): Cell[] | null {
    if (!cells.length) return [];
    const g0 = gridFor(s0), g1 = gridFor(s1);
    const have = new Set(cells.map(([i, j]) => cellKey(i, j)));
    const seen = new Set<string>();
    const out: Cell[] = [];
    let visits = 0;
    for (const [ci, cj] of cells) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const v of g0.getVertices({ i: ci, j: cj })) {
            const [x, y] = map([v.x, v.y]);
            x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
        const [i0, j0, i1, j1] = g1.getOffsetRange({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
        for (let i = i0 - 1; i <= i1; i++) {
            for (let j = j0 - 1; j <= j1; j++) {
                const k = cellKey(i, j);
                if (seen.has(k)) continue;
                if (++visits > MAX_VISITS) return null;
                seen.add(k);
                const c = g1.getCenterPoint({ i, j });
                const [x, y] = unmap([c.x, c.y]);
                const o = g0.getOffset({ x, y });
                if (!have.has(cellKey(o.i, o.j))) continue;
                if (out.length >= MAX_CELLS) return null;
                out.push([i, j]);
            }
        }
    }
    return out.sort(compareCells);
}

/** A directed edge of a cell's outline, between two vertices (by their lattice keys). */
interface Edge {
    a: string;
    b: string;
    pa: Vec2;
    pb: Vec2;
    /** The cell it belongs to (its index), and which of the cell's edges it is. */
    cell: number;
    k: number;
    used?: boolean;
}

let serials = 0;

/**
 * The shape a set of cells makes on a grid, worked out the first time it is asked for:
 * - `rings`: its outline, as closed rings of corner points (outer rings, then holes), with the points
 *   along a straight run left out;
 * - `interior`: the edges between its cells, as polylines (an outline drawn around every cell);
 * - `positions` and `indices`: triangles filling each cell, for a mesh;
 * - `contains` and `intersectsBox`, for picking; `pole`, where a name fits.
 * Every vertex of a square or hex grid lies on a lattice a quarter of a cell wide and high, so vertices
 * are matched by their place on it, exactly.
 */
export class CellGeometry {
    readonly serial = ++serials;
    readonly cells: Cell[];
    readonly snapshot: GridSnapshot;
    #keys: Set<string>;
    #built = false;
    #rings: Vec2[][] = [];
    #outer = 0;
    #interior: Vec2[][] = [];
    #boundaryEdges = 0;
    #interiorEdges = 0;
    #bounds: { x: number, y: number, width: number, height: number } | null = null;
    #fill: { positions: Float32Array, indices: Uint32Array } | null = null;
    #pole: { point: Vec2, distance: number } | null = null;

    constructor(cells: Cell[], snapshot: GridSnapshot) {
        this.cells = cells;
        this.snapshot = snapshot;
        this.#keys = new Set(cells.map(([i, j]) => cellKey(i, j)));
    }

    get grid(): any {
        return gridFor(this.snapshot);
    }

    get rings(): Vec2[][] { this.#build(); return this.#rings; }
    /** The outer rings come first in `rings`: how many there are. */
    get outerCount(): number { this.#build(); return this.#outer; }
    get interior(): Vec2[][] { this.#build(); return this.#interior; }
    get boundaryEdges(): number { this.#build(); return this.#boundaryEdges; }
    get interiorEdges(): number { this.#build(); return this.#interiorEdges; }

    /** The cells' vertices, cell by cell. */
    #vertices(): Vec2[][] {
        const g = this.grid;
        return this.cells.map(([i, j]) => g.getVertices({ i, j }).map((v: any) => [v.x, v.y] as Vec2));
    }

    #lattice(): (pt: Vec2) => [number, number] {
        const g = this.grid;
        const qx = g.sizeX / 4, qy = g.sizeY / 4;
        return ([x, y]) => [Math.round(x / qx), Math.round(y / qy)];
    }

    #build() {
        if (this.#built) return;
        this.#built = true;
        const lattice = this.#lattice();
        const key = (pt: Vec2) => { const [a, b] = lattice(pt); return `${a},${b}`; };
        const verts = this.#vertices();
        const edges = new Map<string, { edge: Edge, count: number }>();
        verts.forEach((vs, cell) => {
            for (let k = 0; k < vs.length; k++) {
                const pa = vs[k], pb = vs[(k + 1) % vs.length];
                const a = key(pa), b = key(pb);
                const id = a < b ? `${a}|${b}` : `${b}|${a}`;
                const seen = edges.get(id);
                if (seen) seen.count++;
                else edges.set(id, { edge: { a, b, pa, pb, cell, k }, count: 1 });
            }
        });
        const boundary: Edge[] = [];
        const inner: Edge[] = [];
        for (const { edge, count } of edges.values()) (count === 1 ? boundary : inner).push(edge);
        this.#boundaryEdges = boundary.length;
        this.#interiorEdges = inner.length;

        // The outline: boundary edges, each directed as its cell's outline runs, chained into rings. Where
        // two rings touch at a corner, a ring keeps to the same cell's next edge.
        const from = new Map<string, Edge[]>();
        for (const e of boundary) from.set(e.a, [...(from.get(e.a) ?? []), e]);
        const rings: { pts: Vec2[], area: number }[] = [];
        for (const start of boundary) {
            if (start.used) continue;
            const ring: Edge[] = [];
            let e: Edge | undefined = start;
            while (e && !e.used) {
                e.used = true;
                ring.push(e);
                const next: Edge[] = (from.get(e.b) ?? []).filter(n => !n.used);
                const cur: Edge = e;
                e = next.find(n => n.cell === cur.cell) ?? next[0];
            }
            const pts = straighten(ring.map(r => r.pa), lattice);
            if (pts.length >= 3) rings.push({ pts, area: signedArea(pts) });
        }
        // Cells run clockwise on the screen, as their outer rings do; holes run the other way.
        const outer = rings.filter(r => r.area > 0), holes = rings.filter(r => r.area <= 0);
        this.#rings = [...outer, ...holes].map(r => r.pts);
        this.#outer = outer.length;

        // The edges between cells, joined where they meet, a straight run kept straight.
        const at = new Map<string, Edge[]>();
        for (const e of inner) {
            at.set(e.a, [...(at.get(e.a) ?? []), e]);
            at.set(e.b, [...(at.get(e.b) ?? []), e]);
        }
        const lines: Vec2[][] = [];
        for (const start of inner) {
            if (start.used) continue;
            start.used = true;
            const line: { key: string, pt: Vec2 }[] = [{ key: start.a, pt: start.pa }, { key: start.b, pt: start.pb }];
            // Grow at the end, then at the start.
            for (const forward of [true, false]) {
                for (;;) {
                    const end = forward ? line[line.length - 1] : line[0];
                    const prev = forward ? line[line.length - 2] : line[1];
                    const options = (at.get(end.key) ?? []).filter(n => !n.used);
                    if (!options.length) break;
                    const dir = lattice([end.pt[0] - prev.pt[0], end.pt[1] - prev.pt[1]]);
                    const other = (n: Edge) => n.a === end.key ? { key: n.b, pt: n.pb } : { key: n.a, pt: n.pa };
                    const straight = options.find(n => {
                        const o = other(n);
                        const d = lattice([o.pt[0] - end.pt[0], o.pt[1] - end.pt[1]]);
                        return dir[0] * d[1] - dir[1] * d[0] === 0;
                    });
                    const n = straight ?? options[0];
                    n.used = true;
                    if (forward) line.push(other(n));
                    else line.unshift(other(n));
                }
            }
            lines.push(straighten(line.map(l => l.pt), lattice, false));
        }
        this.#interior = lines;
    }

    /** Triangles filling every cell (a fan from each cell's first vertex). */
    get fill(): { positions: Float32Array, indices: Uint32Array } {
        if (this.#fill) return this.#fill;
        const verts = this.#vertices();
        const n = verts.reduce((s, v) => s + v.length, 0);
        const positions = new Float32Array(n * 2);
        const indices = new Uint32Array(verts.reduce((s, v) => s + (v.length - 2) * 3, 0));
        let p = 0, q = 0, base = 0;
        for (const vs of verts) {
            for (const [x, y] of vs) { positions[p++] = x; positions[p++] = y; }
            for (let k = 1; k < vs.length - 1; k++) {
                indices[q++] = base; indices[q++] = base + k; indices[q++] = base + k + 1;
            }
            base += vs.length;
        }
        return this.#fill = { positions, indices };
    }

    get bounds(): { x: number, y: number, width: number, height: number } {
        if (this.#bounds) return this.#bounds;
        const { positions } = this.fill;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < positions.length; i += 2) {
            x0 = Math.min(x0, positions[i]); x1 = Math.max(x1, positions[i]);
            y0 = Math.min(y0, positions[i + 1]); y1 = Math.max(y1, positions[i + 1]);
        }
        return this.#bounds = positions.length ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : { x: 0, y: 0, width: 0, height: 0 };
    }

    has(cell: Cell): boolean {
        return this.#keys.has(cellKey(cell[0], cell[1]));
    }

    contains(pt: Vec2): boolean {
        return this.has(cellAt(this.snapshot, pt));
    }

    /** Whether a box (two corners, any order) takes in a cell's centre, or lies on the shape. */
    intersectsBox(p1: Vec2, p2: Vec2): boolean {
        const x0 = Math.min(p1[0], p2[0]), x1 = Math.max(p1[0], p2[0]);
        const y0 = Math.min(p1[1], p2[1]), y1 = Math.max(p1[1], p2[1]);
        const b = this.bounds;
        if (b.x > x1 || b.y > y1 || b.x + b.width < x0 || b.y + b.height < y0) return false;
        const g = this.grid;
        for (const [i, j] of this.cells) {
            const c = g.getCenterPoint({ i, j });
            if (c.x >= x0 && c.x <= x1 && c.y >= y0 && c.y <= y1) return true;
        }
        return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [(x0 + x1) / 2, (y0 + y1) / 2]].some(pt => this.contains(pt as Vec2));
    }

    /**
     * Where a name fits: in the largest group of touching cells, the cell furthest (in cell steps) from
     * the group's edge, the one nearest the group's middle of those; and how far it is from the edge, in
     * pixels.
     */
    pole(): { point: Vec2, distance: number } {
        if (this.#pole) return this.#pole;
        const g = this.grid;
        const keys = this.cells.map(([i, j]) => cellKey(i, j));
        const index = new Map(keys.map((k, n) => [k, n]));
        const neighbours = this.cells.map(([i, j]) => g.getAdjacentOffsets({ i, j }).map((o: any) => index.get(cellKey(o.i, o.j))));
        // Groups of touching cells.
        const group = new Array(this.cells.length).fill(-1);
        const groups: number[][] = [];
        for (let n = 0; n < this.cells.length; n++) {
            if (group[n] >= 0) continue;
            const members = [n];
            group[n] = groups.length;
            for (let m = 0; m < members.length; m++) {
                for (const o of neighbours[members[m]]) {
                    if (o !== undefined && group[o] < 0) { group[o] = groups.length; members.push(o); }
                }
            }
            groups.push(members);
        }
        const largest = groups.reduce((a, b) => b.length > a.length ? b : a, [] as number[]);
        if (!largest.length) return { point: [0, 0], distance: 0 };
        // Steps from the edge: 0 for a cell with a side open, then outward in.
        const steps = new Map<number, number>();
        let frontier = largest.filter(n => neighbours[n].some((o: number | undefined) => o === undefined));
        frontier.forEach(n => steps.set(n, 0));
        for (let d = 1; frontier.length; d++) {
            const next: number[] = [];
            for (const n of frontier) for (const o of neighbours[n]) if (o !== undefined && !steps.has(o)) { steps.set(o, d); next.push(o); }
            frontier = next;
        }
        const centres = largest.map(n => g.getCenterPoint({ i: this.cells[n][0], j: this.cells[n][1] }));
        const mx = centres.reduce((s, c) => s + c.x, 0) / centres.length, my = centres.reduce((s, c) => s + c.y, 0) / centres.length;
        let best = 0, bestSteps = -1, bestD = Infinity;
        largest.forEach((n, k) => {
            const s = steps.get(n) ?? 0;
            const d = (centres[k].x - mx) ** 2 + (centres[k].y - my) ** 2;
            if (s > bestSteps || (s === bestSteps && d < bestD)) { best = k; bestSteps = s; bestD = d; }
        });
        const cell = Math.min(g.sizeX, g.sizeY);
        return this.#pole = { point: [centres[best].x, centres[best].y], distance: (bestSteps + 0.5) * cell };
    }
}

/** A path with the points along its straight runs left out (closed: the ring's ends join). */
function straighten(pts: Vec2[], lattice: (pt: Vec2) => [number, number], closed = true): Vec2[] {
    if (pts.length < 3) return pts;
    const keys = pts.map(lattice);
    const out: Vec2[] = [];
    const n = pts.length;
    for (let k = 0; k < n; k++) {
        if (!closed && (k === 0 || k === n - 1)) { out.push(pts[k]); continue; }
        const a = keys[(k - 1 + n) % n], b = keys[k], c = keys[(k + 1) % n];
        const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
        if (cross !== 0) out.push(pts[k]);
    }
    return out;
}

function signedArea(pts: Vec2[]): number {
    let s = 0;
    for (let k = 0; k < pts.length; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[(k + 1) % pts.length];
        s += x0 * y1 - x1 * y0;
    }
    return s / 2;
}

/** The quarter-cell lattice every corner of grid s lies on: a point's lattice coordinates, as a key. */
export function latticeKey(s: GridSnapshot): (pt: Vec2) => string {
    const g = gridFor(s);
    const qx = g.sizeX / 4, qy = g.sizeY / 4;
    return ([x, y]) => `${Math.round(x / qx)},${Math.round(y / qy)}`;
}

/** The corner of grid s nearest a point: one of the corners of the cell it is in. */
export function nearestVertex(s: GridSnapshot, pt: Vec2): Vec2 {
    const g = gridFor(s);
    let best: Vec2 = [pt[0], pt[1]], d = Infinity;
    for (const v of g.getVertices(g.getOffset({ x: pt[0], y: pt[1] }))) {
        const dd = (v.x - pt[0]) ** 2 + (v.y - pt[1]) ** 2;
        if (dd < d) { d = dd; best = [v.x, v.y]; }
    }
    return best;
}

/**
 * The corners one edge from a corner of grid s: four on a square grid, three on a hex grid. Found from the
 * cells around it (looked up a little way off it, between the edges' directions), each cell's corners
 * either side of it.
 */
export function vertexNeighbours(s: GridSnapshot, v: Vec2): Vec2[] {
    const g = gridFor(s), key = latticeKey(s), vk = key(v);
    const eps = Math.min(g.sizeX, g.sizeY) / 8;
    const cells = new Set<string>(), out = new Map<string, Vec2>();
    for (let a = 0; a < 12; a++) {
        const angle = (a + 0.5) * Math.PI / 6;
        const o = g.getOffset({ x: v[0] + eps * Math.cos(angle), y: v[1] + eps * Math.sin(angle) });
        const ck = cellKey(o.i, o.j);
        if (cells.has(ck)) continue;
        cells.add(ck);
        const ring: Vec2[] = g.getVertices(o).map((p: any) => [p.x, p.y]);
        const k = ring.findIndex(p => key(p) === vk);
        if (k < 0) continue;
        for (const n of [ring[(k + ring.length - 1) % ring.length], ring[(k + 1) % ring.length]]) out.set(key(n), n);
    }
    return [...out.values()];
}

/**
 * The corners from one corner of grid s to another along its edges, the first left out: each step to the
 * neighbour nearest the goal (on a square or a hex grid one is always nearer, until the goal). At most
 * `max` steps.
 */
export function walkVertices(s: GridSnapshot, from: Vec2, to: Vec2, max = 256): Vec2[] {
    const key = latticeKey(s), goal = key(to);
    const d2 = (p: Vec2) => (p[0] - to[0]) ** 2 + (p[1] - to[1]) ** 2;
    const out: Vec2[] = [];
    let at = from;
    for (let n = 0; n < max && key(at) !== goal; n++) {
        let next: Vec2 | null = null, best = d2(at) - 1e-6;
        for (const nb of vertexNeighbours(s, at)) {
            const d = d2(nb);
            if (d < best) { best = d; next = nb; }
        }
        if (!next) break;
        out.push(next);
        at = next;
    }
    return out;
}
