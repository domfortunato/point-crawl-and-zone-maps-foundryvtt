#!/usr/bin/env node
// dev:rightclick: the right-click menu in every tool, for the object under the pointer.
// - In each of the eight tools a right-click on an object that is not selected selects it and opens its
//   menu; the tool stays the same, and nothing is drawn or placed. The menu works there: a size and a font
//   picked with the text tool active are saved, one undo step each.
// - On one of several selected objects it opens the menu for all of them; on another object it switches to
//   that one; on the empty map it opens the menu for the selection, and does nothing without one. A picture
//   under the map never takes over from a selection, but opens its own menu when nothing is selected.
// - No menu while a zone is drawn corner by corner (its corners stay), on a right drag (which pans the view),
//   for a group locked in the Layers window, or for a player's hidden object.
// - Changing tool closes the menu. The next left click in a drawing tool lets go of what a right-click
//   selected, and draws. The zone tool's corner handles follow the zone while the menu resizes it.
// - The pointer can go straight from the click to any button of the menu (a Gamemaster's symbol menu has
//   four along the top, the outer ones beyond the circle) and to either end of its rows: the menu stays.
//   Well clear of it, the menu closes.
import { PROBE_TAG, clickAt, moduleWarnings, probe, probeScene, scaled, screenAt, sweep, tool, unpaused, until, viewScene } from './lib.mjs'

const p = probe('dev:rightclick', { watchdogMs: 480000 })
const PLAYER = `${PROBE_TAG} Right Click Player`
const MODULE_ID = 'point-crawl-and-zone-maps'
const API = `game.modules.get('${MODULE_ID}').api`
const TOOLS = ['selectObject', 'adjustObject', 'drawLine', 'drawSymbol', 'drawWaypoint', 'drawZone', 'drawText', 'drawImage']

const A = { x: 600, y: 400 }
const B = { x: 600, y: 700 }
const TOWN = { x: 1200, y: 400 }
const YARD = [[1700, 300], [2500, 300], [2500, 1000], [1700, 1000]]
const IN_YARD = { x: 1800, y: 900 }
const EMPTY = { x: 1100, y: 1500 }

