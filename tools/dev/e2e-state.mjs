#!/usr/bin/env node
// dev:state: the layer's state holds across redraws, tool changes and windows (review #2).
// - A canvas redraw that restores Point Crawl and Zone Maps restores its tool too: its option bar, and its keys
//   (H hides and R reveals again).
// - A tool switched twice in one moment leaves no option bar of the first behind.
// - A tool change in the middle of a drag ends the drag cleanly: no error, nothing half-moved.
// - A drag released off the canvas leaves the map as the Scene holds it (PIXI still delivers the
//   release, so the drop happens; kept as a regression check).
// - The right-click menu closes with Escape (which then does not open Foundry's main menu) and with a
//   click elsewhere.
// - A label being edited when another Gamemaster saves keeps the edit.
// - The scene settings window, left open while another Scene is viewed, never writes the first
//   Scene's settings into the second.
// - Hide and Reveal in the menu change only the selected objects that need it, and record an edit only
//   when something changes; H and R with nothing to change record nothing and keep what can be redone.
// - Leaving the layer in the middle of a move cancels it: the symbol goes back where the Scene has it,
//   and a save another Gamemaster made during the move is taken in then.
import { PROBE_TAG, at, clickAt, probe, probeScene, screenAt, scaled, sweep, tool, until, viewScene, writeLabel } from './lib.mjs'

