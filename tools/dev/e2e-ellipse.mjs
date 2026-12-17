#!/usr/bin/env node
// dev:ellipse: ellipses and circles, drawn with the zone tool.
// - The zone tool's bar has an Ellipse toggle, named; it and Grid exclude each other (turning one on turns
//   the other off).
// - With Ellipse on, a drag draws an ellipse filling the box dragged: saved as a zone
//   with ellipse true and 64 points on that ellipse, as one undo step. It is drawn round (the box's
//   corner stays empty, its middle is filled); a click inside picks it and one in the box's corner does
//   not; its name sits in its middle. Shift makes the box square: a circle. A click on the empty map
//   starts no corner-by-corner shape while Ellipse is on.
// - The adjust tool shows four handles on it (its right, bottom, left and top), not its 64 corners;
//   dragging one moves that side and leaves the opposite one, still an ellipse, one undo step. The zone
//   tool shows the same four, resizes it by them, and a double-click on its edge adds no corner. It has no
//   corner to take, so Delete takes the ellipse, also with one of the four picked.
// - It stays an ellipse when moved (a drag, the arrows), grown with ], duplicated and after a reload; a
//   player sees it drawn round.
// - The API's zone() and area() take ellipse: { x, y, rx, ry } in place of points (ry left out: a circle)
//   and refuse a bad one; an update with an ellipse that is not true or null is refused.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:ellipse', { watchdogMs: 480000 })
const PLAYER = `${PROBE_TAG} Ellipse Player`
const MODULE_ID = 'point-crawl-and-zone-maps'
const API = `game.modules.get('${MODULE_ID}').api`