const savedObj = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, id)
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
/** What a right-click left: the menu, the selection, the tool, the objects, and any box it opened. */
const state = (page) => page.evaluate(() => ({
  menu: !!document.querySelector('#pczm-context-menu'),
  selected: canvas.pczm.selection.map(o => o.id).sort(),
  tool: game.activeTool,
  count: canvas.pczm.objects.length,
  boxes: document.querySelectorAll('dialog.application, .file-picker').length
}))
const closeMenu = async (page) => {
  await page.evaluate(async () => { await foundry.applications.instances.get('pczm-context-menu')?.close({ animate: false }) })
  await page.waitForTimeout(scaled(250))
}
const rightClick = async (page, point) => {
  await clickAt(page, point, { button: 'right' })
  await page.waitForTimeout(scaled(400))
  return state(page)
}
const same = (a, ...ids) => JSON.stringify(a) === JSON.stringify([...ids].sort())
const edits = (page) => page.evaluate(() => canvas.pczm.undoHistory.length)
const slider = (page, name) => page.locator(`.pczm-menu input[type="range"][name="${name}"]`)

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'rightclick')
  const playerId = await gm.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 1 })).id, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  p.cleanup(() => gm.evaluate(async (id) => { await game.settings.set(id, 'editors', []) }, MODULE_ID).catch(() => {}))
  const unlock = (page) => page.evaluate(async (id) => { await game.settings.set(id, 'groups', { hidden: [], locked: [] }) }, MODULE_ID)
  p.cleanup(() => unlock(gm).catch(() => {}))

  const ids = await gm.evaluate(async ({ api, A, B, TOWN, YARD }) => {
    const a = eval(api)
    const [first, second, town, yard, secret] = await a.add([
      a.label({ text: 'Greyhaven', x: A.x, y: A.y, size: 2 }),
      a.label({ text: 'Far Mill', x: B.x, y: B.y, size: 2 }),
      a.symbol({ x: TOWN.x, y: TOWN.y, symbol: 'major-settlement', size: 2 }),
      a.zone({ points: YARD, name: 'Yard' }),
      a.label({ text: 'Hidden Door', x: B.x, y: B.y + 300, size: 2, revealed: false })
    ])
    return { first, second, town, yard, secret }
  }, { api: API, A, B, TOWN, YARD })
  await tool(gm, 'selectObject')
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, ids.secret)
  const count = (await state(gm)).count

  // R1: every tool, on a label that is not selected.
  for (const name of TOOLS) {
    await tool(gm, name)
    await gm.evaluate(() => canvas.pczm.setSelection())
    const r = await rightClick(gm, A)
    p.check(r.menu && same(r.selected, ids.first) && r.tool === name && r.count === count && r.boxes === 0,
      `with ${name} active, a right-click on a label selects it and opens its menu; the tool stays and nothing is placed`, r)
    await closeMenu(gm)
  }

  // R2: the menu works with the text tool active.
  await tool(gm, 'drawText')
  await rightClick(gm, B)
  const e0 = await edits(gm)
  if (await slider(gm, 'size').count()) await slider(gm, 'size').fill('3')
  await gm.waitForTimeout(scaled(300))
  const e1 = await edits(gm)
  const font = gm.locator('.pczm-menu select[name="font"]')
  if (await font.count()) await font.selectOption('Orbitron')
  await gm.waitForTimeout(scaled(500))
  const e2 = await edits(gm)
  const changed = await savedObj(gm, ids.second)
  await p.shot(gm, 'text-tool-menu')
  await closeMenu(gm)
  p.check(changed?.size === 3 && changed.font === 'Orbitron' && e1 === e0 + 1 && e2 === e1 + 1,
    'with the text tool active, a size and then a font picked in one visit to the menu are saved, one undo step each', { size: changed?.size, font: changed?.font, edits: [e1 - e0, e2 - e1] })

  // R3: the selection, in the select tool.
  await tool(gm, 'selectObject')
  await select(gm, ids.first, ids.town)
  const onOne = await rightClick(gm, TOWN)
  await closeMenu(gm)
  await select(gm, ids.first, ids.town)
  const onEmpty = await rightClick(gm, EMPTY)
  await closeMenu(gm)
  p.check(onOne.menu && same(onOne.selected, ids.first, ids.town) && onEmpty.menu && same(onEmpty.selected, ids.first, ids.town),
    'with several selected, a right-click on one of them, or on the empty map, opens the menu for all of them', { onOne, onEmpty })
  await select(gm, ids.first, ids.town)
  const onOther = await rightClick(gm, IN_YARD)
  await closeMenu(gm)
  p.check(onOther.menu && same(onOther.selected, ids.yard), 'a right-click on an object that is not among them switches to it', onOther)
  await gm.evaluate(() => canvas.pczm.setSelection())
  const onNothing = await rightClick(gm, EMPTY)
  p.check(!onNothing.menu && onNothing.selected.length === 0, 'with nothing selected, a right-click on the empty map does nothing', onNothing)

  // R4: not while a zone is drawn corner by corner, and not on a right drag.
  await tool(gm, 'drawZone')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, { x: 900, y: 1300 })
  await clickAt(gm, { x: 1200, y: 1300 })
  const drafted = await rightClick(gm, A)
  const corners = await gm.evaluate(() => canvas.pczm.tools.drawZone.corners.length)
  await gm.evaluate(() => canvas.pczm.tools.drawZone.cancel())
  const afterDraft = await rightClick(gm, A)
  await closeMenu(gm)
  p.check(!drafted.menu && corners === 2 && afterDraft.menu, 'a right-click while a zone is drawn corner by corner opens no menu and keeps its corners; once it is dropped, it does', { drafted, corners, after: afterDraft.menu })
  await tool(gm, 'drawText')
  await gm.evaluate(() => canvas.pczm.setSelection())
  const c = await screenAt(gm, A)
  const pan0 = await gm.evaluate(() => [canvas.stage.pivot.x, canvas.stage.pivot.y])
  await gm.mouse.move(c.x, c.y, { steps: 3 })
  await gm.mouse.down({ button: 'right' })
  await gm.mouse.move(c.x - 90, c.y - 60, { steps: 10 })
  await gm.waitForTimeout(scaled(200))
  await gm.mouse.up({ button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const dragged = { ...await state(gm), panned: await gm.evaluate((was) => Math.abs(canvas.stage.pivot.x - was[0]) > 20, pan0) }
  const still = await rightClick(gm, A)
  await closeMenu(gm)
  p.check(!dragged.menu && dragged.selected.length === 0 && dragged.panned && still.menu, 'a right drag that starts on a label pans the view and opens no menu; a right-click there does', { dragged, still: still.menu })

  // R5: a tool change closes the menu; the next left click lets go of the label, and draws.
  await tool(gm, 'drawText')
  const opened = await rightClick(gm, A)
  await tool(gm, 'drawSymbol')
  const switched = await state(gm)
  p.check(opened.menu && !switched.menu, 'changing tool closes the menu', { opened: opened.menu, switched: switched.menu })
  const again = await rightClick(gm, A)
  // Only with the menu open: Escape opens core's main menu otherwise.
  if (again.menu) await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(300))
  await clickAt(gm, EMPTY)
  const placed = await state(gm)
  p.check(again.menu && same(again.selected, ids.first) && !placed.menu && placed.count === count + 1 && placed.selected.length === 0,
    'in the symbol tool, the left click after a right-click places a symbol and lets go of the label', { again, placed })
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(400))

  // R6: the zone tool's handles follow the zone while the menu resizes it.
  await tool(gm, 'drawZone')
  await gm.evaluate(() => canvas.pczm.setSelection())
  const onZone = await rightClick(gm, IN_YARD)
  if (await slider(gm, 'scale').count()) await slider(gm, 'scale').fill('0.5')
  await gm.waitForTimeout(scaled(400))
  const handles = await gm.evaluate((id) => {
    const z = canvas.pczm.objects.find(o => o.id === id)
    const shown = canvas.pczm.preview.children.flatMap(g => (g.geometry?.graphicsData ?? []).map(d => [Math.round(d.shape.x), Math.round(d.shape.y)]))
    return { corners: z.points.map(pt => [Math.round(pt[0]), Math.round(pt[1])]), shown }
  }, ids.yard)
  await closeMenu(gm)
  const key = (list) => JSON.stringify([...list].sort((a, b) => a[0] - b[0] || a[1] - b[1]))
  p.check(onZone.menu && handles.corners.some(pt => pt[0] === 1900) && key(handles.corners) === key(handles.shown),
    "in the zone tool, a right-clicked zone shows its corner handles, and they follow it while the menu's slider resizes it", handles)
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(400))

  // R7: a locked group.
  await gm.evaluate(async (id) => { await game.settings.set(id, 'groups', { hidden: [], locked: ['labels'] }) }, MODULE_ID)
  await tool(gm, 'drawText')
  const locked = await rightClick(gm, A)
  await closeMenu(gm)
  await unlock(gm)
  const unlocked = await rightClick(gm, A)
  await closeMenu(gm)
  p.check(!locked.menu && locked.selected.length === 0 && unlocked.menu, 'a label in a group locked in the Layers window gets no menu; unlocked, it does', { locked, unlocked: unlocked.menu })

  // R8: a picture under the whole map.
  const backdrop = await gm.evaluate(async (api) => {
    const a = eval(api)
    return (await a.add(a.image({ src: CONFIG.pczm.themes.fantasy.background, fit: true })))[0]
  }, API)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), backdrop)
  await tool(gm, 'selectObject')
  await select(gm, ids.first, ids.town)
  const kept = await rightClick(gm, EMPTY)
  await closeMenu(gm)
  await gm.evaluate(() => canvas.pczm.setSelection())
  const alone = await rightClick(gm, EMPTY)
  await closeMenu(gm)
  p.check(kept.menu && same(kept.selected, ids.first, ids.town) && alone.menu && same(alone.selected, backdrop),
    'a right-click on a picture under the map keeps the selection there is, and opens the menu of the picture when there is none', { kept, alone })
  await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id: backdrop })

  // R10: straight from the click to every button: the menu stays open on the way.
  await tool(gm, 'selectObject')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await rightClick(gm, TOWN)
  const at = await gm.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), TOWN)
  const targets = await gm.evaluate(() => {
    const centre = (el, name) => { const r = el.getBoundingClientRect(); return { name, x: r.left + r.width / 2, y: r.top + r.height / 2 } }
    const ends = (list, name) => list.length ? [centre(list[0], `first ${name}`), centre(list[list.length - 1], `last ${name}`)] : []
    return [
      ...[...document.querySelectorAll('.pczm-menu .pczm-menu-extra')].map(el => centre(el, el.dataset.option)),
      ...ends([...document.querySelectorAll('.pczm-menu [data-action="selectLook"]')], 'look'),
      ...ends([...document.querySelectorAll('.pczm-menu [data-action="selectColor"]')], 'color')
    ]
  })
  const reached = []
  for (const t of targets) {
    await gm.mouse.move(at.x, at.y, { steps: 6 })
    const steps = Math.max(4, Math.ceil(Math.hypot(t.x - at.x, t.y - at.y) / 2))
    await gm.mouse.move(t.x, t.y, { steps })
    await gm.waitForTimeout(150)
    const open = (await state(gm)).menu
    reached.push({ name: t.name, open })
    if (!open) break
  }
  const tops = targets.filter(t => !/^(first|last) /.test(t.name)).length
  p.check(tops >= 4 && reached.length === targets.length && reached.every(r => r.open),
    'from the click, the pointer goes straight to each of the four top buttons and to both ends of each row, and the menu stays open', { tops, reached })
  // Well clear of the menu, it closes. (Opened again first, if the way to a button closed it.)
  if (!(await state(gm)).menu) {
    await gm.mouse.move(5, 5, { steps: 4 })
    await rightClick(gm, TOWN)
  }
  const right = await gm.evaluate(() => Math.max(...[...document.querySelectorAll('.pczm-menu .pczm-menu-item, .pczm-menu .pczm-menu-extras, .pczm-menu .pczm-menu-below')].map(el => el.getBoundingClientRect().right)))
  await gm.mouse.move(at.x, at.y, { steps: 6 })
  if (Number.isFinite(right)) await gm.mouse.move(right + 60, at.y, { steps: 12 })
  await gm.waitForTimeout(scaled(400))
  const clear = (await state(gm)).menu
  if (clear) await closeMenu(gm)
  await gm.evaluate(() => canvas.pczm.setSelection())
  p.check(Number.isFinite(right) && !clear, 'with the pointer 60 px clear of the menu, it closes', { right, open: clear })

  // R9: a player picked to draw: a label they can see, and one they cannot.
  await gm.evaluate(async ({ id, playerId }) => { await game.settings.set(id, 'editors', [playerId]) }, { id: MODULE_ID, playerId })
  await unpaused(p, gm)
  const pl = await p.pageAs(PLAYER)
  await pl.addStyleTag({ content: '#pause { display: none !important; }' })
  await viewScene(pl, sceneId)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id)?.sprite, ids.first, { timeout: 20000 })
  await tool(pl, 'drawText')
  const seen = await rightClick(pl, A)
  await closeMenu(pl)
  await pl.evaluate(() => canvas.pczm.setSelection())
  const unseen = await rightClick(pl, { x: B.x, y: B.y + 300 })
  p.check(seen.menu && same(seen.selected, ids.first) && !unseen.menu && unseen.selected.length === 0,
    'a player picked to draw gets the menu of a label they can see, in the text tool, and none where a hidden one is', { seen, unseen })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
