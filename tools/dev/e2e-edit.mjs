#!/usr/bin/env node
// dev:edit: editing a map that is already drawn, as a Gamemaster does it.
// - The adjust tool: a shift-click adds a point to the selection, to an empty one too, and never
//   adds a point twice.
// - Undo: one Ctrl+Z takes back one label; two edits made in quick succession take two undos, one each.
// - Links: a line drawn from a symbol follows it when the symbol moves. Deleting the symbol leaves
//   the line's end where it was drawn last, in the layer, in the saved flag and after a reload.
// - Edits during a drag: an edit through the API waits for the drop, so the move and the edit are both
//   saved, as two undo steps; Ctrl+Z cancels the drag and then takes back the edit before it, and so
//   does ] before it grows the symbol. The drag's half-way positions are never saved.
// - A box selection begun while the save of the move before it is still unanswered moves nothing.
// - After a drag cut short (Delete), the line tool draws no stroke on to the pointer and the adjust
//   tool shows every point again.
// - A hotkey the active tool does nothing with (R in the line tool) leaves the drag alone: the stroke
//   is drawn.
// - The adjust tool takes points away: a double-click on one, or Delete on those picked, as one undo step
//   each. A line keeps two points, a zone three corners, a wall drawn back to its start three corners and
//   stays closed; a curved line left with its two ends is straight; a line's end on a symbol comes loose;
//   a corner two zones share goes from both. An ellipse's side, a zone's name and a symbol never go.
// - The adjust tool adds points: a double-click on a line or a zone's edge, away from every point, puts one
//   there, picked, so a drag moves it. A straight line keeps its shape and a waypoint on it stays; a curve
//   takes it between the two points it lies between; an edge two zones share takes it on both. An
//   ellipse's outline and empty map take none.
import { at, clickAt, dragThrough, probe, probeScene, reload, scaled, screenAt, sweep, tool, until, viewScene, writeLabel } from './lib.mjs'

const p = probe('dev:edit', { watchdogMs: 300000 })
const near = (a, b, tol = 2) => !!a && !!b && Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol
const selectedPoints = (page) => page.evaluate(() =>
  canvas.pczm.tools.adjustObject.selectedAdjustmentPoints.map(pt => `${pt.object.id}:${pt.index}`))
const shiftClick = async (page, point) => {
  await page.keyboard.down('Shift')
  try { await clickAt(page, point) } finally { await page.keyboard.up('Shift') }
}
const savedCount = (page) => page.evaluate(() => canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0)

