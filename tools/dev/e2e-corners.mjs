#!/usr/bin/env node
// dev:corners: a zone drawn corner by corner. With the zone tool, a click on empty map places the
// first corner and each click the next, with a preview to the pointer; a double-click, Enter or a click
// on the first corner finishes (3 corners at least), even a double-click whose second press slips a few
// pixels, and an API edit made while that press is held goes on once it is let go; a double-click on the
// first corner finishes too, and its second press, also one that slips, leaves the new zone as it is; Backspace takes back a
// corner; Escape cancels.
// A drag still draws a rectangle, and an existing zone's corners are edited as before.
import { clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, screenAt, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:corners', { watchdogMs: 360000 })

const zones = (page) => page.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'zone'))
const round = (pts) => (pts ?? []).map(pt => pt.map(Math.round))
const newZone = async (page, before) => {
  const got = await until(page, (n) => {
    const a = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'zone')
    return a.length > n ? a[a.length - 1] : null
  }, before, { timeout: 8000 }).catch(() => null)
  return got || null
}
const previewCount = (page) => page.evaluate(() => canvas.pczm.preview?.children?.length ?? 0)
const clicks = async (page, points) => { for (const pt of points) await clickAt(page, pt) }

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'corners')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await tool(gm, 'drawZone')
  await gm.waitForTimeout(scaled(600))
  const pattern = await gm.evaluate(() => {
    const b = document.querySelector('#pczm-tool-options [data-area-pattern="dots"]')
    b?.click()
    return b ? 'dots' : null
  })
  await gm.waitForTimeout(scaled(300))

  // A trapezoid: three clicks and a double-click.
  const trapezoid = [[700, 900], [1500, 900], [1300, 500], [900, 500]]
  let n = (await zones(gm)).length
  await clicks(gm, trapezoid.slice(0, 2).map(([x, y]) => ({ x, y })))
  const drafting = await previewCount(gm)
  await clickAt(gm, { x: trapezoid[2][0], y: trapezoid[2][1] })
  await gm.mouse.move(400, 300)
  await gm.waitForTimeout(scaled(200))
  await p.shot(gm, 'drafting')
  await clickAt(gm, { x: trapezoid[3][0], y: trapezoid[3][1] }, { clicks: 2 })
  const trap = await newZone(gm, n)
  p.check(drafting > 0, 'after two clicks the tool shows a preview', drafting)
  p.check(!!trap && JSON.stringify(round(trap.points)) === JSON.stringify(trapezoid) && trap.pattern === (pattern ?? trap.pattern),
    'three clicks and a double-click draw a trapezoid with exactly those corners, in the picked pattern', trap && { points: round(trap.points), pattern: trap.pattern })
  const selected = await gm.evaluate((id) => canvas.pczm.selection.map(o => o.id).includes(id), trap?.id)
  p.check(selected, 'the new zone is selected')

  // Enter finishes.
  n = (await zones(gm)).length
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clicks(gm, [{ x: 2000, y: 500 }, { x: 2400, y: 500 }, { x: 2200, y: 800 }])
  await gm.keyboard.press('Enter')
  const tri = await newZone(gm, n)
  p.check(!!tri && tri.points.length === 3, 'three clicks and Enter draw a triangle', tri && round(tri.points))

  // A click on the first corner closes the shape.
  n = (await zones(gm)).length
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clicks(gm, [{ x: 700, y: 1300 }, { x: 1100, y: 1300 }, { x: 900, y: 1600 }, { x: 702, y: 1302 }])
  const closed = await newZone(gm, n)
  p.check(!!closed && closed.points.length === 3, 'a click on the first corner closes the shape', closed && round(closed.points))

  // So does a double-click on it: the second press lands on the new zone's corner, and leaves it.
  n = (await zones(gm)).length
  await gm.evaluate(() => canvas.pczm.setSelection())
  const four = [[1200, 1300], [1500, 1300], [1500, 1700], [1200, 1700]]
  await clicks(gm, four.map(([x, y]) => ({ x, y })))
  await clickAt(gm, { x: 1201, y: 1301 }, { clicks: 2 })
  await gm.waitForTimeout(scaled(600))
  const twice = await newZone(gm, n)
  p.check(!!twice && JSON.stringify(round(twice.points)) === JSON.stringify(four) && (await zones(gm)).length === n + 1,
    'a double-click on the first corner closes the shape too, with all its corners kept', twice && round(twice.points))

  // Escape cancels.
  n = (await zones(gm)).length
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clicks(gm, [{ x: 1600, y: 1300 }, { x: 2000, y: 1300 }])
  await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(600))
  const afterEscape = (await zones(gm)).length
  p.check(afterEscape === n && (await previewCount(gm)) === 0, 'Escape cancels the shape: no zone, no preview', { afterEscape, n })

  // Backspace takes back a corner.
  n = (await zones(gm)).length
  await clicks(gm, [{ x: 1600, y: 1500 }, { x: 2000, y: 1500 }, { x: 2000, y: 1800 }, { x: 2300, y: 1900 }])
  await gm.keyboard.press('Backspace')
  await gm.waitForTimeout(scaled(200))
  await gm.keyboard.press('Enter')
  const back = await newZone(gm, n)
  p.check(!!back && back.points.length === 3 && !round(back.points).some(([x, y]) => x === 2300 && y === 1900), 'Backspace takes back the last corner', back && round(back.points))

  // A drag still draws a rectangle.
  n = (await zones(gm)).length
  await gm.evaluate(() => canvas.pczm.setSelection())
  await dragThrough(gm, [{ x: 2500, y: 400 }, { x: 2700, y: 600 }, { x: 2900, y: 800 }])
  const rect = await newZone(gm, n)
  const isRect = !!rect && rect.points.length === 4 && new Set(rect.points.map(pt => Math.round(pt[0]))).size === 2 && new Set(rect.points.map(pt => Math.round(pt[1]))).size === 2
  p.check(isRect, 'a drag still draws a rectangle', rect && round(rect.points))

  // One click on empty map, then a click on a zone's edge: that zone is selected, nothing drawn.
  n = (await zones(gm)).length
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, { x: 2600, y: 1300 })
  await clickAt(gm, { x: 1100, y: 900 })
  await gm.waitForTimeout(scaled(400))
  const picked = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  p.check(picked.length === 1 && picked[0] === trap?.id && (await zones(gm)).length === n, 'one corner, then a click on a zone\'s edge, selects that zone and draws nothing', picked)

  // Its corners are still edited as before: a double-click on its edge adds one.
  await clickAt(gm, { x: 1400, y: 700 }, { clicks: 2 })
  const grown = await until(gm, (id) => ((canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.points?.length ?? 0) === 5, trap?.id, { timeout: 8000 }).catch(() => false)
  p.check(!!grown, "a double-click on a selected zone's edge still adds a corner")

  // Undo, reload.
  n = (await zones(gm)).length
  await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.undo() })
  await gm.waitForTimeout(scaled(600))
  const undone = await gm.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.points?.length, trap?.id)
  p.check(undone === 4, 'one undo takes the added corner back', undone)
  await reload(gm)
  await viewScene(gm, sceneId)
  await until(gm, (n) => canvas.pczm.objects.filter(o => o.constructor.type === 'zone').length === n, n)
  const kept = await gm.evaluate((id) => canvas.pczm.objects.find(o => o.id === id)?.points?.map(pt => pt.map(Math.round)), trap?.id)
  p.check(JSON.stringify(kept) === JSON.stringify(trapezoid), 'the trapezoid is the same after a reload', kept)

  // A double-click on the last corner whose second press slips 6 px before it is let go: still the
  // double-click that finishes the shape, with no extra corner. An API edit made while the slipped
  // press is held waits for it, and goes on once it is let go.
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await tool(gm, 'drawZone')
  await gm.waitForTimeout(scaled(300))
  await gm.evaluate(() => canvas.pczm.setSelection())
  n = (await zones(gm)).length
  const square = [[2450, 1050], [2850, 1050], [2850, 1450], [2450, 1450]]
  await clicks(gm, square.slice(0, 3).map(([x, y]) => ({ x, y })))
  const ws = await screenAt(gm, { x: square[3][0], y: square[3][1] })
  // The double click's window is 250 ms of real time, and the API call below takes some of it: the
  // first click is kept as the last one, its timer stopped, until the second is let go.
  await gm.evaluate(() => canvas.stage.once('mouseup', () => { window.__pczmClick = canvas.pczm.pointer.lastInteractionData }))
  await gm.mouse.move(ws.x, ws.y)
  await gm.mouse.down()
  await gm.mouse.up()
  const held = await gm.evaluate(() => {
    const click = window.__pczmClick
    if (!click) return false
    clearTimeout(click.timer)
    canvas.pczm.pointer.lastInteractionData = click
    return true
  })
  await gm.mouse.down()
  await gm.mouse.move(ws.x + 6, ws.y + 2, { steps: 3 })
  const waiting = await gm.evaluate(() => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const sr = canvas.dimensions.sceneRect
    window.__pczmSlipEdit = 'waiting'
    api.add(api.symbol({ x: sr.x + 300, y: sr.y + 300 })).then(() => { window.__pczmSlipEdit = 'done' }, err => { window.__pczmSlipEdit = String(err?.message ?? err) })
    return canvas.pczm.interactionData?.isDragging === true
  })
  await gm.mouse.up()
  const slipped = await newZone(gm, n)
  const slipEdit = await until(gm, () => window.__pczmSlipEdit !== 'waiting' && window.__pczmSlipEdit, null, { timeout: 8000 }).catch(() => 'waiting')
  p.check(!!slipped && JSON.stringify(round(slipped.points)) === JSON.stringify(square),
    'a double-click whose second press slips 6 px before it is let go still finishes the shape, with no corner added', slipped && round(slipped.points))
  p.check(held && waiting && slipEdit === 'done',
    'an API edit made while the slipped press is held goes on once it is let go', { held, waiting, slipEdit })

  // The same on the first corner, which the first click closes the shape at: the second press, slipped,
  // neither moves the new zone's corner nor draws.
  await gm.evaluate(() => canvas.pczm.setSelection())
  n = (await zones(gm)).length
  const kite = [[2450, 1550], [2850, 1550], [2850, 1850], [2450, 1850]]
  const steps = await gm.evaluate(() => canvas.pczm.undoHistory.length)
  await clicks(gm, kite.map(([x, y]) => ({ x, y })))
  const ks = await screenAt(gm, { x: kite[0][0], y: kite[0][1] })
  await gm.mouse.move(ks.x, ks.y, { steps: 3 })
  await gm.mouse.down()
  await gm.mouse.up()
  await gm.mouse.down()
  await gm.mouse.move(ks.x + 12, ks.y + 14, { steps: 4 })
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(800))
  const slid = await newZone(gm, n)
  const after = await gm.evaluate(() => ({ steps: canvas.pczm.undoHistory.length, live: canvas.pczm.selection[0]?.points?.[0]?.map(Math.round) ?? null, preview: canvas.pczm.tools.drawZone.drafting }))
  p.check(!!slid && JSON.stringify(round(slid.points)) === JSON.stringify(kite) && (await zones(gm)).length === n + 1 && after.steps === steps + 1 && JSON.stringify(after.live) === JSON.stringify(kite[0]),
    "a double-click on the first corner whose second press slips leaves the new zone as drawn, one undo step", { points: slid && round(slid.points), steps: after.steps - steps, live: after.live })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
