#!/usr/bin/env node
// dev:nudge: the arrow keys move the selection (ROADMAP 7.8).
// - One press moves a selected symbol by one pixel, and the line and the label linked to it follow;
//   with Shift, by ten.
// - A burst of presses is saved once, as one edit that one undo takes back.
// - With nothing selected, the arrow keys still pan the canvas, as core does.
// - An edit made at once after a nudge (a scene settings save, H, a drag) is an undo step of its own,
//   and the nudge is one too.
// - A move cut short by a tool change leaves the arrow keys nudging.
// - A drag begun at once on the spot of a click is a drag, not a double click: it is saved as an undo
//   step, and the arrow keys nudge after it.
import { clickAt, dragThrough, moduleWarnings, probe, probeScene, scaled, screenAt, sweep, tool, until } from './lib.mjs'

const p = probe('dev:nudge', { watchdogMs: 240000 })

const A = { x: 800, y: 800 }
const B = { x: 1500, y: 800 }

const live = (page, ids) => page.evaluate((ids) => {
  const L = canvas.pczm
  const get = (id) => L.objects.find(o => o.id === id)
  return {
    a: get(ids.a)?.point.point.map(v => Math.round(v * 100) / 100),
    lineStart: get(ids.road)?.points[0].point.map(v => Math.round(v * 100) / 100),
    lineLinked: get(ids.road)?.points[0].sourceObject === get(ids.a),
    label: get(ids.label)?.point.point.map(v => Math.round(v * 100) / 100)
  }
}, ids)
const savedA = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point.point, id)
const press = async (page, key, times = 1) => {
  for (let i = 0; i < times; i++) await page.keyboard.press(key)
  await page.waitForTimeout(scaled(150))
}

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await probeScene(p, gm, 'nudge')
  const ids = await gm.evaluate(async ({ A, B }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [a, b] = await api.add([api.symbol({ x: A.x, y: A.y, symbol: 'minor-site' }), api.symbol({ x: B.x, y: B.y, symbol: 'minor-site' })])
    const [road] = await api.add(api.line({ from: a, to: b }))
    const [label] = await api.add(api.label({ text: 'Greyhaven', on: a }))
    return { a, b, road, label }
  }, { A, B })

  await tool(gm, 'selectObject')
  await clickAt(gm, A)
  const before = await live(gm, ids)
  const pivot0 = await gm.evaluate(() => [canvas.stage.pivot.x, canvas.stage.pivot.y])
  await press(gm, 'ArrowRight')
  let now = await live(gm, ids)
  p.check(now.a?.[0] === before.a[0] + 1 && now.a?.[1] === before.a[1], 'one press of → moves the selected symbol one pixel right', { before: before.a, now: now.a })
  p.check(now.lineLinked && now.lineStart[0] === now.a[0] && now.label?.[0] === before.label[0] + 1, 'the line and the label linked to it follow', { before, now })
  const pivot1 = await gm.evaluate(() => [canvas.stage.pivot.x, canvas.stage.pivot.y])
  p.check(pivot1[0] === pivot0[0] && pivot1[1] === pivot0[1], 'the canvas does not pan while something is selected', { pivot0, pivot1 })
  const saved = await until(gm, ({ id, x }) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point.point[0] === x, { id: ids.a, x: before.a[0] + 1 })
  p.check(!!saved, 'the move is saved', await savedA(gm, ids.a))

  await press(gm, 'Shift+ArrowDown')
  now = await live(gm, ids)
  p.check(now.a?.[1] === before.a[1] + 10, 'Shift+↓ moves it ten pixels down', now.a)
  await gm.waitForTimeout(scaled(1200))

  // A burst, one edit.
  const start = (await live(gm, ids)).a
  const records = await gm.evaluate(() => canvas.pczm.undoHistory.length)
  await press(gm, 'ArrowLeft', 5)
  now = await live(gm, ids)
  await until(gm, ({ id, x }) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point.point[0] === x, { id: ids.a, x: start[0] - 5 })
  const added = (await gm.evaluate(() => canvas.pczm.undoHistory.length)) - records
  p.check(now.a?.[0] === start[0] - 5 && added === 1, 'five presses of ← move it five pixels, saved as one edit', { start, now: now.a, added })
  await press(gm, 'Control+z')
  await gm.waitForTimeout(scaled(500))
  now = await live(gm, ids)
  p.check(now.a?.[0] === start[0] && now.a?.[1] === start[1], 'one undo takes the whole burst back', { start, now: now.a })

  // Nothing selected: core pans.
  await gm.evaluate(() => canvas.pczm.setSelection())
  const p0 = await gm.evaluate(() => [canvas.stage.pivot.x, canvas.stage.pivot.y])
  const a0 = (await live(gm, ids)).a
  await gm.keyboard.down('ArrowRight')
  await gm.waitForTimeout(scaled(400))
  await gm.keyboard.up('ArrowRight')
  await gm.waitForTimeout(scaled(600))
  const p1 = await gm.evaluate(() => [canvas.stage.pivot.x, canvas.stage.pivot.y])
  p.check(p1[0] !== p0[0] && JSON.stringify((await live(gm, ids)).a) === JSON.stringify(a0), 'with nothing selected, → pans the canvas and moves nothing', { p0, p1 })

  // An edit straight after a nudge, inside the 400 ms a burst of presses is given. The nudge and the
  // edit are made in one evaluate, through the keys' own bindings, so both land inside the 400 ms.
  const recordCount = (page) => page.evaluate(() => canvas.pczm.undoHistory.length)
  const select = (page, id) => page.evaluate((id) => canvas.pczm.setSelection(canvas.pczm.objects.find(o => o.id === id)), id)
  /** Wait until the symbol is saved where the canvas has it (a burst's record is made 400 ms after it). */
  const settled = (page, id) => until(page, (id) => {
    const L = canvas.pczm
    const saved = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point.point
    return JSON.stringify(saved) === JSON.stringify(L.objects.find(o => o.id === id)?.serialized.point.point)
  }, id)
  const key = (name) => `point-crawl-and-zone-maps.${name}`

  // The scene settings saved at once after a nudge (as the settings window saves a change).
  await select(gm, ids.a)
  await settled(gm, ids.a)
  let a1 = (await live(gm, ids)).a
  let r0 = await recordCount(gm)
  const nudged = await gm.evaluate(async (key) => {
    const L = canvas.pczm
    const moved = game.keybindings.actions.get(key).onDown({ isShift: false })
    L.color = L.color === '#336699' ? '#993366' : '#336699'
    L.redraw()
    await L.dataChanged()
    return moved
  }, key('nudgeRight'))
  await gm.waitForTimeout(scaled(1000))
  let r1 = await recordCount(gm)
  await gm.evaluate(() => document.activeElement?.blur?.())
  await press(gm, 'Control+z')
  await gm.waitForTimeout(scaled(500))
  now = await live(gm, ids)
  p.check(r1 === r0 + 1 && now.a?.[0] === a1[0] && now.a?.[1] === a1[1],
    'a nudge followed at once by a scene settings save is still an undo step: one undo takes the nudge back', { nudged, r0, r1, before: a1, now: now.a })

  // H at once after a nudge.
  await select(gm, ids.a)
  await settled(gm, ids.a)
  r0 = await recordCount(gm)
  const pressed = await gm.evaluate(({ nudge, hide }) => {
    const context = { key: 'KeyH', isShift: false, isControl: false, isAlt: false, hasModifier: false, modifiers: [], up: false, repeat: false }
    return [game.keybindings.actions.get(nudge).onDown({ isShift: false }), game.keybindings.actions.get(hide).onDown(context)]
  }, { nudge: key('nudgeRight'), hide: key('hideObjects') })
  await gm.waitForTimeout(scaled(1000))
  r1 = await recordCount(gm)
  p.check(r1 === r0 + 2, 'a nudge and then at once H are two undo steps, not one', { pressed, r0, r1 })
  // The symbol shown again and back where it was, for what follows.
  await gm.evaluate(async () => { await canvas.pczm.undo(); await canvas.pczm.undo() })

  // A drag before the nudge's record is made: the record is held pending (as if the press came inside
  // the 400 ms), and the drag's press must record it apart.
  await select(gm, ids.a)
  await settled(gm, ids.a)
  r0 = await recordCount(gm)
  await gm.evaluate((key) => {
    game.keybindings.actions.get(key).onDown({ isShift: false })
    canvas.pczm.recordSoon(60000)
  }, key('nudgeRight'))
  a1 = (await live(gm, ids)).a
  await dragThrough(gm, [{ x: a1[0], y: a1[1] }, { x: a1[0], y: a1[1] + 60 }, { x: a1[0], y: a1[1] + 120 }])
  await settled(gm, ids.a)
  r1 = await recordCount(gm)
  p.check(r1 === r0 + 2, 'a nudge and then a drag begun before its record was made are two undo steps', { r0, r1 })

  // A move cut short by a tool change: no drag is left behind, so → nudges again at once.
  await settled(gm, ids.a)
  await tool(gm, 'selectObject')
  const a2 = (await live(gm, ids)).a
  await clickAt(gm, { x: a2[0], y: a2[1] })
  const m = await screenAt(gm, { x: a2[0], y: a2[1] })
  await gm.mouse.move(m.x, m.y)
  await gm.mouse.down()
  await gm.mouse.move(m.x + 40, m.y + 20, { steps: 6 })
  await gm.mouse.move(m.x + 80, m.y + 40, { steps: 6 })
  await tool(gm, 'drawLine')
  await gm.mouse.up()
  await tool(gm, 'selectObject')
  await clickAt(gm, { x: a2[0], y: a2[1] })
  const q0 = await gm.evaluate(() => [canvas.stage.pivot.x, canvas.stage.pivot.y])
  await press(gm, 'ArrowRight')
  now = await live(gm, ids)
  const q1 = await gm.evaluate(() => [canvas.stage.pivot.x, canvas.stage.pivot.y])
  p.check(now.a?.[0] === a2[0] + 1 && now.a?.[1] === a2[1] && q1[0] === q0[0] && q1[1] === q0[1],
    'after a move cut short by a tool change, → nudges the selected symbol again, and does not pan', { before: a2, now: now.a, q0, q1 })

  // A drag begun at once on the spot of a click (inside 3 px and 250 ms). The click's double-click
  // window is held open: once it has closed, the click's press is put back as the last click, just
  // before the drag begins, as if the drag had come at once.
  await settled(gm, ids.a)
  const a3 = (await live(gm, ids)).a
  await gm.evaluate(() => {
    canvas.stage.once('mouseup', () => { window.__pczmClick = canvas.pczm.pointer.lastInteractionData })
  })
  await clickAt(gm, { x: a3[0], y: a3[1] })
  const closed = await until(gm, () => !!window.__pczmClick && !canvas.pczm.pointer.lastInteractionData, null, { timeout: 5000 })
  const r3 = await recordCount(gm)
  const k = await gm.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), { x: a3[0], y: a3[1] })
  await gm.mouse.move(k.x, k.y)
  await gm.evaluate(() => { canvas.pczm.pointer.lastInteractionData = window.__pczmClick })
  await gm.mouse.down()
  await gm.mouse.move(k.x, k.y + 60, { steps: 6 })
  await gm.mouse.move(k.x, k.y + 120, { steps: 6 })
  await gm.mouse.up()
  const dropped = await until(gm, ({ id, y }) => {
    const pt = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point.point
    return !!pt && Math.abs(pt[1] - y) <= 2
  }, { id: ids.a, y: a3[1] + 120 }, { timeout: 5000 })
  const r4 = await recordCount(gm)
  p.check(!!closed && !!dropped && r4 === r3 + 1,
    'a drag begun at once on the spot of a click is a drag, not a double click: the move is saved, as one undo step', { closed, before: a3, saved: await savedA(gm, ids.a), r3, r4 })
  const a4 = (await live(gm, ids)).a
  await press(gm, 'ArrowRight')
  now = await live(gm, ids)
  p.check(now.a?.[0] === a4[0] + 1 && now.a?.[1] === a4[1], 'and → still nudges the symbol after that drag', { before: a4, now: now.a })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