try {
  const page = await p.gmPage()
  await sweep(page)
  const sceneId = await probeScene(p, page, 'edit')

  // The adjust tool's shift-click.
  const A = await at(page, 0.2, 0.2)
  const B = await at(page, 0.4, 0.2)
  await tool(page, 'drawSymbol')
  await clickAt(page, A)
  await clickAt(page, B)
  await tool(page, 'adjustObject')
  await clickAt(page, A)
  const s1 = await selectedPoints(page)
  await shiftClick(page, B)
  const s2 = await selectedPoints(page)
  p.check(s1.length === 1 && s2.length === 2, 'a click selects one point and a shift-click on another adds it', { s1, s2 })
  await shiftClick(page, A)
  const s3 = await selectedPoints(page)
  p.check(s3.length === 2 && new Set(s3).size === 2, 'a shift-click on a point already selected does not add it again', s3)
  await clickAt(page, await at(page, 0.8, 0.8))
  const s4 = await selectedPoints(page)
  await shiftClick(page, A)
  const s5 = await selectedPoints(page)
  p.check(s4.length === 0 && s5.length === 1, 'a shift-click with nothing selected adds the point', { s4, s5 })

  // Undo: one label, one Ctrl+Z.
  await page.evaluate(() => { canvas.pczm.clear(); canvas.pczm.redraw() })
  await until(page, () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0) === 0)
  await tool(page, 'selectObject')
  await writeLabel(page, await at(page, 0.5, 0.4), 'Undo Me Once')
  await until(page, () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0) === 1)
  await tool(page, 'selectObject')
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(800)
  const afterUndo = await page.evaluate(() => ({ layer: canvas.pczm.objects.length, saved: canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0 }))
  p.check(afterUndo.layer === 0 && afterUndo.saved === 0, 'one Ctrl+Z takes back a label just written', afterUndo)

  // Two edits in quick succession (the second starts before the first is saved), then one undo.
  const quick = await page.evaluate(async () => {
    const L = canvas.pczm
    const mk = (x, y) => {
      const data = { type: 'symbol', isRevealed: true, point: { point: [x, y] }, symbol: 'curiosity' }
      const o = CONFIG.pczm.objectTypes.symbol.create(data)
      o.deserialize({ ...data, id: o.id }, {})
      return o
    }
    const r = canvas.dimensions.sceneRect
    L.addObject(mk(r.x + 600, r.y + 1400))
    L.addObject(mk(r.x + 900, r.y + 1400))
    const end = Date.now() + 5000
    while ((canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0) < 2 && Date.now() < end) await new Promise(r => setTimeout(r, 100))
    await new Promise(r => setTimeout(r, 500))
    await L.undo()
    const one = { layer: L.objects.length, saved: canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0 }
    await L.undo()
    const two = { layer: L.objects.length, saved: canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0 }
    return { one, two }
  })
  p.check(quick.one.layer === 1 && quick.one.saved === 1 && quick.two.layer === 0 && quick.two.saved === 0,
    'two quick edits take two undos, one each', quick)

  // Links: a symbol, a line drawn from it, the symbol moved, then deleted.
  const P = await at(page, 0.3, 0.6)
  const P2 = await at(page, 0.3, 0.4)
  const Q = await at(page, 0.6, 0.6)
  await tool(page, 'drawSymbol')
  await clickAt(page, P)
  await tool(page, 'drawLine')
  await dragThrough(page, [P, { x: (P.x + Q.x) / 2, y: P.y }, Q])
  const link = await page.evaluate(() => {
    const L = canvas.pczm
    const sym = L.objects.find(o => o.constructor.type === 'symbol')
    const line = L.objects.find(o => o.constructor.type === 'line')
    return { symbol: sym?.id, source: line?.points?.[0]?.sourceObject?.id ?? null }
  })
  p.check(link.symbol && link.source === link.symbol, "the line's first end is linked to the symbol it was drawn from", link)

  await tool(page, 'selectObject')
  await clickAt(page, P)
  await dragThrough(page, [P, { x: P.x, y: (P.y + P2.y) / 2 }, P2])
  const followed = await page.evaluate(() => canvas.pczm.objects.find(o => o.constructor.type === 'line')?.points[0].point)
  p.check(near(followed, [P2.x, P2.y], 3), "moving the symbol takes the line's end with it", { end: followed, symbolAt: P2 })

  await page.evaluate(() => document.activeElement?.blur?.())
  await page.keyboard.press('Delete')
  await until(page, () => !canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.some(o => o.type === 'symbol'))
  const deleted = await page.evaluate(() => {
    const L = canvas.pczm
    const line = L.objects.find(o => o.constructor.type === 'line')
    const saved = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    const ids = new Set(saved.map(o => o.id))
    const sl = saved.find(o => o.type === 'line')
    return {
      symbols: L.objects.filter(o => o.constructor.type === 'symbol').length,
      layerEnd: line?.points[0].point,
      layerLinked: !!line?.points[0].sourceObject,
      savedEnd: sl?.points?.[0]?.point,
      savedDangling: (sl?.points ?? []).some(pt => pt.sourceId && !ids.has(pt.sourceId))
    }
  })
  p.check(deleted.symbols === 0 && !deleted.layerLinked && near(deleted.layerEnd, [P2.x, P2.y], 3),
    "deleting the symbol unlinks the line's end and leaves it where it was", deleted)
  p.check(!deleted.savedDangling && near(deleted.savedEnd, [P2.x, P2.y], 3),
    'the saved line names no deleted object, and saves its end where it was', deleted)

  await reload(page)
  await viewScene(page, sceneId)
  const reloaded = await until(page, () => canvas.pczm.objects.find(o => o.constructor.type === 'line')?.points[0].point ?? null)
  p.check(near(reloaded, [P2.x, P2.y], 3), "after a reload the line's end is still where it was", { end: reloaded, expected: [P2.x, P2.y] })

  // Edits during a drag.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const pointOf = (id) => page.evaluate((id) => ({
    canvas: canvas.pczm.objects.find(o => o.id === id)?.serialized?.point?.point ?? null,
    saved: (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point?.point ?? null
  }), id)
  const addSymbol = (pt) => page.evaluate(async (pt) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    return (await api.add(api.symbol({ x: pt.x, y: pt.y })))[0]
  }, pt)
  const isSaved = (id) => until(page, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), id)
  await tool(page, 'selectObject')
  const D = await at(page, 0.7, 0.3)
  const dragged = await addSymbol(D)
  await isSaved(dragged)
  await clickAt(page, D)
  const d0 = await pointOf(dragged)
  const n0 = await page.evaluate(() => canvas.pczm.objects.length)
  const r0 = await page.evaluate(() => canvas.pczm.undoHistory.length)
  await page.evaluate(() => document.activeElement?.blur?.())
  const ds = await screenAt(page, D)
  await page.mouse.move(ds.x, ds.y)
  await page.mouse.down()
  await page.mouse.move(ds.x + 50, ds.y, { steps: 6 })
  await page.mouse.move(ds.x + 100, ds.y, { steps: 6 })
  // An API edit while the symbol is held half-way.
  const E = await at(page, 0.85, 0.15)
  await page.evaluate((E) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    window.__pczmAdded = api.add(api.symbol({ x: E.x, y: E.y })).catch(err => String(err?.message ?? err))
  }, E)
  await page.waitForTimeout(scaled(500))
  const during = { point: await pointOf(dragged), count: await page.evaluate(() => canvas.pczm.objects.length) }
  await page.mouse.move(ds.x + 150, ds.y, { steps: 6 })
  await page.mouse.up()
  const added = await page.evaluate(() => window.__pczmAdded)
  const addedId = Array.isArray(added) ? added[0] : null
  if (addedId) await isSaved(addedId)
  await page.waitForTimeout(scaled(500))
  const after = { point: await pointOf(dragged), added: addedId ? await pointOf(addedId) : null, records: await page.evaluate(() => canvas.pczm.undoHistory.length) }
  p.check(same(during.point.saved, d0.saved) && during.count === n0,
    'while a symbol is dragged, an edit through the API waits: nothing is saved and nothing added yet', { d0, during })
  p.check(near(after.point.canvas, [D.x + 150, D.y], 3) && near(after.point.saved, [D.x + 150, D.y], 3) && !!after.added?.saved && after.records === r0 + 2,
    'after the drop the move is saved where it was dropped, and the API edit after it, as two undo steps', { after, r0, added })

  // Ctrl+Z while a symbol is held half-way, with an edit to take back first.
  const undoMe = await addSymbol(await at(page, 0.85, 0.45))
  await isSaved(undoMe)
  const D1 = { x: after.point.canvas?.[0] ?? D.x, y: after.point.canvas?.[1] ?? D.y }
  await clickAt(page, D1)
  const u0 = await pointOf(dragged)
  await page.evaluate(() => document.activeElement?.blur?.())
  const us = await screenAt(page, D1)
  await page.mouse.move(us.x, us.y)
  await page.mouse.down()
  await page.mouse.move(us.x, us.y + 50, { steps: 6 })
  await page.mouse.move(us.x, us.y + 100, { steps: 6 })
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(scaled(500))
  await page.mouse.move(us.x, us.y + 150, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(scaled(800))
  const undone = {
    point: await pointOf(dragged),
    gone: await page.evaluate((id) => ({
      canvas: !canvas.pczm.objects.some(o => o.id === id),
      saved: !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id)
    }), undoMe)
  }
  p.check(same(undone.point.canvas, u0.canvas) && same(undone.point.saved, u0.saved) && undone.gone.canvas && undone.gone.saved,
    'Ctrl+Z during a drag cancels the drag, the symbol back where it was saved, and takes back the edit before it', { u0, undone })

  // ] while the symbol is held half-way: the drag is cancelled first, as for Ctrl+Z, and ] grows the
  // symbol where it was saved, as one undo step.
  const sizeOf = (id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size ?? null, id)
  const records = () => page.evaluate(() => canvas.pczm.undoHistory.length)
  const D2 = { x: undone.point.canvas?.[0] ?? D1.x, y: undone.point.canvas?.[1] ?? D1.y }
  await clickAt(page, D2)
  const g0 = { point: await pointOf(dragged), size: await sizeOf(dragged), records: await records() }
  await page.evaluate(() => document.activeElement?.blur?.())
  const gs = await screenAt(page, D2)
  await page.mouse.move(gs.x, gs.y)
  await page.mouse.down()
  await page.mouse.move(gs.x - 50, gs.y, { steps: 6 })
  await page.mouse.move(gs.x - 100, gs.y, { steps: 6 })
  await page.keyboard.press('BracketRight')
  await page.waitForTimeout(scaled(500))
  await page.mouse.move(gs.x - 150, gs.y, { steps: 6 })
  await page.mouse.up()
  await until(page, ({ id, size }) => ((canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size ?? null) !== size, { id: dragged, size: g0.size }, { timeout: 5000 }).catch(() => null)
  await page.waitForTimeout(scaled(800))
  const g1 = { point: await pointOf(dragged), size: await sizeOf(dragged), records: await records() }
  p.check(same(g1.point.canvas, g0.point.canvas) && same(g1.point.saved, g0.point.saved) && g1.size !== g0.size && g1.records === g0.records + 1,
    '] during a drag cancels the drag, the symbol back where it was saved, and grows it there, as one undo step', { g0, g1 })

  // A move, its save held unanswered; a box selection begun on empty map meanwhile, the move's save
  // answered in the middle of it. The box selects, and moves nothing.
  const D3 = { x: g1.point.canvas?.[0] ?? D2.x, y: g1.point.canvas?.[1] ?? D2.y }
  await clickAt(page, D3)
  const b0 = await pointOf(dragged)
  await page.evaluate(() => {
    const scene = canvas.scene
    const update = scene.update
    window.__pczmHeld = []
    scene.update = function (data, options) {
      return new Promise((resolve, reject) => window.__pczmHeld.push(() => update.call(this, data, options).then(resolve, reject)))
    }
    window.__pczmRelease = () => { delete scene.update; for (const go of window.__pczmHeld.splice(0)) go() }
  })
  let box = null
  try {
    await page.evaluate(() => document.activeElement?.blur?.())
    const bs = await screenAt(page, D3)
    await page.mouse.move(bs.x, bs.y)
    await page.mouse.down()
    await page.mouse.move(bs.x, bs.y + 50, { steps: 6 })
    await page.mouse.move(bs.x, bs.y + 100, { steps: 6 })
    await page.mouse.up()
    const heldSave = await until(page, () => window.__pczmHeld.length > 0, null, { timeout: 5000 }).catch(() => false)
    // On empty map beside the symbol, where the canvas is on screen: off it, the pointer leaving the
    // canvas cancels the drag. screenAt pans the view to its point, so the far corner is counted from
    // the first in screen pixels (at scale 1).
    const s0 = await screenAt(page, { x: D3.x - 250, y: D3.y + 150 })
    const s1 = { x: s0.x + 100, y: s0.y + 60 }
    await page.mouse.move(s0.x, s0.y)
    await page.mouse.down()
    await page.mouse.move((s0.x + s1.x) / 2, (s0.y + s1.y) / 2, { steps: 6 })
    await page.evaluate(() => window.__pczmRelease())
    const answered = await until(page, ({ id, y }) => {
      const pt = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point?.point
      return !!pt && Math.abs(pt[1] - y) <= 3
    }, { id: dragged, y: D3.y + 100 }, { timeout: 5000 }).catch(() => false)
    await page.waitForTimeout(scaled(300))
    await page.mouse.move(s1.x, s1.y, { steps: 6 })
    await page.mouse.up()
    box = { heldSave, answered }
  } finally {
    await page.evaluate(() => window.__pczmRelease?.())
  }
  await page.waitForTimeout(scaled(800))
  const b1 = await pointOf(dragged)
  p.check(!!box?.heldSave && !!box?.answered && near(b1.canvas, [D3.x, D3.y + 100], 3) && near(b1.saved, [D3.x, D3.y + 100], 3),
    'a box selection begun before the save of a move is answered moves nothing: the symbol stays where it was dropped', { D3, b0, b1, box })

  // The line tool, a stroke cut short by Delete half-way: no stroke is left to draw on to the pointer.
  await tool(page, 'drawLine')
  const l0 = await screenAt(page, await at(page, 0.15, 0.7))
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.mouse.move(l0.x, l0.y)
  await page.mouse.down()
  await page.mouse.move(l0.x + 60, l0.y + 20, { steps: 6 })
  await page.mouse.move(l0.x + 120, l0.y + 40, { steps: 6 })
  await page.keyboard.press('Delete')
  await page.waitForTimeout(scaled(300))
  await page.mouse.up()
  await page.mouse.move(l0.x + 200, l0.y + 150, { steps: 6 })
  await page.waitForTimeout(scaled(300))
  const lineCut = await page.evaluate(() => ({ stroke: canvas.pczm.tools.drawLine.stroke ?? null, preview: canvas.pczm.preview?.children?.length ?? 0 }))
  p.check(lineCut.stroke === null && lineCut.preview === 0, 'after a stroke cut short by Delete, the line tool draws nothing on to the pointer', lineCut)

  // R half-way through a stroke: the line tool does nothing with R, so the stroke goes on and is drawn.
  // Only a key the active tool edits on cancels a drag.
  const shownCount = () => page.evaluate(() => canvas.pczm.objects.length)
  const k0 = { shown: await shownCount(), saved: await savedCount(page) }
  const ks = await screenAt(page, await at(page, 0.15, 0.85))
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.mouse.move(ks.x, ks.y)
  await page.mouse.down()
  await page.mouse.move(ks.x + 60, ks.y - 20, { steps: 6 })
  await page.keyboard.press('r')
  await page.waitForTimeout(scaled(300))
  await page.mouse.move(ks.x + 120, ks.y - 40, { steps: 6 })
  await page.mouse.up()
  const strokeSaved = await until(page, (n) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0) > n, k0.saved, { timeout: 5000 }).catch(() => false)
  const k1 = { shown: await shownCount(), saved: await savedCount(page) }
  p.check(!!strokeSaved && k1.shown === k0.shown + 1 && k1.saved === k0.saved + 1,
    'R half-way through a stroke of the line tool, which does nothing with R, leaves the stroke going: the line is drawn', { k0, k1 })

  // The adjust tool, a point's move cut short by Delete half-way: the move's state goes with it.
  const D4 = { x: b1.canvas?.[0] ?? D3.x, y: b1.canvas?.[1] ?? D3.y }
  await tool(page, 'adjustObject')
  await clickAt(page, D4)
  const a0 = await screenAt(page, D4)
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.mouse.move(a0.x, a0.y)
  await page.mouse.down()
  await page.mouse.move(a0.x + 40, a0.y, { steps: 6 })
  await page.mouse.move(a0.x + 80, a0.y, { steps: 6 })
  const adjustMoving = await page.evaluate(() => canvas.pczm.tools.adjustObject.dragOperation ?? null)
  await page.keyboard.press('Delete')
  await page.waitForTimeout(scaled(300))
  await page.mouse.up()
  await page.waitForTimeout(scaled(300))
  const adjustCut = await page.evaluate(() => ({ dragOperation: canvas.pczm.tools.adjustObject.dragOperation ?? null, snapPoint: !!canvas.pczm.tools.adjustObject.snapPoint }))
  p.check(adjustMoving !== null && adjustCut.dragOperation === null && !adjustCut.snapPoint,
    "after a point's move cut short by Delete, the adjust tool holds no move and no snap", { adjustMoving, adjustCut })

  // The adjust tool takes points away: a double-click on one, or Delete on the ones picked.
  await tool(page, 'selectObject')
  await page.evaluate(() => { canvas.pczm.clear(); canvas.pczm.redraw() })
  await until(page, () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0) === 0)
  const ids = await page.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [sym] = await api.add(api.symbol({ x: 1400, y: 800 }))
    const [zig, square, wall, curve, tied, west, east, oval, lone, long, bend] = await api.add([
      api.line({ from: [200, 300], via: [[400, 420], [600, 300], [800, 420]], to: [1000, 300], smooth: false }),
      api.zone({ points: [[1300, 250], [1600, 250], [1600, 500], [1300, 500]], name: 'Square' }),
      api.line({ from: [200, 700], via: [[500, 700], [500, 1000], [200, 1000]], to: [200, 700], smooth: false }),
      api.line({ from: [800, 700], via: [[950, 850]], to: [1100, 700], smooth: true }),
      api.line({ from: sym, via: [[1600, 900]], to: [1800, 800], smooth: false }),
      api.zone({ points: [[2000, 300], [2300, 300], [2300, 600], [2000, 600]] }),
      api.zone({ points: [[2300, 300], [2600, 300], [2600, 600], [2300, 600]] }),
      api.zone({ ellipse: { x: 2300, y: 1200, rx: 200, ry: 120 } }),
      api.symbol({ x: 2000, y: 1600 }),
      api.line({ from: [200, 1400], to: [1000, 1400] }),
      api.line({ from: [1300, 1600], via: [[1500, 1750]], to: [1700, 1600], smooth: true })
    ])
    const [way] = await api.add(api.waypoint({ line: long, t: 0.25 }))
    return { sym, zig, square, wall, curve, tied, west, east, oval, lone, long, bend, way }
  })
  await until(page, (list) => list.every(id => canvas.pczm.objects.some(o => o.id === id)), Object.values(ids))
  const shape = (id) => page.evaluate((id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    if (!o) return null
    // A symbol has one point.
    return { pts: (o.points ?? [o.point]).map(pt => (pt.point ?? pt).map(Math.round)), smooth: !!o.smooth, firstLinked: !!o.points?.[0]?.sourceObject, name: o.namePoint ?? null }
  }, id)
  const has = (s, x, y) => !!s?.pts.some(pt => pt[0] === x && pt[1] === y)
  const dbl = (x, y) => clickAt(page, { x, y }, { clicks: 2 })
  const undoOnce = async () => {
    await page.evaluate(() => document.activeElement?.blur?.())
    await page.keyboard.press('Control+z')
    await page.waitForTimeout(scaled(600))
  }
  await tool(page, 'adjustObject')

  // Two corners picked, then Delete: both go, as one step. A double-click takes one; a line keeps two points.
  await clickAt(page, { x: 400, y: 420 })
  await shiftClick(page, { x: 800, y: 420 })
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.keyboard.press('Delete')
  await page.waitForTimeout(scaled(500))
  const zig1 = await shape(ids.zig)
  await dbl(600, 300)
  const zig2 = await shape(ids.zig)
  await dbl(1000, 300)
  const zig3 = await shape(ids.zig)
  p.check(same(zig1?.pts, [[200, 300], [600, 300], [1000, 300]]) && same(zig2?.pts, [[200, 300], [1000, 300]]) && same(zig3?.pts, zig2?.pts),
    "the adjust tool: Delete takes the two corners picked, a double-click one more, and a line keeps its two ends", { zig1, zig2, zig3 })
  await undoOnce()
  const zig4 = await shape(ids.zig)
  await undoOnce()
  const zig5 = await shape(ids.zig)
  p.check(zig4?.pts.length === 3 && zig5?.pts.length === 5, 'one Ctrl+Z puts back the double-click, and one more the two corners Delete took', { zig4, zig5 })

  // A zone's corner; a zone keeps three.
  await dbl(1600, 250)
  const sq1 = await shape(ids.square)
  await dbl(1600, 500)
  const sq2 = await shape(ids.square)
  p.check(sq1?.pts.length === 3 && !has(sq1, 1600, 250) && same(sq2?.pts, sq1?.pts), "a double-click takes a zone's corner away, and a zone keeps three", { sq1, sq2 })

  // A wall drawn back to its start: its first corner goes and it stays closed, with three corners at least.
  await dbl(200, 700)
  const w1 = await shape(ids.wall)
  await dbl(500, 1000)
  const w2 = await shape(ids.wall)
  p.check(same(w1?.pts, [[500, 700], [500, 1000], [200, 1000], [500, 700]]) && same(w2?.pts, w1?.pts),
    'a wall drawn back to its start loses its first corner and stays closed, and keeps three corners', { w1, w2 })

  // A curved line left with its two ends is straight.
  const c0 = await shape(ids.curve)
  await dbl(950, 850)
  const c1 = await shape(ids.curve)
  p.check(c0?.smooth && c0.pts.length === 3 && c1?.pts.length === 2 && !c1.smooth, 'a curved line left with its two ends is straight', { c0, c1 })

  // A line's end on a symbol: the end goes and the line comes loose there; the symbol stays.
  await dbl(1400, 800)
  const t1 = await shape(ids.tied)
  const symStays = await page.evaluate((id) => canvas.pczm.objects.some(o => o.id === id), ids.sym)
  p.check(same(t1?.pts, [[1600, 900], [1800, 800]]) && !t1.firstLinked && symStays, "a line's end on a symbol goes: the line comes loose there, and the symbol stays", { t1, symStays })

  // A corner two zones share goes from both, as one step.
  await dbl(2300, 300)
  const we1 = [await shape(ids.west), await shape(ids.east)]
  await undoOnce()
  const we2 = [await shape(ids.west), await shape(ids.east)]
  p.check(we1.every(s => s?.pts.length === 3 && !has(s, 2300, 300)) && we2.every(s => s?.pts.length === 4 && has(s, 2300, 300)),
    'a corner two zones share goes from both, and one Ctrl+Z puts it back on both', { we1, we2 })

  // Never: an ellipse's side, a zone's name, a symbol.
  const never0 = [await shape(ids.oval), await shape(ids.square), await shape(ids.lone)]
  const nameAt = await page.evaluate((id) => canvas.pczm.objects.find(o => o.id === id)?.getHandles().find(h => h.index === -1)?.original.map(Math.round), ids.square)
  await dbl(2500, 1200)
  if (nameAt) await dbl(nameAt[0], nameAt[1])
  await dbl(2000, 1600)
  const never1 = [await shape(ids.oval), await shape(ids.square), await shape(ids.lone)]
  p.check(!!nameAt && same(never1, never0) && !!never1[2], "an ellipse's side, a zone's name and a symbol are never taken away", { nameAt, same: same(never1, never0) })

  // A double-click on a line between its points adds one there, picked, so a drag moves it.
  const count0 = await page.evaluate(() => canvas.pczm.objects.length)
  await dbl(950, 700)
  const add1 = await shape(ids.curve)
  const addPicked = await selectedPoints(page)
  await dragThrough(page, [{ x: 950, y: 700 }, { x: 950, y: 760 }, { x: 950, y: 800 }])
  const add2 = await shape(ids.curve)
  p.check(same(add1?.pts, [[800, 700], [950, 700], [1100, 700]]) && same(addPicked, [`${ids.curve}:1`]) && same(add2?.pts, [[800, 700], [950, 800], [1100, 700]]),
    'a double-click on a line between its points adds a corner there, picked, and a drag moves it', { add1, addPicked, add2 })

  // A straight line keeps its shape, and a waypoint on it stays where it was.
  const wayAt = () => page.evaluate((id) => canvas.pczm.objects.find(o => o.id === id)?.point.point.map(Math.round), ids.way)
  const way0 = await wayAt()
  await dbl(700, 1400)
  const long1 = await shape(ids.long)
  const way1 = await wayAt()
  p.check(same(long1?.pts, [[200, 1400], [700, 1400], [1000, 1400]]) && same(way0, [400, 1400]) && same(way1, way0),
    'a straight line takes a corner the same way, and a waypoint on it stays where it was', { long1, way0, way1 })

  // A curve takes the point between the two points it lies between, and stays a curve.
  const onCurve = await page.evaluate((id) => { const c = canvas.pczm.objects.find(o => o.id === id).centerline; return c[Math.floor(c.length / 4)].map(Math.round) }, ids.bend)
  await dbl(onCurve[0], onCurve[1])
  const bend1 = await shape(ids.bend)
  p.check(bend1?.pts.length === 4 && bend1.smooth && Math.hypot(bend1.pts[1][0] - onCurve[0], bend1.pts[1][1] - onCurve[1]) <= 2,
    'a curved line takes a point between the two it lies between, and stays curved', { onCurve, bend1 })

  // A zone's edge; an edge two zones share takes the corner on both, as one step.
  await dbl(1450, 500)
  const sq3 = await shape(ids.square)
  p.check(sq3?.pts.length === 4 && has(sq3, 1450, 500), "a double-click on a zone's edge adds a corner there", sq3)
  await dbl(2300, 450)
  const we3 = [await shape(ids.west), await shape(ids.east)]
  await undoOnce()
  const we4 = [await shape(ids.west), await shape(ids.east)]
  p.check(we3.every(s => s?.pts.length === 5 && has(s, 2300, 450)) && we4.every(s => s?.pts.length === 4 && !has(s, 2300, 450)),
    'a double-click on an edge two zones share adds the corner to both, and one Ctrl+Z takes it off both', { we3, we4 })

  // Not on an ellipse's outline, nor on empty map.
  const oval0 = await shape(ids.oval)
  await dbl(2441, 1285)
  await dbl(2700, 1800)
  const oval1 = await shape(ids.oval)
  const count1 = await page.evaluate(() => canvas.pczm.objects.length)
  p.check(same(oval1, oval0) && count1 === count0, "an ellipse's outline takes no corner, and a double-click on empty map adds nothing", { same: same(oval1, oval0), count0, count1 })

  // All of it saved.
  const savedAll = await until(page, (list) => list.every(id => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    const s = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return !!o && !!s && (o.points?.length ?? 0) === (s.points?.length ?? 0) && !!o.smooth === !!s.smooth
  }), [ids.zig, ids.square, ids.wall, ids.curve, ids.tied, ids.west, ids.east, ids.long, ids.bend], { timeout: 8000 }).catch(() => false)
  p.check(!!savedAll, "what the adjust tool took away or added is saved: each line's and zone's points, and a curve's being straight", savedAll)
  await tool(page, 'selectObject')
} catch (err) {
  await p.threw(err)
}
await p.finish()