const savedObj = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, id)
const zoneIds = (page) => page.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'zone').map(o => o.id))
/** The zone made since `before` (a list of ids), once it is saved. */
const newZone = (page, before) => until(page, (before) => {
  const list = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'zone' && !before.includes(o.id))
  return list[0] ?? null
}, before, { timeout: 10000 }).catch(() => null)
const xy = ([x, y]) => ({ x, y })
const near = (a, b, d = 1.5) => !!a && !!b && Math.abs(a[0] - b[0]) <= d && Math.abs(a[1] - b[1]) <= d
const bounds = (pts) => {
  const xs = pts.map(pt => pt[0]), ys = pts.map(pt => pt[1])
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
}
/** Whether a saved object is an ellipse: flagged, 64 points, every one on the ellipse filling their bounds. */
const onEllipse = (o) => {
  if (!o?.points?.length) return { ok: false, ellipse: o?.ellipse ?? null }
  const b = bounds(o.points)
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = b.w / 2, ry = b.h / 2
  const worst = Math.max(...o.points.map(([x, y]) => Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1)))
  return { ok: o.ellipse === true && o.points.length === 64 && worst < 0.01, ellipse: o.ellipse ?? null, n: o.points.length, worst: Math.round(worst * 1e4) / 1e4, box: b }
}
const boxOf = (o) => o?.points?.length ? bounds(o.points) : null
const optionsButton = (page, action) => page.locator(`#pczm-tool-options [data-action="${action}"]`).first()
const buttonState = (page, action) => page.evaluate((action) => {
  const el = document.querySelector(`#pczm-tool-options [data-action="${action}"]`)
  return el
    ? {
        disabled: el.classList.contains('disabled') || el.getAttribute('aria-disabled') === 'true',
        active: el.classList.contains('active'),
        pressed: el.getAttribute('aria-pressed'),
        label: el.getAttribute('aria-label'),
        tooltip: el.dataset.tooltip ?? null
      }
    : null
}, action)
const press = async (page, action) => {
  await optionsButton(page, action).click({ timeout: scaled(5000) }).catch(() => {})
  await page.waitForTimeout(scaled(300))
}
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const selection = (page) => page.evaluate(() => canvas.pczm.selection.map(o => o.id))
/** The adjust tool's handles on an object's shape (not a zone's name, index -1). */
const shapeHandles = (page, id) => page.evaluate((id) => {
  const t = canvas.pczm.tools.adjustObject
  t.updatePoints?.()
  return (t.adjustmentPoints ?? []).filter(pt => pt.object?.id === id && pt.index !== -1).map(pt => [...pt.original])
}, id)
/** The drawn map's pixels in a box: the greatest alpha. */
const maxAlpha = (page, box) => page.evaluate((box) => {
  const px = canvas.app.renderer.extract.pixels(canvas.pczm.renderTexture, new PIXI.Rectangle(Math.round(box.x), Math.round(box.y), box.w, box.h))
  let max = 0
  for (let i = 3; i < px.length; i += 4) max = Math.max(max, px[i])
  return max
}, box)
/** How an ellipse is drawn: the greatest alpha in its box's top-left corner (outside it) and inside it, left of its name. */
const roundness = async (page, o) => {
  const b = boxOf(o)
  if (!b) return null
  const corner = await maxAlpha(page, { x: b.x + 6, y: b.y + 6, w: Math.round(b.w * 0.08), h: Math.round(b.h * 0.08) })
  const middle = await maxAlpha(page, { x: b.x + b.w * 0.25, y: b.y + b.h * 0.6, w: 16, h: 16 })
  return { corner, middle }
}
const isRound = (r) => !!r && r.corner === 0 && r.middle > 40

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'ellipse', { grid: { type: 1, size: 100 } })
  await gm.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 1 })).id, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))

  // E1: the toggle, and Grid and Ellipse exclude each other.
  await tool(gm, 'drawZone')
  const e0 = await buttonState(gm, 'toggle-ellipse')
  p.check(!!e0 && !e0.disabled && e0.pressed === 'false' && !!e0.label && !e0.label.startsWith('pczm.') && !!e0.tooltip,
    "the zone tool's bar has an Ellipse toggle, named, and off", e0)
  await press(gm, 'toggle-grid')
  await press(gm, 'toggle-ellipse')
  const onE = { grid: (await buttonState(gm, 'toggle-grid'))?.active, ellipse: (await buttonState(gm, 'toggle-ellipse'))?.active }
  await press(gm, 'toggle-grid')
  const onG = { grid: (await buttonState(gm, 'toggle-grid'))?.active, ellipse: (await buttonState(gm, 'toggle-ellipse'))?.active }
  await press(gm, 'toggle-ellipse')
  const last = { grid: (await buttonState(gm, 'toggle-grid'))?.active, ellipse: (await buttonState(gm, 'toggle-ellipse'))?.active }
  p.check(onE.ellipse && !onE.grid && onG.grid && !onG.ellipse && last.ellipse && !last.grid,
    'Ellipse and Grid exclude each other: turning one on turns the other off', { onE, onG, last })

  // E2: a drag draws an ellipse filling the box.
  await gm.evaluate(() => canvas.pczm.setSelection())
  let before = await zoneIds(gm)
  await dragThrough(gm, [xy([600, 500]), xy([800, 650]), xy([1000, 800])])
  const pond0 = await newZone(gm, before)
  const pondId = pond0?.id
  const e2 = onEllipse(pond0)
  p.check(e2.ok && near([e2.box.x, e2.box.y], [600, 500]) && near([e2.box.w, e2.box.h], [400, 300]),
    'with Ellipse on, a drag draws an ellipse filling the box dragged: a zone saved with ellipse true and 64 points on it', e2)
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(600))
  const undone = pondId ? await savedObj(gm, pondId) : 'none'
  await gm.evaluate(async () => { await canvas.pczm.redo() })
  await gm.waitForTimeout(scaled(600))
  const redone = pondId ? await savedObj(gm, pondId) : null
  p.check(undone === null && onEllipse(redone).ok, 'one undo takes the ellipse away, and redo puts it back', { undone: undone && (undone.id ?? undone), redone: onEllipse(redone) })

  // E3: drawn round, picked round, its name in the middle.
  await gm.evaluate(async ({ api, id }) => { await eval(api).update({ id, name: 'Pond' }) }, { api: API, id: pondId }).catch(() => {})
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(400))
  const r3 = await roundness(gm, redone)
  await tool(gm, 'selectObject')
  await clickAt(gm, xy([612, 512]))
  const pickedCorner = await selection(gm)
  await clickAt(gm, xy([700, 700]))
  const pickedInside = await selection(gm)
  const pole = await gm.evaluate((id) => { const z = canvas.pczm.objects.find(o => o.id === id); return z ? [...z.pole.point] : null }, pondId)
  p.check(isRound(r3) && !pickedCorner.includes(pondId) && pickedInside.includes(pondId) && near(pole, [800, 650], 2),
    "it is drawn round (the box's corner empty, the inside filled), a click in the box's corner does not pick it, one inside does, and its name is in its middle",
    { r3, pickedCorner, pickedInside, pole })

  // E4: with Ellipse on, a click on the empty map starts no corner-by-corner shape.
  await tool(gm, 'drawZone')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, xy([1500, 300]))
  const drafting = await gm.evaluate(() => canvas.pczm.tools.drawZone?.drafting ?? null)
  await gm.evaluate(() => canvas.pczm.tools.drawZone?.cancel?.())
  p.check(drafting === false, 'with Ellipse on, a click on the empty map starts no corner-by-corner shape', { drafting })

  // E5: Shift makes a circle.
  await gm.evaluate(() => canvas.pczm.setSelection())
  before = await zoneIds(gm)
  await gm.keyboard.down('Shift')
  await dragThrough(gm, [xy([1500, 500]), xy([1600, 540]), xy([1740, 580])])
  await gm.keyboard.up('Shift')
  const circle = await newZone(gm, before)
  const e5 = onEllipse(circle)
  p.check(e5.ok && near([e5.box.x, e5.box.y], [1500, 500]) && near([e5.box.w, e5.box.h], [240, 240]),
    'a drag with Shift makes the box square: a circle, as wide as the drag is long', e5)

  // E6: the adjust tool's four handles; dragging one moves that side.
  await tool(gm, 'adjustObject')
  const h6 = await shapeHandles(gm, pondId)
  const sides = [[1000, 650], [800, 800], [600, 650], [800, 500]]
  p.check(h6.length === 4 && sides.every(s => h6.some(h => near(h, s))),
    'the adjust tool shows four handles on an ellipse, at its right, bottom, left and top, not its 64 corners', h6)
  await dragThrough(gm, [xy([1000, 650]), xy([1050, 655]), xy([1100, 660])])
  await gm.waitForTimeout(scaled(600))
  const wide = await savedObj(gm, pondId)
  const e6 = onEllipse(wide)
  p.check(e6.ok && near([e6.box.x, e6.box.w], [600, 500]) && near([e6.box.y, e6.box.h], [500, 300]),
    'dragging its right handle moves its right side: still an ellipse, its left side, top and bottom where they were', e6)
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(600))
  const narrow = await savedObj(gm, pondId)
  p.check(near([boxOf(narrow)?.x, boxOf(narrow)?.w], [600, 400]) && onEllipse(narrow).ok, 'one undo puts that side back', onEllipse(narrow))

  // E7: the zone tool shows the same four handles, a double-click on the edge adds no corner, and a handle resizes it.
  await tool(gm, 'drawZone')
  await select(gm, pondId)
  const zoneHandles = await gm.evaluate(() => { canvas.pczm.tools.drawZone.updateIndicators(); return canvas.pczm.preview.children.length })
  // Between two of its corners, on its edge, at about 30 degrees.
  const edge = [800 + 200 * Math.cos(Math.PI / 6), 650 + 150 * Math.sin(Math.PI / 6)]
  await clickAt(gm, xy(edge), { clicks: 2 })
  await gm.waitForTimeout(scaled(600))
  const afterDouble = await savedObj(gm, pondId)
  await select(gm, pondId)
  await gm.evaluate(() => canvas.pczm.tools.drawZone.updateIndicators())
  await dragThrough(gm, [xy([800, 800]), xy([800, 830]), xy([800, 860])])
  await gm.waitForTimeout(scaled(600))
  const tall = await savedObj(gm, pondId)
  p.check(zoneHandles === 4 && onEllipse(afterDouble).ok && onEllipse(tall).ok && near([boxOf(tall)?.y, boxOf(tall)?.h], [500, 360]) && near([boxOf(tall)?.x, boxOf(tall)?.w], [600, 400]),
    'the zone tool shows the same four handles; a double-click on its edge adds no corner, and dragging its bottom handle moves its bottom side',
    { zoneHandles, afterDouble: onEllipse(afterDouble), tall: onEllipse(tall) })

  // E8: moved by a drag and an arrow, and grown with ], it stays an ellipse.
  await tool(gm, 'selectObject')
  await select(gm, pondId)
  const m0 = await savedObj(gm, pondId)
  await dragThrough(gm, [xy([700, 700]), xy([750, 725]), xy([800, 750])])
  await gm.waitForTimeout(scaled(600))
  const m1 = await savedObj(gm, pondId)
  await select(gm, pondId)
  await gm.keyboard.press('ArrowRight')
  await gm.waitForTimeout(scaled(900))
  const m2 = await savedObj(gm, pondId)
  await gm.keyboard.press(']')
  await gm.waitForTimeout(scaled(900))
  const m3 = await savedObj(gm, pondId)
  const b0 = boxOf(m0), b1 = boxOf(m1), b2 = boxOf(m2), b3 = boxOf(m3)
  p.check(onEllipse(m1).ok && onEllipse(m2).ok && onEllipse(m3).ok && !!b0 && !!b1 && !!b2 && !!b3 &&
    near([b1.x - b0.x, b1.y - b0.y], [100, 50], 2) && near([b2.x - b1.x, b2.y - b1.y], [1, 0], 0.01) && Math.abs(b3.w / b2.w - 1.25) < 0.01,
  'moved by a drag and an arrow key, and grown with ], it stays an ellipse', { m1: onEllipse(m1), m2: onEllipse(m2), m3: onEllipse(m3) })

  // E9: a duplicate is an ellipse too.
  const dup = await gm.evaluate(async (id) => {
    const L = canvas.pczm
    L.setSelection(...L.objects.filter(o => o.id === id))
    const ids = new Set(L.objects.map(o => o.id))
    await L.duplicateSelection()
    await new Promise(r => setTimeout(r, 1000))
    return (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'zone' && !ids.has(o.id)) ?? null
  }, pondId)
  p.check(onEllipse(dup).ok, 'a duplicated ellipse is an ellipse', onEllipse(dup))
  if (dup) await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id: dup.id })

  // E10: a reload keeps it, with its four handles, and a player sees it drawn round.
  await reload(gm)
  await viewScene(gm, sceneId)
  await tool(gm, 'adjustObject')
  const reloaded = await savedObj(gm, pondId)
  const h10 = await shapeHandles(gm, pondId)
  const pl = await p.pageAs(PLAYER)
  await pl.addStyleTag({ content: '#pause { display: none !important; }' })
  await viewScene(pl, sceneId)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id), pondId, { timeout: 20000 }).catch(() => {})
  await pl.waitForTimeout(scaled(600))
  const r10 = await roundness(pl, reloaded)
  p.check(onEllipse(reloaded).ok && h10.length === 4 && isRound(r10), 'a reload keeps it an ellipse with four handles, and a player sees it drawn round', { reloaded: onEllipse(reloaded), handles: h10.length, r10 })

  // E11: the API.
  const api = await gm.evaluate(async (apiPath) => {
    const a = eval(apiPath)
    const read = (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null
    try {
      const [lake] = await a.add(a.zone({ ellipse: { x: 2200, y: 1400, rx: 300, ry: 150 }, name: 'Lake' }))
      const [ring] = await a.add(a.area({ ellipse: { x: 2500, y: 600, rx: 120 } }))
      await new Promise(r => setTimeout(r, 800))
      const refused = async (fn) => { try { await fn(); return false } catch { return true } }
      return {
        lake: read(lake),
        ring: read(ring),
        badRadius: await refused(() => a.add(a.zone({ ellipse: { x: 100, y: 100, rx: 0, ry: 40 } }))),
        badNumber: await refused(() => a.add(a.area({ ellipse: { x: 'a', y: 100, rx: 50 } }))),
        badFlag: await refused(() => a.update({ id: ring, ellipse: 'yes' }))
      }
    } catch (err) {
      return { error: String(err?.message ?? err) }
    }
  }, API)
  const lakeE = onEllipse(api.lake), ringE = onEllipse(api.ring)
  p.check(!api.error && lakeE.ok && near([lakeE.box.x, lakeE.box.y], [1900, 1250]) && near([lakeE.box.w, lakeE.box.h], [600, 300]) && api.lake?.name === 'Lake' &&
    ringE.ok && api.ring?.type === 'area' && near([ringE.box.w, ringE.box.h], [240, 240]) && api.badRadius && api.badNumber && api.badFlag,
  "the API's zone() and area() take ellipse: { x, y, rx, ry } (ry left out: a circle), and refuse a bad one", { error: api.error, lake: lakeE, ring: ringE, badRadius: api.badRadius, badNumber: api.badNumber, badFlag: api.badFlag })

  // E12: Delete in the zone tool, with a side handle picked.
  const drop = await gm.evaluate(async (api) => { const a = eval(api); return (await a.add(a.zone({ ellipse: { x: 400, y: 1600, rx: 200, ry: 120 }, name: '' })))[0] }, API)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), drop)
  await tool(gm, 'drawZone')
  await select(gm, drop)
  await gm.evaluate(() => canvas.pczm.tools.drawZone.updateIndicators())
  await clickAt(gm, xy([600, 1600]))
  const pickedSide = await gm.evaluate(() => canvas.pczm.tools.drawZone.selectedAdjustmentPoint?.index ?? null)
  await gm.keyboard.press('Delete')
  await gm.waitForTimeout(scaled(700))
  const dropLeft = await savedObj(gm, drop)
  p.check(pickedSide !== null && dropLeft === null, 'in the zone tool, Delete with one of its side handles picked takes the ellipse', { pickedSide, left: !!dropLeft })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
