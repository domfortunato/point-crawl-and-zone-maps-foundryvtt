#!/usr/bin/env node
// dev:gridlines: lines drawn along the Scene's grid, from corner to corner, and straight lines with corners.
// - The line tool has a Grid toggle, disabled on a gridless Scene; Grid and Freehand exclude each other.
// - With Grid on, a drag runs along the grid's edges from the corner nearest where it starts to the corner
//   nearest the pointer, and the line is saved straight (smooth null) with a point at every corner it
//   turns (none along a straight run). Going back over the way it came takes the corners off again.
//   Shift held at the start draws an ordinary line. One undo takes it back.
// - A drag that starts on a symbol, on a line's body or ends on a line's end is linked there as an
//   ordinary line is; the rest of its points are grid corners.
// - On a hex grid every point is a corner of the grid, each one edge from the next.
// - A straight line with more than two points (api.line with via and smooth: false) is a path: a waypoint
//   at t 0.75 sits on its second segment, a click on that segment picks it, and a travel route along it
//   passes its corner. api.line with via and no smooth is still a curve.
import { clickAt, dragThrough, moduleWarnings, probe, probeScene, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:gridlines', { watchdogMs: 420000 })
const API = "game.modules.get('point-crawl-and-zone-maps').api"

const lines = (page) => page.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'line'))
/** The line saved after `before` lines, or null. */
const newLine = (page, before) => until(page, (before) => {
  const list = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'line')
  return list.length > before ? list.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).at(-1) : null
}, before, { timeout: 8000 }).catch(() => null)
const pts = (line) => line?.points?.map(pt => pt.point.map(v => Math.round(v * 100) / 100)) ?? null
const key = (v) => JSON.stringify(v ?? null)
const onSquare = (pt) => !!pt && pt.every(v => Math.abs(v / 100 - Math.round(v / 100)) < 0.005)
const optionsButton = (page, action) => page.locator(`#pczm-tool-options [data-action="${action}"]`).first()
const buttonState = (page, action) => page.evaluate((action) => {
  const el = document.querySelector(`#pczm-tool-options [data-action="${action}"]`)
  return el ? { disabled: el.classList.contains('disabled') || el.getAttribute('aria-disabled') === 'true', active: el.classList.contains('active') } : null
}, action)
const setToggle = async (page, action, on) => {
  const state = await buttonState(page, action)
  if (state && state.active !== on && !state.disabled) await optionsButton(page, action).click()
  await page.waitForTimeout(scaled(300))
}
const xy = (x, y) => ({ x, y })

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })

  // L1: the toggle.
  await probeScene(p, gm, 'gridlines gridless')
  await tool(gm, 'drawLine')
  const gridless = await buttonState(gm, 'toggle-grid')
  p.check(gridless?.disabled === true, "on a gridless Scene the line tool's Grid toggle is there and disabled", gridless)

  const hexId = await probeScene(p, gm, 'gridlines hex', { grid: { type: 5, size: 100 } })
  await probeScene(p, gm, 'gridlines', { grid: { type: 1, size: 100 } })
  await tool(gm, 'drawLine')
  await setToggle(gm, 'toggle-freehand', false)
  await setToggle(gm, 'toggle-grid', true)
  const gridOn = await buttonState(gm, 'toggle-grid')
  await setToggle(gm, 'toggle-freehand', true)
  const afterFreehand = { grid: await buttonState(gm, 'toggle-grid'), freehand: await buttonState(gm, 'toggle-freehand') }
  await setToggle(gm, 'toggle-grid', true)
  const afterGrid = { grid: await buttonState(gm, 'toggle-grid'), freehand: await buttonState(gm, 'toggle-freehand') }
  p.check(gridOn?.disabled === false && gridOn?.active === true && afterFreehand.grid?.active === false && afterFreehand.freehand?.active === true &&
    afterGrid.grid?.active === true && afterGrid.freehand?.active === false,
    'on a square grid the Grid toggle turns on, and Grid and Freehand turn each other off', { gridOn, afterFreehand, afterGrid })

  // L2: along the edges, a point at each corner.
  let before = (await lines(gm)).length
  await dragThrough(gm, [xy(112, 106), xy(392, 108), xy(396, 292)])
  const l2 = await newLine(gm, before)
  const l2Grid = key(pts(l2)) === key([[100, 100], [400, 100], [400, 300]])
  p.check(l2Grid && l2?.smooth == null,
    'a drag with Grid on runs along the edges, corner to corner, saved straight with a point only where it turns', { points: pts(l2), smooth: l2?.smooth })

  const undone = await gm.evaluate(async (id) => {
    await canvas.pczm.undo()
    await new Promise(r => setTimeout(r, 800))
    const gone = !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id)
    await canvas.pczm.redo()
    await new Promise(r => setTimeout(r, 800))
    return gone
  }, l2?.id)
  p.check(l2Grid && undone, 'one undo takes the grid line back')

  // L3: going back over the way it came.
  before = (await lines(gm)).length
  await dragThrough(gm, [xy(1112, 106), xy(1592, 104), xy(1292, 108)])
  const l3 = await newLine(gm, before)
  p.check(key(pts(l3)) === key([[1100, 100], [1300, 100]]), 'going back over the way it came takes the corners off again', { points: pts(l3) })

  // L4: Shift at the start, an ordinary line.
  before = (await lines(gm)).length
  const gridForShift = (await buttonState(gm, 'toggle-grid'))?.active === true
  await gm.keyboard.down('Shift')
  await dragThrough(gm, [xy(2112, 406), xy(2392, 592)])
  await gm.keyboard.up('Shift')
  const l4 = await newLine(gm, before)
  const p4 = pts(l4)
  p.check(gridForShift && p4?.length === 2 && !onSquare(p4[0]) && Math.abs(p4[0][0] - 2112) < 3 && Math.abs(p4[1][1] - 592) < 3,
    'Shift held at the start draws an ordinary line', { points: p4 })

  // L4b: Shift still down in Foundry's key state (as after Alt+Tab away and back) does not make an ordinary line.
  before = (await lines(gm)).length
  await gm.evaluate(() => game.keyboard.downKeys.add('ShiftLeft'))
  await dragThrough(gm, [xy(1712, 306), xy(1992, 308)]).finally(() => gm.evaluate(() => game.keyboard.downKeys.delete('ShiftLeft')))
  const l4b = await newLine(gm, before)
  p.check(key(pts(l4b)) === key([[1700, 300], [2000, 300]]), 'a drag still follows the grid though Foundry has Shift down: the drag itself says', { points: pts(l4b) })

  // L5: links.
  const fixtures = await gm.evaluate(async (api) => {
    const a = eval(api)
    const sym = a.symbol({ x: 230, y: 640 })
    const lineA = a.line({ from: [940, 830], to: [1240, 830] })
    const lineB = a.line({ from: [1000, 1430], to: [1600, 1430] })
    const lineC = a.line({ from: [2500, 800], to: [2900, 800] })
    await a.add([sym, lineA, lineB, lineC])
    await new Promise(r => setTimeout(r, 800))
    return { sym: sym.id, lineA: lineA.id, lineB: lineB.id, lineC: lineC.id }
  }, API)
  before = (await lines(gm)).length
  await dragThrough(gm, [xy(230, 640), xy(592, 708)])
  const l5a = await newLine(gm, before)
  const p5a = pts(l5a)
  before = (await lines(gm)).length
  await dragThrough(gm, [xy(712, 1006), xy(940, 830)])
  const l5b = await newLine(gm, before)
  const p5b = pts(l5b)
  before = (await lines(gm)).length
  await dragThrough(gm, [xy(1240, 1430), xy(1492, 1208)])
  const l5c = await newLine(gm, before)
  const p5c = pts(l5c)
  before = (await lines(gm)).length
  await dragThrough(gm, [xy(2712, 1006), xy(2840, 804)])
  const l5d = await newLine(gm, before)
  const p5d = pts(l5d)
  p.check(l5a?.points?.[0]?.sourceId === fixtures.sym && p5a?.length >= 3 && p5a.slice(1).every(onSquare) && key(p5a.at(-1)) === key([600, 700]),
    'a grid line drawn from a symbol is linked to it, and runs on grid corners from there', { points: p5a, source: l5a?.points?.[0]?.sourceId })
  p.check(l5b?.points?.at(-1)?.sourceId === fixtures.lineA && key(p5b?.at(-1)) === key([940, 830]) && p5b?.slice(0, -1).every(onSquare),
    "a grid line ending on a line's end is linked to it", { points: p5b, source: l5b?.points?.at(-1)?.sourceId })
  p.check(l5c?.points?.[0]?.sourceId === fixtures.lineB && Math.abs((l5c?.points?.[0]?.sourceT ?? 0) - 0.4) < 0.01 && p5c?.slice(1).every(onSquare),
    "a grid line started on a line's body is linked to it where it starts", { points: p5c, source: l5c?.points?.[0]?.sourceId, t: l5c?.points?.[0]?.sourceT })

  p.check(l5d?.points?.at(-1)?.sourceId === fixtures.lineC && key(p5d?.at(-1)) === key([2800, 800]) && Math.abs((l5d?.points?.at(-1)?.sourceT ?? 0) - 0.75) < 0.01 && p5d?.every(onSquare),
    "a grid line ending on a line's body is linked to it at the grid corner on that line", { points: p5d, source: l5d?.points?.at(-1)?.sourceId, t: l5d?.points?.at(-1)?.sourceT })

  // L7: straight lines with corners, through the API.
  const corner = await gm.evaluate(async (api) => {
    const a = eval(api)
    const s1 = a.symbol({ x: 100, y: 1500 }), s2 = a.symbol({ x: 500, y: 1900 })
    await a.add([s1, s2])
    const path = a.line({ from: s1.id, to: s2.id, via: [[500, 1500]], smooth: false })
    const curve = a.line({ from: [2000, 1500], to: [2400, 1900], via: [[2400, 1500]] })
    const rough = a.line({ from: [2000, 1000], to: [2400, 1300], via: [[2400, 1000]], smooth: false, style: 'rough' })
    await a.add([path, curve, rough])
    const wp = a.waypoint({ line: path.id, t: 0.75 })
    await a.add(wp)
    await new Promise(r => setTimeout(r, 1000))
    const saved = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? [])
    const w = canvas.pczm.objects.find(o => o.id === wp.id)
    return {
      s1: s1.id, s2: s2.id, path: path.id,
      pathSmooth: saved.find(o => o.id === path.id)?.smooth ?? null, pathPoints: saved.find(o => o.id === path.id)?.points?.length,
      curveSmooth: saved.find(o => o.id === curve.id)?.smooth ?? null,
      waypoint: w?.point?.point?.map(v => Math.round(v))
    }
  }, API).catch(err => ({ error: String(err?.message ?? err) }))
  p.check(!corner.error && corner.pathSmooth === null && corner.pathPoints === 3 && corner.curveSmooth === true,
    'api.line with via and smooth: false saves a straight line with a corner; with via alone it is still a curve', corner)
  p.check(key(corner.waypoint) === key([500, 1700]), 'a waypoint at t 0.75 of a straight line with a corner sits on its second segment', corner)

  await tool(gm, 'selectObject')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, xy(505, 1800))
  const picked = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  p.check(picked.length === 1 && picked[0] === corner.path, "a click on a straight line's second segment picks it", { picked })

  const route = await gm.evaluate(async ({ s1, s2 }) => {
    const L = canvas.pczm
    L.setSelection(...L.objects.filter(o => o.id === s1 || o.id === s2))
    await new Promise(r => setTimeout(r, 600))
    return L.routes?.shown?.route?.points?.map(pt => pt.map(v => Math.round(v))) ?? null
  }, corner)
  p.check(corner.pathSmooth === null && !!route?.some(pt => key(pt) === key([500, 1500])), 'a travel route along a straight line with a corner passes the corner', { route })

  // L6: on a hex grid, corner to corner.
  await viewScene(gm, hexId)
  await tool(gm, 'drawLine')
  await setToggle(gm, 'toggle-grid', true)
  const hexPts = await gm.evaluate(() => {
    const g = canvas.grid
    return [g.getCenterPoint({ i: 4, j: 4 }), g.getCenterPoint({ i: 4, j: 8 }), g.getCenterPoint({ i: 7, j: 8 })].map(c => ({ x: c.x + 7, y: c.y + 5 }))
  })
  before = (await lines(gm)).length
  await dragThrough(gm, hexPts)
  const l6 = await newLine(gm, before)
  const hex = await gm.evaluate((points) => {
    if (!points?.length) return null
    const g = canvas.grid
    const edge = Math.max(g.sizeX, g.sizeY) / 2
    const corner = (p) => g.getVertices(g.getOffset({ x: p[0], y: p[1] })).some(v => Math.hypot(v.x - p[0], v.y - p[1]) < 0.5)
    const steps = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
    return { count: points.length, corners: points.every(corner), oneEdge: steps.every(d => Math.abs(d - edge) < 0.5), edge, steps: steps.map(d => Math.round(d * 10) / 10) }
  }, l6?.points?.map(pt => pt.point))
  p.check(hex?.count >= 3 && hex.corners && hex.oneEdge, 'on a hex grid every point of a grid line is a corner, one edge from the next', hex)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
