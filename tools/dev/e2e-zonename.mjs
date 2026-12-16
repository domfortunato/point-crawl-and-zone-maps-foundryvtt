#!/usr/bin/env node
// dev:zonename: a zone's name placed by hand, and the Area tool retired.
// - The adjust tool (A) shows a handle on a zone's name (where the name and tags are centred). Dragging it
//   puts the name there (saved as namePoint), with the tags still under it; it does not snap to what is
//   near. One undo puts it back.
// - The select tool moves the whole zone, the name with it (a drag, the arrows); ] scales the zone and the
//   name keeps its place in it. Duplicate moves the copy's name with the copy. A grid zone's name moves
//   by the cells the zone moves.
// - The right-click menu has "Put the name back in the middle" for a zone whose name was placed; one undo
//   step. The zone tool's own corner handles leave the name alone.
// - It survives a reload and a Scene resize, and a player sees it there; a player picked to draw can
//   place a name too. The API builds a zone with namePoint and refuses one that is not two numbers.
// - The Area tool is gone (no button, no key); an area drawn before, or built by the API, is still drawn
//   and its corners still move.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, unpaused, until, viewScene } from './lib.mjs'

const p = probe('dev:zonename', { watchdogMs: 480000 })
const PLAYER = `${PROBE_TAG} Zone Name Player`
const MODULE_ID = 'point-crawl-and-zone-maps'
const API = `game.modules.get('${MODULE_ID}').api`