const GM2 = `${PROBE_TAG} GM2`
const FORM = '#pczm-scene-properties'
const p = probe('dev:state', { watchdogMs: 300000 })
const bars = (page) => page.evaluate(() => document.querySelectorAll('#ui-top .pczm-tool-ui').length)
const redrawCanvas = async (page) => {
  await page.evaluate(async () => { await canvas.draw() })
  await until(page, () => canvas.ready, null, { timeout: 30000 })
  await page.waitForTimeout(scaled(600))
}
/** The symbol's point on the canvas and as saved. */
const where = (page, id) => page.evaluate((id) => ({
  canvas: canvas.pczm.objects.find(o => o.id === id)?.serialized?.point?.point,
  saved: (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point?.point
}), id)
const menuOpen = (page) => page.evaluate(() => !!document.querySelector('#pczm-context-menu'))

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneA = await probeScene(p, gm, 'state A')
  const S = await at(gm, 0.3, 0.3)
  await tool(gm, 'drawSymbol')
  await clickAt(gm, S)
  const sid = await gm.evaluate(() => canvas.pczm.objects[0]?.id)
  p.check(!!sid, 'a symbol to work on')

  // 1. A redraw restores the tool.
  await tool(gm, 'drawLine')
  await redrawCanvas(gm)
  const restored = { tool: await gm.evaluate(() => canvas.pczm.activeTool === canvas.pczm.tools.drawLine), bars: await bars(gm) }
  p.check(restored.tool && restored.bars === 1, "after a canvas redraw the line tool is active again, with its option bar", restored)
  await tool(gm, 'selectObject')
  await clickAt(gm, S)
  await redrawCanvas(gm)
  await gm.evaluate(() => document.activeElement?.blur?.())
  await gm.evaluate((id) => canvas.pczm.setSelection(canvas.pczm.objects.find(o => o.id === id)), sid)
  await gm.keyboard.press('h')
  await gm.waitForTimeout(scaled(800))
  const hidden = await gm.evaluate((id) => canvas.pczm.objects.find(o => o.id === id)?.isRevealed, sid)
  p.check(hidden === false, 'and after a redraw H hides the selected symbol', hidden)
  // H's save first, so the saved state below can only be R's.
  const savedHidden = await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.isRevealed === false, sid, { timeout: 5000 })
  const beforeR = await gm.evaluate(() => canvas.pczm.undoHistory.length)
  await gm.keyboard.press('r')
  await gm.waitForTimeout(scaled(500))
  const byR = await until(gm, (id) => {
    const L = canvas.pczm
    const saved = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.isRevealed
    const live = L.objects.find(o => o.id === id)?.isRevealed
    return live === true && saved === true ? { live, saved, records: L.undoHistory.length } : null
  }, sid, { timeout: 5000 })
  p.check(!!savedHidden && !!byR && byR.records === beforeR + 1, 'and R reveals it again, saved, as one edit', { savedHidden, byR, beforeR })

  // 2. Two tool changes in one moment.
  await gm.evaluate(() => {
    canvas.pczm.activateTool('drawLine')
    canvas.pczm.activateTool('selectObject')
  })
  await gm.waitForTimeout(scaled(1500))
  p.check(await bars(gm) === 0, 'switching to the line tool and straight on leaves no line option bar behind', await bars(gm))
  await tool(gm, 'selectObject')

  // 3. A tool change mid-drag.
  const e0 = p.errors.length
  const before = await where(gm, sid)
  await clickAt(gm, S)
  const c = await screenAt(gm, S)
  await gm.mouse.move(c.x, c.y)
  await gm.mouse.down()
  await gm.mouse.move(c.x + 40, c.y + 20, { steps: 6 })
  await gm.mouse.move(c.x + 80, c.y + 40, { steps: 6 })
  await gm.keyboard.press('l')
  await gm.waitForTimeout(scaled(400))
  await gm.mouse.move(c.x + 120, c.y + 60, { steps: 6 })
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(800))
  const midSelect = await where(gm, sid)
  p.check(p.errors.length === e0, 'switching to the line tool in the middle of a move raises no error', p.errors.slice(e0, e0 + 2))
  p.check(JSON.stringify(midSelect.canvas) === JSON.stringify(before.saved) && JSON.stringify(midSelect.saved) === JSON.stringify(before.saved),
    'and the symbol is where it was, on the canvas and in the Scene', { before, after: midSelect })
  const e1 = p.errors.length
  const L0 = await at(gm, 0.6, 0.6)
  const l = await screenAt(gm, L0)
  await gm.mouse.move(l.x, l.y)
  await gm.mouse.down()
  await gm.mouse.move(l.x + 60, l.y, { steps: 6 })
  await gm.keyboard.press('v')
  await gm.waitForTimeout(scaled(400))
  await gm.mouse.move(l.x + 120, l.y + 30, { steps: 6 })
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(800))
  const midLine = await where(gm, sid)
  const lines = await gm.evaluate(() => canvas.pczm.objects.filter(o => o.constructor.type === 'line').length)
  p.check(p.errors.length === e1 && JSON.stringify(midLine.canvas) === JSON.stringify(before.saved) && lines === 0,
    'switching to the select tool in the middle of a line draws nothing, moves nothing, raises no error', { errors: p.errors.slice(e1, e1 + 2), midLine, lines })

  // 4. A drag that leaves the canvas.
  await tool(gm, 'selectObject')
  await clickAt(gm, S)
  const c2 = await screenAt(gm, S)
  await gm.mouse.move(c2.x, c2.y)
  await gm.mouse.down()
  await gm.mouse.move(c2.x + 60, c2.y + 30, { steps: 8 })
  const side = await gm.evaluate(() => { const r = document.querySelector('#sidebar')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null })
  await gm.mouse.move(side?.x ?? 1590, side?.y ?? 500, { steps: 12 })
  await gm.mouse.up()
  await gm.mouse.move(c2.x - 100, c2.y + 100, { steps: 12 })
  await gm.waitForTimeout(scaled(1000))
  const out = await where(gm, sid)
  p.check(JSON.stringify(out.canvas) === JSON.stringify(out.saved), 'a move released off the canvas leaves the symbol where the Scene has it', out)

  // 5. The right-click menu.
  await tool(gm, 'selectObject')
  await gm.evaluate((id) => canvas.pczm.setSelection(canvas.pczm.objects.find(o => o.id === id)), sid)
  await clickAt(gm, S, { button: 'right' })
  const opened = await until(gm, () => !!document.querySelector('#pczm-context-menu'), null, { timeout: 5000 })
  await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(600))
  const esc = { menu: await menuOpen(gm), mainMenu: await gm.evaluate(() => !!ui.menu?.rendered) }
  p.check(opened && !esc.menu && !esc.mainMenu, 'Escape closes the right-click menu, and does not open the main menu', { opened, ...esc })
  if (esc.mainMenu) await gm.evaluate(() => ui.menu.close())
  // A menu that appears where the pointer is not (the pointer moved on while its template loaded)
  // gets no mouseleave: it must close some other way.
  const openAway = async () => {
    const far = await gm.evaluate((pt) => {
      const s = canvas.clientCoordinatesFromCanvas(pt)
      return { x: s.x - 350, y: s.y - 250 }
    }, S)
    await gm.mouse.move(far.x, far.y, { steps: 8 })
    await gm.evaluate((pt) => canvas.pczm.tools.selectObject.onClickRight({ interactionData: { origin: pt } }), S)
    await until(gm, () => !!document.querySelector('#pczm-context-menu'), null, { timeout: 5000 })
    return far
  }
  const far = await openAway()
  await gm.mouse.move(far.x + 20, far.y + 10, { steps: 4 })
  await gm.waitForTimeout(scaled(500))
  p.check(!(await menuOpen(gm)), 'a menu that appeared away from the pointer closes as the pointer moves on the canvas', await menuOpen(gm))
  await gm.evaluate(async () => { for (const app of [...foundry.applications.instances.values()]) if (app.id === 'pczm-context-menu') await app.close({ animate: false }) })
  const far2 = await openAway()
  await gm.mouse.down()
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(500))
  p.check(!(await menuOpen(gm)), 'and a click on the canvas closes it', { at: far2, open: await menuOpen(gm) })
  await gm.evaluate(async () => { for (const app of [...foundry.applications.instances.values()]) if (app.id === 'pczm-context-menu') await app.close({ animate: false }) })

  // 6. A label edit while another Gamemaster saves.
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 4 }) }, GM2)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, GM2))
  const gm2 = await p.pageAs(GM2)
  await viewScene(gm2, sceneA)
  const T = await at(gm, 0.5, 0.75)
  await writeLabel(gm, T, 'Old Ford')
  await tool(gm, 'selectObject')
  await clickAt(gm, T, { clicks: 2 })
  await gm.waitForSelector('textarea.pczm-text-content', { timeout: scaled(10000) })
  await gm2.evaluate(() => {
    const r = canvas.dimensions.sceneRect
    const data = { type: 'symbol', isRevealed: true, point: { point: [r.x + r.width * 0.8, r.y + r.height * 0.3] }, symbol: 'curiosity' }
    const o = CONFIG.pczm.objectTypes.symbol.create(data)
    o.deserialize({ ...data, id: o.id }, {})
    canvas.pczm.addObject(o)
  })
  await until(gm, () => canvas.pczm.objects.length >= 3, null, { timeout: 8000 })
  await gm.fill('textarea.pczm-text-content', 'New Ford')
  await gm.keyboard.press('Enter')
  await gm.waitForTimeout(scaled(1500))
  const label = await gm.evaluate(() => ({
    canvas: canvas.pczm.objects.filter(o => o.constructor.type === 'text').map(o => o.text),
    saved: (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'text').map(o => o.text)
  }))
  p.check(label.canvas.join() === 'New Ford' && label.saved.join() === 'New Ford', "a label edited while another Gamemaster saves keeps the new text, on the canvas and in the Scene", label)

  // 7. The settings window across Scenes.
  await gm.evaluate(async () => {
    canvas.pczm.color = '#00aa00'
    canvas.pczm.redraw()
    await canvas.pczm.dataChanged()
  })
  await tool(gm, 'selectObject')
  await gm.locator('#scene-controls [data-tool="pczmSettings"]').first().click()
  await gm.waitForSelector(`${FORM} select[name="labelFont"]`, { timeout: scaled(10000) })
  // Viewed without the probe helpers, which close every framed window on the way.
  const sceneB = await gm.evaluate(async (name) => (await foundry.documents.Scene.create({
    name, width: 3000, height: 2000, padding: 0, grid: { type: 0 }, navigation: false
  })).id, `${PROBE_TAG} state B`)
  p.cleanup(() => gm.evaluate(async (id) => { await game.scenes.get(id)?.delete() }, sceneB))
  await gm.evaluate(async (id) => { await game.scenes.get(id).view() }, sceneB)
  await until(gm, (id) => canvas.ready && canvas.scene?.id === id, sceneB, { timeout: 60000 })
  await gm.waitForTimeout(scaled(800))
  const stillOpen = await gm.evaluate((FORM) => !!document.querySelector(`${FORM} select[name="labelFont"]`), FORM)
  if (stillOpen) {
    const other = await gm.evaluate((FORM) => [...document.querySelectorAll(`${FORM} select[name="labelFont"] option`)].map(o => o.value).find(v => v !== canvas.pczm.labelFont), FORM)
    await gm.selectOption(`${FORM} select[name="labelFont"]`, other)
    await gm.waitForTimeout(scaled(1200))
  }
  const b = await gm.evaluate(() => ({ saved: canvas.pczm.constructor.readFlag(canvas.scene)?.color ?? null, shown: canvas.pczm.color }))
  p.check(stillOpen, 'the settings window is still open after another Scene is viewed', stillOpen)
  p.check(b.saved !== '#00aa00' && b.shown !== '#00aa00', "and a change in it never gives that Scene the first Scene's color", b)
  await gm.evaluate(async () => { for (const app of [...foundry.applications.instances.values()]) if (app.id === 'pczm-scene-properties') await app.close({ animate: false }) })
  // 8. Hide and reveal, from the menu and by key. The menu changes only the selected objects that need
  // it, and records an edit only when something changes. H and R set every selected object; with
  // nothing to change they record nothing either, and what can be redone stays.
  await probeScene(p, gm, 'state C')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await tool(gm, 'selectObject')
  const [shown1, shown2, hidden1] = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    return api.add([
      api.symbol({ x: 800, y: 600, revealed: true }),
      api.symbol({ x: 1100, y: 600, revealed: true }),
      api.symbol({ x: 1400, y: 600, revealed: false })
    ])
  })
  const trio = [shown1, shown2, hidden1]
  const shownState = (page) => page.evaluate((ids) => {
    const L = canvas.pczm
    const s = L.constructor.readFlag(canvas.scene)?.objects ?? []
    return {
      live: ids.map(id => L.objects.find(o => o.id === id)?.isRevealed ?? null),
      saved: ids.map(id => s.find(o => o.id === id)?.isRevealed ?? null),
      records: L.undoHistory.length,
      redo: L.redoHistory.length,
      last: (L.undoHistory.at(-1)?.changes ?? []).map(c => c.id).sort()
    }
  }, trio)
  const pick = (...ids) => gm.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
  /** Right-click on the first symbol with these selected, and pick Hide (left) or Reveal (right). */
  const fromMenu = async (option, ...ids) => {
    await pick(...ids)
    await clickAt(gm, { x: 800, y: 600 }, { button: 'right' })
    await until(gm, () => !!document.querySelector('#pczm-context-menu'), null, { timeout: 5000 })
    const item = gm.locator(`.pczm-menu [data-option="${option}"]`).first()
    const has = await item.count()
    if (has) await item.click()
    await gm.waitForTimeout(scaled(600))
    return has > 0
  }
  /** Wait until the saved flags are these. */
  const savedAs = (want) => until(gm, ({ ids, want }) => {
    const s = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    return JSON.stringify(ids.map(id => s.find(o => o.id === id)?.isRevealed ?? null)) === JSON.stringify(want)
  }, { ids: trio, want }, { timeout: 5000 })
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  await savedAs([true, true, false])
  const m0 = await shownState(gm)
  const hid = await fromMenu('left', shown1, hidden1)
  await savedAs([false, true, false])
  const m1 = await shownState(gm)
  p.check(hid && same(m1.live, [false, true, false]) && same(m1.saved, [false, true, false]) && m1.records === m0.records + 1 && same(m1.last, [shown1]),
    "the menu's Hide on a shown and a hidden symbol hides the shown one, saved, as one edit naming only it", { m0, m1 })
  const hidAgain = await fromMenu('left', shown1, hidden1)
  const m2 = await shownState(gm)
  p.check(hidAgain && same(m2, m1), "Hide again, on symbols already hidden, changes nothing and records nothing", { m1, m2 })
  const shown = await fromMenu('right', shown1, hidden1)
  await savedAs([true, true, true])
  const m3 = await shownState(gm)
  p.check(shown && same(m3.live, [true, true, true]) && m3.records === m2.records + 1 && same(m3.last, [shown1, hidden1].sort()),
    "the menu's Reveal shows both, as one edit naming both", m3)
  const shownAgain = await fromMenu('right', shown1, hidden1)
  const m4 = await shownState(gm)
  p.check(shownAgain && same(m4, m3), 'Reveal again, on symbols already shown, changes nothing and records nothing', { m3, m4 })

  // Something to redo, which a key press that changes nothing must leave.
  await gm.evaluate(() => document.activeElement?.blur?.())
  await gm.keyboard.press('Control+z')
  await savedAs([false, true, false])
  const k0 = await shownState(gm)
  p.check(k0.redo === 1 && k0.records === m4.records - 1, 'Ctrl+Z takes the Reveal back, and it can be redone', k0)
  await pick(shown1, hidden1)
  await gm.evaluate(() => document.activeElement?.blur?.())
  await gm.keyboard.press('h')
  await gm.waitForTimeout(scaled(600))
  const k1 = await shownState(gm)
  const hidUndone = await fromMenu('left', shown1, hidden1)
  const k2 = await shownState(gm)
  await pick(shown2)
  await gm.evaluate(() => document.activeElement?.blur?.())
  await gm.keyboard.press('r')
  await gm.waitForTimeout(scaled(600))
  const k3 = await shownState(gm)
  p.check(hidUndone && same(k1, k0) && same(k2, k0) && same(k3, k0),
    'H on hidden symbols, Hide from the menu on them, and R on a shown one change nothing, record nothing and keep the redo', { k0, k1, k2, k3 })
  await pick(shown2, hidden1)
  await gm.keyboard.press('h')
  await savedAs([false, false, false])
  const k4 = await shownState(gm)
  p.check(same(k4.live, [false, false, false]) && k4.records === k0.records + 1 && same(k4.last, [shown2]) && k4.redo === 0,
    'H on a shown and a hidden symbol hides the shown one, as one edit naming only it, and nothing is left to redo', k4)
  await pick(...trio)
  await gm.keyboard.press('r')
  await savedAs([true, true, true])
  const k5 = await shownState(gm)
  p.check(same(k5.live, [true, true, true]) && k5.records === k4.records + 1 && same(k5.last, [...trio].sort()),
    'R on all three shows them, as one edit naming all three', k5)

  // 9. The layer left in the middle of a move (a macro, another module or a canvas redraw can do it
  // while the button is held). Another Gamemaster's save comes in during the move: it is written to
  // the Scene here and handed to the layer as the updateScene hook hands one over (the hook leaves
  // this client's own saves alone).
  await tool(gm, 'selectObject')
  await pick(shown2)
  const s0 = await where(gm, shown2)
  await gm.evaluate(() => document.activeElement?.blur?.())
  const ms = await screenAt(gm, { x: 1100, y: 600 })
  await gm.mouse.move(ms.x, ms.y)
  await gm.mouse.down()
  await gm.mouse.move(ms.x + 40, ms.y + 30, { steps: 6 })
  await gm.mouse.move(ms.x + 80, ms.y + 60, { steps: 6 })
  const remote = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const data = { ...api.symbol({ x: 2400, y: 1500 }), sort: 1000 }
    await canvas.scene.update({ [`flags.point-crawl-and-zone-maps.objects.${data.id}`]: data }, { diff: false, render: false })
    canvas.pczm._mergeRemote({ objects: { [data.id]: data } })
    return { id: data.id, dragging: !!canvas.pczm.interactionData?.isDragging, shown: canvas.pczm.objects.some(o => o.id === data.id) }
  })
  const moving = await where(gm, shown2)
  await gm.evaluate(() => ui.controls.activate({ control: 'tokens' }))
  await gm.waitForTimeout(scaled(400))
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(400))
  const left = {
    symbol: await where(gm, shown2),
    remote: await gm.evaluate((id) => canvas.pczm.objects.some(o => o.id === id), remote.id)
  }
  p.check(remote.dragging && !same(moving.canvas, s0.canvas) && same(left.symbol.canvas, s0.canvas) && same(left.symbol.saved, s0.saved),
    'leaving the layer in the middle of a move puts the symbol back where the Scene has it', { s0, moving, left: left.symbol, remote })
  p.check(remote.dragging && !remote.shown && left.remote,
    'and a save another Gamemaster made during the move is on the canvas once the layer is left', { remote, left })
  await tool(gm, 'selectObject')
} catch (err) {
  await p.threw(err)
}
await p.finish()
