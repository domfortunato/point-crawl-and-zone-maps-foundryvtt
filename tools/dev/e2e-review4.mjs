#!/usr/bin/env node
// dev:review4: the Foundry review's claims about what happens, each tried.
// - An object saved by a build that knows nothing of namePoint or ellipse: the name stays with its zone, and
//   a shape that is no ellipse any more is not edited as one. The same for points given to the API.
// - Delete deletes what a right-click selected, in every tool.
// - The right-click menu stays on the screen as tags are added to a zone.
// - The arrow keys walk the menu's list of fonts, and move nothing on the map.
// - An emptied Size field in a label's box leaves its size as it was.
// - The arrow keys move a right-click's selection as they do in the select tool, whatever the tool: a label
//   on a symbol or a line keeps its link and takes nothing along, and a picture is moved, not resized.
// - The adjust tool's handles follow what the menu changes, its name handle leaves a symbol under it within
//   reach, and an ellipse's ring stays on the ellipse while it is dragged.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:review4', { watchdogMs: 420000 })
const PLAYER = `${PROBE_TAG} Review Player`
const MODULE_ID = 'point-crawl-and-zone-maps'
const API = `game.modules.get('${MODULE_ID}').api`
const TEXT = 'textarea.pczm-text-content'

const savedObj = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, id)
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const there = (page, id) => page.evaluate((id) => canvas.pczm.objects.some(o => o.id === id), id)
const menuOpen = (page) => page.evaluate(() => !!document.querySelector('#pczm-context-menu'))
const closeMenu = async (page) => {
  await page.evaluate(async () => { await foundry.applications.instances.get('pczm-context-menu')?.close({ animate: false }) })
  await page.waitForTimeout(scaled(250))
}
const add = (page, fn, arg) => page.evaluate(async ({ api, fn, arg }) => { const a = eval(api); return (await a.add(eval(fn)(a, arg)))[0] }, { api: API, fn: fn.toString(), arg })
/** Save an object as a build without these fields does: whole, with its own change, and not a word of them. */
const oldBuildSaves = (page, id, change) => page.evaluate(async ({ K, id, change }) => {
  const { namePoint, nameSize, font, ellipse, ...old } = foundry.utils.deepClone(canvas.scene.flags[K].objects[id])
  old.points = eval(change)(old.points)
  await canvas.scene.update({ [`flags.${K}.objects.${id}`]: old }, { diff: false, render: false })
}, { K: MODULE_ID, id, change: change.toString() })
const handles = (page, id) => page.evaluate((id) => {
  const t = canvas.pczm.tools.adjustObject
  t.updatePoints?.()
  return (t.adjustmentPoints ?? []).filter(pt => pt.object?.id === id && pt.index !== -1).length
}, id)

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'review4')
  await tool(gm, 'selectObject')

  // V1: a placed name, after an older build moved the zone.
  const hall = await add(gm, (a) => a.zone({ points: [[200, 200], [600, 200], [600, 500], [200, 500]], name: 'Hall', namePoint: [300, 260] }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), hall)
  await oldBuildSaves(gm, hall, (pts) => pts.map(([x, y]) => [x + 700, y]))
  await gm.waitForTimeout(scaled(600))
  const movedHall = await savedObj(gm, hall)
  const np = movedHall?.namePoint
  p.check(movedHall?.points[0][0] === 900 && (!np || (np[0] >= 900 && np[0] <= 1300)),
    "a zone an older build moved does not leave its name behind", { points: movedHall?.points, namePoint: np })

  // V2: an ellipse an older build gave a corner of its own.
  const pond = await add(gm, (a) => a.zone({ ellipse: { x: 400, y: 900, rx: 200, ry: 150 }, name: 'Pond' }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), pond)
  await oldBuildSaves(gm, pond, (pts) => pts.map((pt, i) => i === 8 ? [pt[0] + 180, pt[1] + 160] : pt))
  await gm.waitForTimeout(scaled(600))
  await tool(gm, 'adjustObject')
  const pondSaved = await savedObj(gm, pond), pondHandles = await handles(gm, pond)
  p.check(!!pondSaved && pondHandles !== 4, 'a shape an older build made no ellipse is not edited as one', { ellipse: pondSaved?.ellipse, handles: pondHandles, corners: pondSaved?.points.length })

  // V3: points given to the API for an ellipse.
  const lake = await add(gm, (a) => a.zone({ ellipse: { x: 900, y: 900, rx: 150, ry: 100 }, name: 'Lake' }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), lake)
  const refused = await gm.evaluate(async ({ api, id }) => {
    try { await eval(api).update({ id, points: [[800, 800], [1100, 800], [1100, 1000], [800, 1000]] }); return null } catch (err) { return err.message }
  }, { api: API, id: lake })
  await gm.waitForTimeout(scaled(500))
  const lakeSaved = await savedObj(gm, lake)
  p.check(!!refused || lakeSaved?.ellipse !== true, "points given to the API for an ellipse make it a polygon, or are refused", { refused, ellipse: lakeSaved?.ellipse, points: lakeSaved?.points.length })

  // V4: Delete on what a right-click selected, in each tool.
  const gone = {}
  for (const name of ['selectObject', 'adjustObject', 'drawLine', 'drawSymbol', 'drawWaypoint', 'drawZone', 'drawText', 'drawImage']) {
    const id = await add(gm, (a) => a.symbol({ x: 1500, y: 400, symbol: 'major-settlement', size: 2 }))
    await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, id)
    await tool(gm, name)
    await gm.evaluate(() => canvas.pczm.setSelection())
    await clickAt(gm, { x: 1500, y: 400 }, { button: 'right' })
    await gm.waitForTimeout(scaled(300))
    const opened = await menuOpen(gm)
    await closeMenu(gm)
    const held = await gm.evaluate((id) => canvas.pczm.selection.some(o => o.id === id), id)
    await gm.keyboard.press('Delete')
    await gm.waitForTimeout(scaled(400))
    gone[name] = opened && held ? !await there(gm, id) : 'no menu'
    if (await there(gm, id)) await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id })
    await gm.waitForTimeout(scaled(200))
  }
  p.check(Object.values(gone).every(v => v === true), 'Delete deletes what a right-click selected, in every tool', gone)

  // V5: a zone's menu, opened low, as its tags are added.
  await tool(gm, 'selectObject')
  await gm.evaluate(() => canvas.pczm.setSelection())
  const yard = await add(gm, (a) => a.zone({ points: [[1800, 1000], [2400, 1000], [2400, 1500], [1800, 1500]], name: 'Yard' }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), yard)
  await gm.evaluate(() => canvas.pan({ x: 2000, y: 1100 - 420, scale: 1 }))
  await gm.waitForTimeout(scaled(400))
  const low = await gm.evaluate(() => canvas.clientCoordinatesFromCanvas({ x: 2000, y: 1100 }))
  await gm.mouse.move(low.x - 5, low.y - 5)
  await gm.mouse.move(low.x, low.y, { steps: 3 })
  await gm.mouse.click(low.x, low.y, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const bottom = () => gm.evaluate(() => Math.round(document.querySelector('.pczm-menu-colors')?.getBoundingClientRect().bottom ?? -1))
  const bottoms = [await bottom()]
  for (const tag of ['slippery when wet', 'on fire', 'very dark', 'crowded', 'echoing', 'watched by crows', 'haunted']) {
    await gm.fill('.pczm-menu input[name="zoneTag"]', tag, { timeout: 4000 }).catch(() => {})
    await gm.keyboard.press('Enter')
    await gm.waitForTimeout(scaled(350))
    bottoms.push(await bottom())
  }
  await p.shot(gm, 'menu-tags')
  await closeMenu(gm)
  p.check(bottoms[0] > 0 && bottoms.every(b => b > 0 && b <= 1000), 'the menu, opened low on the screen, stays on it while tags are added', { clicked: low, bottoms })

  // V6: the arrow keys on the font list.
  const sign = await add(gm, (a) => a.label({ text: 'Signpost', x: 600, y: 1400, size: 2 }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, sign)
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, { x: 600, y: 1400 }, { button: 'right' })
  await gm.waitForTimeout(scaled(400))
  const before = await savedObj(gm, sign)
  const fonts = await gm.evaluate(() => ['', ...CONFIG.pczm.labelFonts])
  await gm.locator('.pczm-menu select[name="font"]').focus()
  for (let i = 0; i < 3; i++) { await gm.keyboard.press('ArrowDown'); await gm.waitForTimeout(scaled(300)) }
  await gm.waitForTimeout(scaled(900))
  const after = await savedObj(gm, sign)
  await closeMenu(gm)
  p.check(after?.font === fonts[3] && JSON.stringify(after.point) === JSON.stringify(before.point),
    'three presses of the down arrow on the font list go three fonts down, and the label stays where it is', { font: after?.font, wanted: fonts[3], from: before?.point, to: after?.point })

  // V7: an emptied Size field.
  const inn = await add(gm, (a) => a.label({ text: 'Inn', x: 1200, y: 1400, size: 3 }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, inn)
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, { x: 1200, y: 1400 }, { clicks: 2 })
  await gm.waitForSelector(TEXT, { timeout: scaled(10000) })
  const number = gm.locator(`form:has(${TEXT}) [name="size"] input[type="number"]`)
  await number.fill('')
  await number.press('Tab')
  const shown = await gm.evaluate((TEXT) => [...document.querySelector(TEXT).closest('form').querySelectorAll('[name="size"] input')].map(i => i.value), TEXT)
  await p.shot(gm, 'size-empty')
  await gm.focus(TEXT)
  await gm.keyboard.press('Enter')
  await gm.waitForTimeout(scaled(800))
  const innAfter = await savedObj(gm, inn)
  p.check(innAfter?.size === 3, 'an emptied Size field leaves the size as it was', { shown, size: innAfter?.size })

  // V9: the arrows on a right-click's selection, in the select tool and in another.
  const centre = (id) => gm.evaluate((id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    const [off] = o._transformedProperties
    return { x: o.point.point[0] + off[0], y: o.point.point[1] + off[1] }
  }, id)
  const nudged = {}
  for (const name of ['selectObject', 'drawSymbol']) {
    const made = await gm.evaluate(async (api) => {
      const a = eval(api)
      const [town] = await a.add(a.symbol({ x: 2400, y: 300, symbol: 'major-settlement', size: 2 }))
      const [road] = await a.add(a.line({ from: [2000, 600], to: [2800, 900] }))
      const [onTown, onRoad] = await a.add([a.label({ text: 'Townname', on: town, size: 2, offset: [0, -130] }), a.label({ text: 'Roadname', on: road, size: 2 })])
      return { town, road, onTown, onRoad }
    }, API)
    await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, made.onRoad)
    await tool(gm, name)
    const r = {}
    for (const key of ['onTown', 'onRoad']) {
      await gm.evaluate(() => canvas.pczm.setSelection())
      await clickAt(gm, await centre(made[key]), { button: 'right' })
      await gm.waitForTimeout(scaled(300))
      await closeMenu(gm)
      const picked = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
      const was = { town: (await savedObj(gm, made.town)).point.point, label: await savedObj(gm, made[key]) }
      for (let i = 0; i < 5; i++) { await gm.keyboard.press('ArrowRight'); await gm.waitForTimeout(60) }
      await gm.waitForTimeout(scaled(1000))
      const now = { town: (await savedObj(gm, made.town)).point.point, label: await savedObj(gm, made[key]) }
      r[key] = { picked: picked.length === 1 && picked[0] === made[key], symbolMoved: now.town[0] - was.town[0], linked: [!!was.label.point.sourceId, !!now.label.point.sourceId], offset: [was.label.offset, now.label.offset] }
    }
    nudged[name] = r
    await gm.evaluate(async ({ api, list }) => { await eval(api).delete(list) }, { api: API, list: Object.values(made) })
    await gm.waitForTimeout(scaled(300))
  }
  for (const name of ['selectObject', 'drawSymbol']) {
    const { onTown, onRoad } = nudged[name]
    p.check(onTown.picked && onTown.symbolMoved === 0 && onTown.linked[1], `with ${name}, the arrows on a right-clicked label leave the symbol it names where it is`, onTown)
    p.check(onRoad.picked && onRoad.linked[0] && onRoad.linked[1], `with ${name}, the arrows on a right-clicked label keep it on its line`, onRoad)
  }

  // V10: a picture: Shift and an arrow, then Fit to scene, in the adjust tool.
  const map = await add(gm, (a) => a.image({ src: CONFIG.pczm.themes.fantasy.background, x: 2300, y: 1700, width: 400, height: 200 }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), map)
  const rect0 = (await savedObj(gm, map)).rect
  await tool(gm, 'adjustObject')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, { x: rect0[0] + rect0[2] / 2, y: rect0[1] + rect0[3] / 2 }, { button: 'right' })
  await gm.waitForTimeout(scaled(300))
  await closeMenu(gm)
  await gm.keyboard.press('Shift+ArrowRight')
  await gm.waitForTimeout(scaled(1000))
  const rect1 = (await savedObj(gm, map)).rect
  p.check(rect1[0] === rect0[0] + 10 && rect1[2] === rect0[2] && rect1[3] === rect0[3], 'with the adjust tool, Shift and an arrow moves a right-clicked picture and leaves its size', { rect0, rect1 })
  await clickAt(gm, { x: rect1[0] + rect1[2] / 2, y: rect1[1] + rect1[3] / 2 }, { button: 'right' })
  await gm.waitForTimeout(scaled(300))
  await gm.locator('.pczm-menu [data-option="fitToScene"]').first().click({ timeout: 4000 }).catch(() => {})
  await gm.waitForTimeout(scaled(700))
  const fit = await gm.evaluate((id) => ({
    corners: canvas.pczm.objects.find(o => o.id === id).corners.map(pt => [...pt]),
    handles: canvas.pczm.tools.adjustObject.adjustmentPoints.filter(pt => pt.object?.id === id).map(pt => [...pt.original])
  }), map)
  p.check(fit.corners[0][0] === 0 && JSON.stringify(fit.corners) === JSON.stringify(fit.handles), "after Fit to scene from the adjust tool's menu, the picture's handles are at its corners", fit)
  await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id: map })
  await gm.waitForTimeout(scaled(300))

  // V11: a symbol in the middle of a zone, dragged with the adjust tool: in an unnamed zone, then a named one.
  const dragged = {}
  for (const name of ['', 'Keep']) {
    const made = await gm.evaluate(async ({ api, name }) => {
      const a = eval(api)
      return a.add([a.zone({ points: [[2400, 200], [2800, 200], [2800, 600], [2400, 600]], name }), a.symbol({ x: 2603, y: 400, symbol: 'minor-site' })])
    }, { api: API, name })
    await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, made[1])
    await tool(gm, 'selectObject')
    await gm.evaluate(() => canvas.pczm.setSelection())
    await tool(gm, 'adjustObject')
    await dragThrough(gm, [{ x: 2603, y: 400 }, { x: 2560, y: 450 }, { x: 2500, y: 500 }])
    await gm.waitForTimeout(scaled(500))
    dragged[name || 'unnamed'] = (await savedObj(gm, made[1])).point.point
    await gm.evaluate(async ({ api, list }) => { await eval(api).delete(list) }, { api: API, list: made })
    await gm.waitForTimeout(scaled(300))
  }
  p.check(Math.abs(dragged.unnamed[0] - 2500) < 5 && Math.abs(dragged.Keep[0] - 2500) < 5, "the adjust tool drags a symbol at a zone's middle, whether the zone has a name or not", dragged)

  // V12: an ellipse's ring during a slanted drag of its right side.
  const disc = await add(gm, (a) => a.zone({ ellipse: { x: 2400, y: 500, rx: 200, ry: 150 }, name: '' }))
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), disc)
  await tool(gm, 'selectObject')
  await tool(gm, 'adjustObject')
  await gm.evaluate(() => canvas.pan({ x: 2500, y: 500, scale: 1 }))
  await gm.waitForTimeout(scaled(300))
  const grip = await gm.evaluate(() => canvas.clientCoordinatesFromCanvas({ x: 2600, y: 500 }))
  await gm.mouse.move(grip.x, grip.y, { steps: 3 })
  await gm.mouse.down()
  await gm.mouse.move(grip.x + 60, grip.y - 120, { steps: 12 })
  await gm.waitForTimeout(scaled(300))
  const ring = await gm.evaluate((id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    const side = o.shapeHandles()[0].original
    const held = canvas.pczm.tools.adjustObject.affectedAdjustmentPoints.filter(pt => pt.object?.id === id).map(pt => pt.current)
    return { side: [...side], held }
  }, disc)
  await p.shot(gm, 'ellipse-ring')
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(400))
  p.check(ring.held.length === 1 && Math.hypot(ring.held[0][0] - ring.side[0], ring.held[0][1] - ring.side[1]) < 2, "an ellipse's ring stays on its side while it is dragged", ring)

  // V8: a player picked to draw, while the game is paused. Core refuses a player's drawings then.
  const playerId = await gm.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 1 })).id, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  p.cleanup(() => gm.evaluate(async (id) => { await game.settings.set(id, 'editors', []) }, MODULE_ID).catch(() => {}))
  await gm.evaluate(async ({ id, playerId }) => { await game.settings.set(id, 'editors', [playerId]) }, { id: MODULE_ID, playerId })
  const wasPaused = await gm.evaluate(() => game.paused)
  await gm.evaluate(() => { if (!game.paused) game.togglePause(true, { broadcast: true }) })
  const pl = await p.pageAs(PLAYER)
  await pl.addStyleTag({ content: '#pause { display: none !important; }' })
  await viewScene(pl, sceneId)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id), inn, { timeout: 20000 })
  await tool(pl, 'drawSymbol')
  const count = () => gm.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).length)
  const n0 = await count()
  await clickAt(pl, { x: 1800, y: 600 })
  await gm.waitForTimeout(scaled(1200))
  const paused = await pl.evaluate(() => game.paused), n1 = await count()
  await gm.evaluate((was) => { if (game.paused !== was) game.togglePause(was, { broadcast: true }) }, wasPaused)
  p.check(!paused || n1 === n0, 'a player picked to draw places nothing while the game is paused', { paused, placed: n1 - n0 })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