const savedObj = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, id)
const xy = ([x, y]) => ({ x, y })
const near = (a, b, d = 3) => !!a && !!b && Math.abs(a[0] - b[0]) <= d && Math.abs(a[1] - b[1]) <= d
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
/** The zone's name as drawn: the name sprite's place, the tags', and the block's centre the name goes by. */
const drawnName = (page, id) => page.evaluate((id) => {
  const z = canvas.pczm.objects.find(o => o.id === id)
  if (!z?.nameSprite || z.nameSprite.destroyed) return null
  const tags = z.tagsSprite && !z.tagsSprite.destroyed ? z.tagsSprite : null
  const h = (z.nameSprite.height ?? 0), th = tags?.height ?? 0
  return { name: [z.nameSprite.x, z.nameSprite.y], tags: tags ? [tags.x, tags.y] : null, centre: [z.nameSprite.x, z.nameSprite.y + th / 2], pole: [...z.pole.point], below: !tags || (tags.y > z.nameSprite.y && Math.abs(tags.x - z.nameSprite.x) < 1), h }
}, id)
/** The adjust tool's handle on a zone's name: where it is, or null. */
const nameHandle = (page, id) => page.evaluate((id) => {
  const z = canvas.pczm.objects.find(o => o.id === id)
  const t = canvas.pczm.tools.adjustObject
  t.updatePoints?.()
  const corners = (z?.points ?? []).map(pt => `${pt[0]},${pt[1]}`)
  const h = (t.adjustmentPoints ?? []).find(pt => pt.object === z && !corners.includes(`${pt.original[0]},${pt.original[1]}`))
  return h ? [...h.original] : null
}, id)
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const menuOption = (page, option) => page.locator(`.pczm-menu [data-action="selectOption"][data-option="${option}"]`).first()
const closeMenu = async (page) => {
  await page.evaluate(async () => { await foundry.applications.instances.get('pczm-context-menu')?.close({ animate: false }) })
  await page.waitForTimeout(scaled(200))
}
const bounds = (pts) => {
  const xs = pts.map(pt => pt[0]), ys = pts.map(pt => pt[1])
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
}
const rel = (pt, b) => pt && b ? [(pt[0] - b.x) / b.w, (pt[1] - b.y) / b.h] : null

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'zonename')
  const playerId = await gm.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 1 })).id, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  p.cleanup(() => gm.evaluate(async (id) => { await game.settings.set(id, 'editors', []) }, MODULE_ID).catch(() => {}))

  const made = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [hall] = await a.add(a.zone({ points: [[400, 400], [1200, 400], [1200, 1000], [400, 1000]], name: 'Hall', tags: ['dark'] }))
    await new Promise(r => setTimeout(r, 800))
    return { hall }
  }, API)
  const hall = made.hall

  // N1: the adjust tool's handle on the name.
  await tool(gm, 'adjustObject')
  const before = await drawnName(gm, hall)
  const handle = await nameHandle(gm, hall)
  p.check(!!before && near(handle, before.pole, 2), "the adjust tool shows a handle on a zone's name, where the name and its tags are centred", { handle, pole: before?.pole })

  // N2: dragging it puts the name there, not snapped to the symbol beside the drop.
  const target = [before.pole[0] + 250, before.pole[1] + 180]
  await gm.evaluate(async ({ api, x, y }) => { const a = eval(api); await a.add(a.symbol({ x, y })); await new Promise(r => setTimeout(r, 600)) }, { api: API, x: target[0] + 8, y: target[1] + 8 })
  await tool(gm, 'adjustObject')
  await dragThrough(gm, [xy(before.pole), xy([before.pole[0] + 120, before.pole[1] + 90]), xy(target)])
  await gm.waitForTimeout(scaled(600))
  const placed = await savedObj(gm, hall)
  const placedDrawn = await drawnName(gm, hall)
  p.check(near(placed?.namePoint, target, 2.5) && near(placedDrawn?.centre, target, 2.5) && placedDrawn?.below &&
    JSON.stringify(placed?.points) === JSON.stringify([[400, 400], [1200, 400], [1200, 1000], [400, 1000]]),
  "dragging the name's handle puts the name there, tags under it, the zone unmoved and nothing snapped to", { namePoint: placed?.namePoint, target, drawn: placedDrawn })

  // N3: one undo puts it back, redo places it again.
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(500))
  const undone = await savedObj(gm, hall)
  const undoneDrawn = await drawnName(gm, hall)
  await gm.evaluate(async () => { await canvas.pczm.redo() })
  await gm.waitForTimeout(scaled(500))
  const redone = await savedObj(gm, hall)
  p.check(!!placed?.namePoint && undone?.namePoint == null && near(undoneDrawn?.centre, before.pole, 1) && near(redone?.namePoint, placed?.namePoint, 0.01),
    'one undo puts the name back in the middle, and redo places it again', { undone: undone?.namePoint, redone: redone?.namePoint })

  // N4: the zone tool's corner handles leave the name alone: a right-click on the name is no corner.
  await tool(gm, 'drawZone')
  await select(gm, hall)
  await clickAt(gm, xy(redone?.namePoint ?? target), { button: 'right' })
  await gm.waitForTimeout(scaled(400))
  const cornersKept = await savedObj(gm, hall)
  p.check(cornersKept?.points?.length === 4 && near(cornersKept?.namePoint, redone?.namePoint, 0.01), "the zone tool's corner editing leaves the name alone", { points: cornersKept?.points?.length, namePoint: cornersKept?.namePoint })

  // N5: the select tool moves the whole zone, name with it: a drag, then an arrow.
  await tool(gm, 'selectObject')
  await select(gm, hall)
  const s0 = await savedObj(gm, hall)
  await dragThrough(gm, [xy([500, 480]), xy([560, 510]), xy([600, 530])])
  await gm.waitForTimeout(scaled(600))
  const s1 = await savedObj(gm, hall)
  await select(gm, hall)
  await gm.keyboard.press('ArrowRight')
  await gm.waitForTimeout(scaled(900))
  const s2 = await savedObj(gm, hall)
  const dragD = s0 && s1 ? sub(s1.points[0], s0.points[0]) : null
  const nameD = s0?.namePoint && s1?.namePoint ? sub(s1.namePoint, s0.namePoint) : null
  p.check(!!dragD && Math.abs(dragD[0] - 100) <= 4 && Math.abs(dragD[1] - 50) <= 4 && near(nameD, dragD, 0.01) &&
    near(sub(s2?.points?.[0] ?? [0, 0], s1?.points?.[0] ?? [0, 0]), [1, 0], 0.01) && near(sub(s2?.namePoint ?? [0, 0], s1?.namePoint ?? [0, 0]), [1, 0], 0.01),
  'the select tool moves the zone and its placed name together, by a drag and by an arrow key', { dragD, nameD, arrow: s2 && s1 && [sub(s2.points[0], s1.points[0]), s2.namePoint && s1.namePoint && sub(s2.namePoint, s1.namePoint)] })

  // N6: ] scales the zone, and the name keeps its place in it.
  await select(gm, hall)
  await gm.keyboard.press(']')
  await gm.waitForTimeout(scaled(900))
  const s3 = await savedObj(gm, hall)
  const b2 = s2 && bounds(s2.points), b3 = s3 && bounds(s3.points)
  p.check(!!b2 && !!b3 && Math.abs(b3.w / b2.w - 1.25) < 0.01 && !!s3?.namePoint && near(rel(s3.namePoint, b3), rel(s2.namePoint, b2), 0.01),
    '] scales the zone and its placed name keeps its place in it', { before: s2 && rel(s2.namePoint, b2), after: s3?.namePoint && rel(s3.namePoint, b3) })

  // N7: the menu puts the name back in the middle, one undo step.
  const inside = s3 ? [s3.points[0][0] + 60, s3.points[0][1] + 60] : [600, 600]
  await clickAt(gm, xy(inside))
  await clickAt(gm, xy(inside), { button: 'right' })
  await gm.waitForTimeout(scaled(400))
  const centre = menuOption(gm, 'centreName')
  const hasCentre = (await centre.count()) > 0
  if (hasCentre) await centre.click()
  await gm.waitForTimeout(scaled(600))
  await closeMenu(gm)
  const centred = await savedObj(gm, hall)
  const centredDrawn = await drawnName(gm, hall)
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(500))
  const back = await savedObj(gm, hall)
  p.check(hasCentre && centred?.namePoint == null && near(centredDrawn?.centre, centredDrawn?.pole, 1) && near(back?.namePoint, s3?.namePoint, 0.01),
    '"Put the name back in the middle" in the menu does so, and one undo places it again', { hasCentre, centred: centred?.namePoint, back: back?.namePoint })

  // N8: duplicate moves the copy's name with the copy.
  await tool(gm, 'selectObject')
  await select(gm, hall)
  const dup = await gm.evaluate(async (id) => {
    const ids = new Set(canvas.pczm.objects.map(o => o.id))
    await canvas.pczm.duplicateSelection()
    await new Promise(r => setTimeout(r, 1000))
    const all = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    return { copy: all.find(o => o.type === 'zone' && !ids.has(o.id)) ?? null, orig: all.find(o => o.id === id) ?? null }
  }, hall)
  const copyD = dup.copy && dup.orig ? sub(dup.copy.points[0], dup.orig.points[0]) : null
  // A paste rounds every point it moves to a whole pixel (MapClipboard.place), the name's too: within half a pixel.
  p.check(!!copyD && (copyD[0] || copyD[1]) && !!dup.copy?.namePoint && near(sub(dup.copy.namePoint, dup.orig.namePoint), copyD, 0.5),
    "a duplicated zone's placed name moves with the copy", { copyD, copy: dup.copy?.namePoint, orig: dup.orig?.namePoint })
  if (dup.copy) await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id: dup.copy.id })

  // N9: a Scene resize moves the placed name with the zone.
  const resized = await gm.evaluate(async (id) => {
    const read = () => canvas.pczm.constructor.readFlag(game.scenes.get(canvas.scene.id)).objects.find(o => o.id === id)
    const a = read()
    await canvas.scene.update({ padding: 0.1 }, { autoReposition: true })
    await new Promise(r => setTimeout(r, 1500))
    const b = read()
    return { a, b }
  }, hall).catch(err => ({ error: String(err?.message ?? err) }))
  await until(gm, (id) => canvas.ready && !!canvas.pczm?.objects?.find(o => o.id === id), hall, { timeout: 30000 })
  const resD = resized.a && resized.b ? sub(resized.b.points[0], resized.a.points[0]) : null
  p.check(!resized.error && !!resD && (resD[0] || resD[1]) && !!resized.b?.namePoint && near(sub(resized.b.namePoint, resized.a.namePoint), resD, 0.01),
    "a Scene resized with its contents moves a zone's placed name with it", { resD, a: resized.a?.namePoint, b: resized.b?.namePoint })

  // N10: a reload keeps it, and a player sees the name there.
  await reload(gm)
  await viewScene(gm, sceneId)
  const reloaded = await savedObj(gm, hall)
  const reloadedDrawn = await drawnName(gm, hall)
  const pl = await p.pageAs(PLAYER)
  await pl.addStyleTag({ content: '#pause { display: none !important; }' })
  await viewScene(pl, sceneId)
  const playerDrawn = await drawnName(pl, hall)
  p.check(!!reloaded?.namePoint && near(reloadedDrawn?.centre, reloaded.namePoint, 1) && near(playerDrawn?.centre, reloaded.namePoint, 1),
    'a reload keeps the placed name, and a player sees the name there', { namePoint: reloaded?.namePoint, gm: reloadedDrawn?.centre, player: playerDrawn?.centre })

  // N11: the API builds a zone with namePoint, and refuses one that is not two numbers.
  const api = await gm.evaluate(async (apiPath) => {
    const a = eval(apiPath)
    const [id] = await a.add(a.zone({ points: [[1600, 400], [2200, 400], [2200, 900], [1600, 900]], name: 'Yard', namePoint: [1700, 450] }))
    await new Promise(r => setTimeout(r, 600))
    let bad = 'accepted'
    try { await a.update({ id, namePoint: ['x', 1] }) } catch { bad = 'refused' }
    const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return { id, namePoint: o?.namePoint ?? null, bad }
  }, API).catch(err => ({ error: String(err?.message ?? err) }))
  p.check(!api.error && near(api.namePoint, [1700, 450], 0.01) && api.bad === 'refused', 'the API builds a zone with namePoint, and refuses a namePoint that is not two numbers', api)

  // N12: a player picked to draw places a name too.
  await unpaused(p, gm)
  await gm.evaluate(async ({ id, ids }) => { await game.settings.set(id, 'editors', ids) }, { id: MODULE_ID, ids: [playerId] })
  await until(pl, () => !!ui.controls.controls?.pczm, null, { timeout: 10000 }).catch(() => {})
  await tool(pl, 'adjustObject')
  const yardPole = await pl.evaluate((id) => { const z = canvas.pczm.objects.find(o => o.id === id); return z ? [...(z.namePoint ?? z.pole.point)] : null }, api.id)
  const yardTarget = yardPole ? [yardPole[0] + 200, yardPole[1] + 150] : null
  if (yardPole) await dragThrough(pl, [xy(yardPole), xy([yardPole[0] + 100, yardPole[1] + 80]), xy(yardTarget)])
  const playerPlaced = yardTarget && await until(gm, ({ id, t }) => {
    const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return o?.namePoint && Math.abs(o.namePoint[0] - t[0]) <= 2.5 && Math.abs(o.namePoint[1] - t[1]) <= 2.5 ? o.namePoint : null
  }, { id: api.id, t: yardTarget }, { timeout: 10000 }).catch(() => null)
  p.check(!!playerPlaced, 'a player picked to draw places a zone\'s name, and the Gamemaster sees it there', { yardPole, yardTarget, playerPlaced })

  // N13: a grid zone's name moves by the cells the zone moves.
  await probeScene(p, gm, 'zonename grid', { grid: { type: 1, size: 100 } })
  const cellar = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [id] = await a.add(a.gridZone({ cells: [[3, 3], [3, 4], [4, 3], [4, 4]], name: 'Cellar' }))
    await new Promise(r => setTimeout(r, 800))
    return id
  }, API)
  await tool(gm, 'adjustObject')
  const cPole = await gm.evaluate((id) => { const z = canvas.pczm.objects.find(o => o.id === id); return z ? [...z.pole.point] : null }, cellar)
  const cHandle = await nameHandle(gm, cellar)
  const cTarget = cPole ? [cPole[0] + 120, cPole[1] + 90] : [0, 0]
  if (cPole) await dragThrough(gm, [xy(cPole), xy([cPole[0] + 60, cPole[1] + 45]), xy(cTarget)])
  await gm.waitForTimeout(scaled(600))
  const c1 = await savedObj(gm, cellar)
  await tool(gm, 'selectObject')
  await select(gm, cellar)
  await gm.keyboard.press('ArrowDown')
  await gm.waitForTimeout(scaled(900))
  const c2 = await savedObj(gm, cellar)
  p.check(near(cHandle, cPole, 2) && near(c1?.namePoint, cTarget, 2.5) && JSON.stringify(c2?.cells) === JSON.stringify([[4, 3], [4, 4], [5, 3], [5, 4]]) &&
    near(sub(c2?.namePoint ?? [0, 0], c1?.namePoint ?? [0, 0]), [0, 100], 0.01),
  "a grid zone's name has a handle too, and moves by the cells the zone moves", { cHandle, cPole, placed: c1?.namePoint, cells: c2?.cells, moved: c2?.namePoint })

  // N14: the Area tool is gone; an area built by the API is still drawn and its corners still move.
  const gone = await gm.evaluate((id) => ({
    tool: !!ui.controls.controls?.pczm?.tools?.drawArea,
    key: game.keybindings.actions.has(`${id}.drawAreaTool`)
  }), MODULE_ID)
  const oldArea = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [id] = await a.add(a.area({ points: [[1500, 1200], [1900, 1200], [1900, 1500], [1500, 1500]], pattern: 'solid' }))
    await new Promise(r => setTimeout(r, 800))
    const o = canvas.pczm.objects.find(o => o.id === id)
    return { id, drawn: !!o && o.constructor.type === 'area' && o.isVisible !== false }
  }, API)
  await tool(gm, 'adjustObject')
  await dragThrough(gm, [xy([1900, 1500]), xy([1950, 1530]), xy([2000, 1560])])
  await gm.waitForTimeout(scaled(600))
  const areaAfter = await savedObj(gm, oldArea.id)
  p.check(!gone.tool && !gone.key && oldArea.drawn && near(areaAfter?.points?.[2], [2000, 1560], 3),
    'the Area tool is gone (no button, no key), and an area built before is still drawn and its corners still move', { gone, oldArea, corner: areaAfter?.points?.[2] })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
