#!/usr/bin/env node
// dev:opacity: an opacity of its own for every object. Symbols, waypoints, lines, labels and images save
// an `opacity` (5% to 100% in steps of 5%, null at full); the select tool's right-click menu has an
// opacity slider for them, beside the fill opacity slider areas keep.
// - Every symbol, waypoint, line, label and image is saved with `opacity: null`. A symbol's menu has the
//   slider at 100%; an area's alone has only its fill opacity; a symbol and an area together have both,
//   each acting on its own kinds.
// - A label, a symbol, a waypoint, a line and an image at 50% are drawn half see-through (read back
//   from the drawn map); a barrier line's end ticks fade with its stroke, not on top of it. The slider
//   changes several objects as one edit, which one undo takes back.
// - A line is faded in a drag's quick redraw (a plain alpha) as in a full one (one alpha filter).
// - The halos of the symbols at one opacity are drawn together, at that opacity. A faded symbol cuts
//   the line under it only as much as it is drawn.
// - A hidden object is dimmed for the Gamemaster on top of its opacity, down to a floor; a player is
//   not shown it.
// - A double-click on the slider puts it back to full. A duplicate, a change of style and a paste keep
//   it; it survives a reload, and a player sees it. The API builders take it (in 5% steps, full saved
//   as null), and an export draws it, a hidden object asked for at its opacity, its faded strokes as
//   sharp at 2x as its opaque ones.
// - On a map saved before opacity (its objects stored without the key, an area's in its old place), a
//   save does not rebuild the map's objects, so a slider moved twice in one menu keeps both moves.
import { PROBE_TAG, clickAt, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:opacity', { watchdogMs: 420000 })
const PLAYER = `${PROBE_TAG} Opacity Player`
const RED = '#b3261e'
const BLUE = '#1f5fa8'

const SYMBOL = { x: 600, y: 500 }
const ROAD_MID = { x: 1000, y: 900 }
const LABEL = { x: 1400, y: 500 }
const IMG = [1840, 440, 120, 120]
const AREA = { x: 2000, y: 1300 }
const PASTE_AT = { x: 2500, y: 300 }
// Boxes of the drawn map, in canvas pixels (the probe's Scene has no padding: they are Scene points too).
const BOX = {
  sym: { x: SYMBOL.x - 40, y: SYMBOL.y - 40, w: 80, h: 80 },
  halo: { x: SYMBOL.x - 60, y: SYMBOL.y - 60, w: 120, h: 120 },
  label: { x: 1300, y: 470, w: 200, h: 60 },
  // Inside the 12 px stroke of the road, halfway along it; the same on the wall.
  road: { x: 980, y: 897, w: 40, h: 6 },
  wall: { x: 980, y: 1297, w: 40, h: 6 },
  // The wall's first end, where its tick (4 px wide, 40 long) crosses its 12 px stroke.
  wallEnd: { x: 597, y: 1290, w: 7, h: 20 },
  img: { x: 1880, y: 480, w: 40, h: 40 },
  // On the red line, inside the footprint of the symbol standing on it.
  sym2: { x: 990, y: 1696, w: 20, h: 8 }
}

const saved = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id), id)
const savedIds = (page) => page.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).map(o => o.id))
/** The saved opacity of each object ("absent" when it has no such key). */
const opacities = (page, ids) => page.evaluate((ids) => {
  const all = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
  return ids.map(id => { const o = all.find(x => x.id === id); return o && 'opacity' in o ? o.opacity : 'absent' })
}, ids)
/** Wait until every one of the objects is saved with this opacity (null included); falsy if never. */
const savedAs = (page, ids, value, timeout = 8000) => until(page, ({ ids, value }) => {
  const all = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
  return ids.every(id => { const o = all.find(x => x.id === id); return !!o && 'opacity' in o && o.opacity === value })
}, { ids, value }, { timeout })
/** Set objects' opacity through the API, where the menu is not what is checked. */
const setOpacity = async (page, ids, opacity) => {
  await page.evaluate(async ({ ids, opacity }) => {
    await game.modules.get('point-crawl-and-zone-maps').api.update(ids.map(id => ({ id, opacity })))
  }, { ids, opacity })
  await page.waitForTimeout(scaled(400))
}
/** The drawn map's pixels in a box: the greatest and least alpha, and the most common color of the pixels near the greatest. */
const alphaIn = (page, box) => page.evaluate((box) => {
  const px = canvas.app.renderer.extract.pixels(canvas.pczm.renderTexture, new PIXI.Rectangle(Math.round(box.x), Math.round(box.y), box.w, box.h))
  let max = 0, min = 255
  for (let i = 3; i < px.length; i += 4) { max = Math.max(max, px[i]); min = Math.min(min, px[i]) }
  const colors = new Map()
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 8 || px[i + 3] < max - 16) continue
    const key = '#' + [px[i], px[i + 1], px[i + 2]].map(v => Math.min(255, Math.round(v / 8) * 8).toString(16).padStart(2, '0').slice(-2)).join('')
    colors.set(key, (colors.get(key) ?? 0) + 1)
  }
  let color = null, n = 0
  for (const [k, c] of colors) if (c > n) { color = k; n = c }
  return { max, min, color }
}, box)
/** The share of a box's pixels that are the red line drawn opaque (alpha 200 or more, near red). */
const redShare = (page, box) => page.evaluate(({ box, RED }) => {
  const px = canvas.app.renderer.extract.pixels(canvas.pczm.renderTexture, new PIXI.Rectangle(Math.round(box.x), Math.round(box.y), box.w, box.h))
  const want = [1, 3, 5].map(i => parseInt(RED.slice(i, i + 2), 16))
  let red = 0
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= 200 && [0, 1, 2].every(k => Math.abs(px[i + k] - want[k]) <= 40)) red++
  return Math.round(red / (box.w * box.h) * 1000) / 1000
}, { box, RED })
/** Whether a drawn color is near a #rrggbb one. */
const near = (drawn, want, tol = 32) => {
  if (!drawn) return false
  const a = [1, 3, 5].map(i => parseInt(drawn.slice(i, i + 2), 16))
  const b = [1, 3, 5].map(i => parseInt(want.slice(i, i + 2), 16))
  return a.every((v, i) => Math.abs(v - b[i]) <= tol)
}
/** An alpha (0 to 255) of about half. */
const half = (a) => typeof a === 'number' && Math.abs(a - 0.5 * 255) <= 16
const about = (a, b, tol = 0.01) => typeof a === 'number' && Math.abs(a - b) < tol
/** An object's sprite's alpha on a page, or null when it has no sprite drawn. */
const spriteAlpha = (page, id) => page.evaluate((id) => {
  const s = canvas.pczm?.objects?.find(o => o.id === id)?.sprite
  return s && !s.destroyed ? s.alpha : null
}, id)
const alphaReaches = (page, id, want) => until(page, ({ id, want }) => {
  const s = canvas.pczm?.objects?.find(o => o.id === id)?.sprite
  return !!s && !s.destroyed && Math.abs(s.alpha - want) < 0.01
}, { id, want }, { timeout: 6000 })
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const deselect = async (page) => {
  await page.evaluate(() => canvas.pczm.setSelection())
  await page.waitForTimeout(scaled(400))
}
const menuAt = async (page, point) => {
  await clickAt(page, point, { button: 'right' })
  await page.waitForTimeout(scaled(300))
}
const closeMenu = async (page) => {
  await page.mouse.move(10, 10)
  await page.waitForTimeout(scaled(600))
  // A menu the pointer never entered is never left: the select tool closes it, as a pointer moving away does.
  await page.evaluate(() => canvas.pczm.tools?.selectObject?.closeMenu?.())
  await page.waitForTimeout(scaled(200))
}
const slider = (page, name) => page.locator(`.pczm-menu input[type="range"][name="${name}"]`)
const sliderNames = (page) => page.evaluate(() => [...document.querySelectorAll('.pczm-menu input[type="range"]')].map(i => i.name))
/** Set a slider of the open menu (Playwright's fill sends input, then change, as a release does); whether it was there. */
const slide = async (page, name, value) => {
  const s = slider(page, name)
  if (!(await s.count())) return false
  await s.first().fill(String(value))
  await page.waitForTimeout(scaled(300))
  return true
}
/** Move the pointer over a canvas point (panned there), then press keys with nothing focused. */
const pressAt = async (page, point, keys) => {
  await page.evaluate((pt) => canvas.pan({ x: pt.x, y: pt.y, scale: 1 }), point)
  await page.waitForTimeout(scaled(300))
  const s = await page.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), point)
  await page.mouse.move(s.x - 10, s.y - 10)
  await page.mouse.move(s.x, s.y, { steps: 3 })
  await page.waitForTimeout(150)
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.keyboard.press(keys)
  await page.waitForTimeout(scaled(700))
}
/** A plain-colored PNG, uploaded to the box's data folder (the box is reset after every run). */
const upload = (page, name, color, w, h) => page.evaluate(async ({ name, color, w, h }) => {
  const c = new OffscreenCanvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  const blob = await c.convertToBlob({ type: 'image/png' })
  const FP = foundry.applications.apps.FilePicker.implementation
  try { await FP.createDirectory('data', 'pczm-probe') } catch {}
  const r = await FP.upload('data', 'pczm-probe', new File([blob], name, { type: 'image/png' }), {}, { notify: false })
  return r?.path
}, { name, color, w, h })

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'opacity')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))

  const src = await upload(gm, 'opacity.png', BLUE, 120, 120)
  if (!src) throw new Error('the test image could not be uploaded')
  const ids = await gm.evaluate(async ({ src, IMG, RED }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [sym, road, wall, label, img, area, red, sym2] = await api.add([
      api.symbol({ x: 600, y: 500, symbol: 'major-settlement', size: 2 }),
      api.line({ from: [600, 900], to: [1400, 900], style: 'major', size: 3 }),
      api.line({ from: [600, 1300], to: [1400, 1300], style: 'barrier' }),
      api.label({ text: 'Greyhaven', x: 1400, y: 500, size: 2, style: 'bold' }),
      api.image({ src, x: IMG[0], y: IMG[1], width: IMG[2], height: IMG[3] }),
      api.area({ points: [[1850, 1150], [2150, 1150], [2150, 1450], [1850, 1450]], pattern: 'solid' }),
      api.line({ from: [600, 1700], to: [1400, 1700], style: 'major', size: 3, color: RED }),
      api.symbol({ x: 1000, y: 1700, symbol: 'major-settlement', size: 2 })
    ])
    const [wp] = await api.add(api.waypoint({ line: road, t: 0.25 }))
    // A row of symbols, set to the opacity of the first one for the halo step. Inside the Scene, which is 2000 high.
    const row = await api.add(Array.from({ length: 10 }, (_, i) => api.symbol({ x: 1700 + i * 120, y: 1900, symbol: 'minor-site' })))
    return { sym, road, wall, label, img, area, red, sym2, wp, row }
  }, { src, IMG, RED })
  await tool(gm, 'selectObject')
  await until(gm, ({ label, img }) => {
    const L = canvas.pczm
    const t = L.objects.find(o => o.id === label)
    const i = L.objects.find(o => o.id === img)
    return !!t?.sprite && i?.sprite instanceof PIXI.Sprite && !!i.sprite.parent
  }, ids, { timeout: 20000 })
  await deselect(gm)
  const content = await gm.evaluate(() => canvas.pczm.color)

  // C1: the flag.
  const flag = await gm.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? [])
    .filter(o => ['symbol', 'waypoint', 'line', 'text', 'image'].includes(o.type))
    .map(o => ({ type: o.type, has: 'opacity' in o, opacity: o.opacity ?? null })))
  p.check(flag.length === 18 && flag.every(o => o.has && o.opacity === null),
    'every symbol, waypoint, line, label and image is saved with an opacity, null at full', flag.filter(o => !o.has || o.opacity !== null).slice(0, 6))

  // C2: which sliders the menu has.
  await select(gm, ids.sym)
  await menuAt(gm, SYMBOL)
  const symMenu = await sliderNames(gm)
  const symValue = symMenu.includes('objectOpacity') ? Number(await slider(gm, 'objectOpacity').first().inputValue()) : null
  await p.shot(gm, 'menu')
  await closeMenu(gm)
  await select(gm, ids.area)
  await menuAt(gm, AREA)
  const areaMenu = await sliderNames(gm)
  await closeMenu(gm)
  await select(gm, ids.sym, ids.area)
  await menuAt(gm, SYMBOL)
  const bothMenu = await sliderNames(gm)
  await closeMenu(gm)
  p.check(symMenu.includes('objectOpacity') && symValue === 1 && areaMenu.includes('opacity') && !areaMenu.includes('objectOpacity') &&
    bothMenu.includes('objectOpacity') && bothMenu.includes('opacity'),
    "a symbol's menu has an opacity slider at 100%; an area's alone has only its fill opacity; the two together have both", { symMenu, symValue, areaMenu, bothMenu })

  // C3: a label, from the slider.
  await select(gm, ids.label)
  await menuAt(gm, LABEL)
  const labelSlid = await slide(gm, 'objectOpacity', 0.5)
  await closeMenu(gm)
  if (labelSlid) await savedAs(gm, [ids.label], 0.5)
  await deselect(gm)
  const labelHalf = await alphaIn(gm, BOX.label)
  const [labelSaved] = await opacities(gm, [ids.label])
  p.check(labelSaved === 0.5 && half(labelHalf.max) && near(labelHalf.color, content),
    'a label set to 50% with the slider is saved as 0.5 and drawn half see-through, in its color', { labelSlid, labelSaved, ...labelHalf, content })
  await setOpacity(gm, [ids.label], 0.5)

  // C4: four kinds at once, one edit.
  const four = [ids.sym, ids.road, ids.wp, ids.img]
  await select(gm, ...four)
  const h0 = await gm.evaluate(() => canvas.pczm.undoHistory.length)
  await menuAt(gm, ROAD_MID)
  const fourSlid = await slide(gm, 'objectOpacity', 0.5)
  await closeMenu(gm)
  const fourSaved = fourSlid ? !!(await savedAs(gm, four, 0.5)) : false
  const h1 = await gm.evaluate(() => canvas.pczm.undoHistory.length)
  const fourSeen = await opacities(gm, four)
  // Undo only an edit the slider made: on a map without it, an undo would take back another edit.
  let undone = null, redone = null
  if (fourSaved && h1 === h0 + 1) {
    await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.undo() })
    undone = !!(await savedAs(gm, four, null))
    await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.redo() })
    redone = !!(await savedAs(gm, four, 0.5))
  }
  p.check(fourSaved && h1 === h0 + 1 && undone && redone,
    'a symbol, a line, a waypoint and an image set to 50% with the slider are saved so as one edit; one undo puts all four back to full, redo again',
    { fourSlid, saved: fourSeen, edits: h1 - h0, undone, redone })
  await setOpacity(gm, four, 0.5)

  // C5: a symbol and a waypoint drawn at 50%.
  await deselect(gm)
  const symHalf = await alphaIn(gm, BOX.sym)
  await alphaReaches(gm, ids.wp, 0.5)
  const wpAlpha = await spriteAlpha(gm, ids.wp)
  p.check(half(symHalf.max) && about(wpAlpha, 0.5, 0.001), "a symbol at 50% is drawn half see-through, and a waypoint's sprite at alpha 0.5", { sym: symHalf.max, wpAlpha })

  // C6: lines, and a barrier's ticks faded with its stroke.
  await setOpacity(gm, [ids.wall], 0.5)
  await deselect(gm)
  const road6 = await alphaIn(gm, BOX.road)
  const wall6 = await alphaIn(gm, BOX.wall)
  const end6 = await alphaIn(gm, BOX.wallEnd)
  p.check(half(road6.max) && half(wall6.max) && end6.max >= 100 && end6.max <= 0.5 * 255 + 16,
    "lines at 50% are drawn half see-through, a barrier's end tick faded with its stroke as one, not twice over it", { road: road6.max, wall: wall6.max, end: end6.max })

  // C7: a drag's quick redraw fades a line with its alpha, a full one with a filter.
  const quick = await gm.evaluate(({ road, box }) => {
    const L = canvas.pczm
    const read = () => {
      const px = canvas.app.renderer.extract.pixels(L.renderTexture, new PIXI.Rectangle(box.x, box.y, box.w, box.h))
      let max = 0
      for (let i = 3; i < px.length; i += 4) max = Math.max(max, px[i])
      return max
    }
    const gfx = () => L.displayCache.get(road)?.sprite
    L.redraw(false)
    const g = gfx()
    const low = { max: read(), filters: g?.filters == null ? null : g.filters.length, alpha: g?.alpha ?? null }
    L.redraw()
    const h = gfx()
    const high = { max: read(), filters: h?.filters == null ? null : h.filters.length, filterAlpha: h?.filters?.[0]?.alpha ?? null, alpha: h?.alpha ?? null }
    return { low, high }
  }, { road: ids.road, box: BOX.road })
  p.check(half(quick.low.max) && quick.low.filters === null && quick.high.filters === 1,
    "a line at 50% is drawn half see-through in a drag's quick redraw (its alpha, no filter), and through one filter in a full one", quick)

  // C8: an image.
  const img8 = await alphaIn(gm, BOX.img)
  p.check(half(img8.max) && half(img8.min), 'an image at 50% is drawn half see-through all over', img8)
  await p.shot(gm, 'faded')

  // C9: halos, in this client only.
  await setOpacity(gm, ids.row, 0.5)
  const halo = await gm.evaluate((box) => {
    const L = canvas.pczm
    L.setSelection()
    const was = L.halo
    L.halo = true
    try {
      L.redraw()
      const want = [1, 3, 5].map(i => parseInt(L.haloColorShown.slice(i, i + 2), 16))
      const px = canvas.app.renderer.extract.pixels(L.renderTexture, new PIXI.Rectangle(box.x, box.y, box.w, box.h))
      let max = 0, n = 0
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 24 || ![0, 1, 2].every(k => Math.abs(px[i + k] - want[k]) <= 40)) continue
        n++
        max = Math.max(max, px[i + 3])
      }
      const alphas = (L.drawn[3]?.children ?? []).map(c => c.filters?.[0]?.uniforms?.alpha ?? null)
      return { max, n, halfContainers: alphas.filter(a => a === 0.5).length, alphas }
    } finally {
      L.halo = was
      L.redraw()
    }
  }, BOX.halo)
  p.check(halo.n > 20 && half(halo.max), "with the halo on, a symbol at 50% has its halo drawn at 50%, its copies not piled up", { max: halo.max, n: halo.n })
  p.check(halo.halfContainers === 1, 'the halos of all the symbols at 50% are drawn in one container, at alpha 0.5', halo.alphas)

  // C10: a faded symbol cuts the line under it only partly.
  await deselect(gm)
  const cut = await redShare(gm, BOX.sym2)
  await setOpacity(gm, [ids.sym2], 0.05)
  const through = await redShare(gm, BOX.sym2)
  p.check(cut < 0.05 && through >= 0.5, 'a symbol at full cuts the line under it; at 5% the line shows through it', { cut, through })

  // C11: hidden, for the Gamemaster and for a player.
  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, sceneId)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id)?.sprite, ids.label, { timeout: 20000 })
  await setOpacity(gm, [ids.sym], 0.5)
  await gm.evaluate(async (id) => { await game.modules.get('point-crawl-and-zone-maps').api.hide(id) }, ids.sym)
  await alphaReaches(gm, ids.sym, 0.2)
  const dimmed = await spriteAlpha(gm, ids.sym)
  const plGone = await until(pl, (id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    return !!o && o.isRevealed === false && o.sprite === undefined
  }, ids.sym)
  await setOpacity(gm, [ids.sym], 0.05)
  await alphaReaches(gm, ids.sym, 0.1)
  const floor = await spriteAlpha(gm, ids.sym)
  await gm.evaluate(async (id) => { await game.modules.get('point-crawl-and-zone-maps').api.reveal(id) }, ids.sym)
  await alphaReaches(gm, ids.sym, 0.05)
  const shown = await spriteAlpha(gm, ids.sym)
  p.check(about(dimmed, 0.2) && about(floor, 0.1) && about(shown, 0.05) && !!plGone,
    'a hidden symbol at 50% is drawn at 0.2 for the Gamemaster, at 5% at the floor of 0.1, at 0.05 revealed; the player is not shown it', { dimmed, floor, shown, plGone })

  // C12: a symbol and an area together, each slider acting on its own kind.
  await select(gm, ids.sym, ids.area)
  await menuAt(gm, SYMBOL)
  const mixedObject = await slide(gm, 'objectOpacity', 0.3)
  if (mixedObject) await savedAs(gm, [ids.sym], 0.3)
  const [symFirst, areaFirst] = await opacities(gm, [ids.sym, ids.area])
  const mixedFill = await slide(gm, 'opacity', 0.6)
  if (mixedFill) await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.opacity === 0.6, ids.area, { timeout: 8000 })
  const [symThen, areaThen] = await opacities(gm, [ids.sym, ids.area])
  await closeMenu(gm)
  p.check(mixedObject && symFirst === 0.3 && areaFirst === null, 'with a symbol and an area selected, the opacity slider sets the symbol only', { mixedObject, sym: symFirst, area: areaFirst })
  p.check(mixedFill && areaThen === 0.6 && symThen === 0.3, "and the fill opacity slider sets the area's fill only", { mixedFill, sym: symThen, area: areaThen })

  // C13: a double-click puts it back to full.
  await setOpacity(gm, [ids.sym], 0.3)
  await select(gm, ids.sym)
  await menuAt(gm, SYMBOL)
  const canReset = (await slider(gm, 'objectOpacity').count()) > 0
  if (canReset) await slider(gm, 'objectOpacity').first().dispatchEvent('dblclick')
  await closeMenu(gm)
  const reset = canReset ? !!(await savedAs(gm, [ids.sym], null)) : false
  await deselect(gm)
  const full = await alphaIn(gm, BOX.sym)
  const fullAlpha = await spriteAlpha(gm, ids.sym)
  p.check(reset && fullAlpha === 1 && full.max >= 240, 'a double-click on the slider puts the symbol back to full: saved as null, drawn opaque', { canReset, reset, fullAlpha, max: full.max })

  // C14: a duplicate, a change of style and a paste keep it.
  await setOpacity(gm, [ids.road, ids.label], 0.5)
  const beforeDup = await savedIds(gm)
  await select(gm, ids.road)
  await menuAt(gm, ROAD_MID)
  const dup = gm.locator('.pczm-menu [data-option="duplicate"]').first()
  const hasDup = await dup.count()
  if (hasDup) await dup.click()
  const copy = await until(gm, (before) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'line' && !before.includes(o.id)) ?? null, beforeDup, { timeout: 8000 })
  await select(gm, ids.road)
  await menuAt(gm, ROAD_MID)
  const minor = gm.locator('.pczm-menu [data-look="minor"]').first()
  const hasLook = await minor.count()
  if (hasLook) await minor.click()
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.style === 'minor', ids.road, { timeout: 8000 })
  const restyled = await saved(gm, ids.road)
  const beforePaste = await savedIds(gm)
  await select(gm, ids.label)
  await pressAt(gm, LABEL, 'Control+c')
  await pressAt(gm, PASTE_AT, 'Control+v')
  const pasted = await until(gm, (before) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'text' && !before.includes(o.id)) ?? null, beforePaste, { timeout: 8000 })
  p.check(copy?.opacity === 0.5 && restyled?.style === 'minor' && restyled?.opacity === 0.5 && pasted?.opacity === 0.5,
    'a duplicate of the road, the road changed to another style and a pasted copy of the label keep their 50%',
    { hasDup, copy: copy?.opacity, hasLook, style: restyled?.style, restyled: restyled?.opacity, pasted: pasted?.opacity })

  // C15: a reload, and a player.
  await reload(gm)
  await viewScene(gm, sceneId)
  await tool(gm, 'selectObject')
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, ids.label, { timeout: 20000 })
  await gm.waitForTimeout(scaled(500))
  const gmLabel = await alphaIn(gm, BOX.label)
  p.check(half(gmLabel.max), 'after a reload the label is still drawn at 50%', gmLabel)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id)?.sprite, ids.label, { timeout: 20000 })
  await pl.waitForTimeout(scaled(500))
  const plLabel = await alphaIn(pl, BOX.label)
  p.check(half(plLabel.max), 'a player sees the label at 50%', plLabel)

  // C16: the API.
  const built = await gm.evaluate((road) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const of = (d) => 'opacity' in d ? d.opacity : 'absent'
    return {
      symbol: of(api.symbol({ x: 0, y: 0, opacity: 0.333 })),
      label: of(api.label({ text: 'Faint', x: 0, y: 0, opacity: 0 })),
      line: of(api.line({ from: [0, 0], to: [10, 0], opacity: 1 })),
      waypoint: of(api.waypoint({ line: road, opacity: 0.5 })),
      image: of(api.image({ src: 'pczm-probe/none.png', x: 0, y: 0, width: 10, height: 10, opacity: 0.5 })),
      plain: 'opacity' in api.symbol({ x: 0, y: 0 })
    }
  }, ids.road)
  p.check(built.symbol === 0.35 && built.label === 0.05 && built.line === null && built.waypoint === 0.5 && built.image === 0.5 && built.plain === true,
    'the API builders take an opacity, in 5% steps from 5%, full built as null, and always build the key', built)
  await setOpacity(gm, [ids.road], 0.42)
  const rounded = await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.opacity === 0.4, ids.road, { timeout: 8000 })
  p.check(!!rounded, 'an opacity of 0.42 given to update is saved as 0.4', (await opacities(gm, [ids.road]))[0])

  // C17: an export.
  await gm.evaluate(async ({ road, sym }) => {
    await game.modules.get('point-crawl-and-zone-maps').api.update([{ id: road, style: 'major', opacity: 0.5 }, { id: sym, opacity: 0.5, isRevealed: false }])
  }, ids)
  await gm.waitForTimeout(scaled(400))
  const ex = await gm.evaluate(async (boxes) => {
    const sr = canvas.dimensions.sceneRect
    const blob = await game.modules.get('point-crawl-and-zone-maps').api.exportImage({ hidden: true })
    const bmp = await createImageBitmap(blob)
    const c = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = c.getContext('2d')
    ctx.drawImage(bmp, 0, 0)
    const maxIn = (b) => {
      const d = ctx.getImageData(Math.round(b.x - sr.x), Math.round(b.y - sr.y), b.w, b.h).data
      let m = 0
      for (let i = 3; i < d.length; i += 4) m = Math.max(m, d[i])
      return m
    }
    return { road: maxIn(boxes.road), sym: maxIn(boxes.sym) }
  }, { road: BOX.road, sym: BOX.sym })
  p.check(half(ex.road) && half(ex.sym), 'an export draws a line at 50% half see-through, and a hidden symbol at 50% asked for at its 50%, not dimmed', ex)
  await gm.evaluate(async (id) => { await game.modules.get('point-crawl-and-zone-maps').api.reveal(id) }, ids.sym)

  // C19: at 2x, a faded line is as sharp as an opaque one. Two diagonal lines (their edges anti-aliased),
  // one at 50% and one opaque; across each, along a row of the export, as many pixels part-way between
  // clear and the line's own alpha. Drawn at 1x and stretched, a faded line's edges are twice as wide.
  const diag = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    return await api.add([
      api.line({ from: [2250, 650], to: [2650, 1050], style: 'major', size: 2, opacity: 0.5 }),
      api.line({ from: [2500, 650], to: [2900, 1050], style: 'major', size: 2 })
    ])
  })
  await until(gm, (ids) => ids.every(id => !!canvas.pczm.objects.find(o => o.id === id)), diag)
  const sharp = await gm.evaluate(async () => {
    const rect = { x: 2200, y: 600, width: 750, height: 500 }
    const blob = await game.modules.get('point-crawl-and-zone-maps').api.exportImage({ rect, scale: 2 })
    const bmp = await createImageBitmap(blob)
    const c = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = c.getContext('2d')
    ctx.drawImage(bmp, 0, 0)
    // The row at y 850, 40 px either side of where each line crosses it, in export pixels.
    const edges = (x) => {
      const d = ctx.getImageData((x - 40 - rect.x) * 2, (850 - rect.y) * 2, 160, 1).data
      let max = 0
      for (let i = 3; i < d.length; i += 4) max = Math.max(max, d[i])
      let n = 0
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0.1 * max && d[i] < 0.9 * max) n++
      const profile = []
      for (let i = 3; i < d.length; i += 4) if (d[i]) profile.push(d[i])
      return { max, n, profile: profile.join(' ') }
    }
    return { faded: edges(2450), opaque: edges(2700) }
  })
  console.log(`  note  2x export profiles: faded ${sharp.faded.profile} | opaque ${sharp.opaque.profile}`)
  p.check(half(sharp.faded.max) && sharp.opaque.max >= 240 && sharp.faded.n <= sharp.opaque.n + 1,
    'in a 2x export a line at 50% is as sharp as an opaque one: its edges no wider', { faded: { max: sharp.faded.max, n: sharp.faded.n }, opaque: { max: sharp.opaque.max, n: sharp.opaque.n } })

  // C20: a map saved before opacity. A symbol and an area are written into the flag as that build stored
  // them (no opacity key; an area's after its pattern), then moved twice with the menu's sliders, without
  // closing it: both moves are kept, and the map's objects are not rebuilt by the saves.
  const old = await gm.evaluate(async () => {
    const L = canvas.pczm
    const sym = { id: 'oldOpacitySym1', type: 'symbol', isRevealed: true, sort: 900, color: null, point: { point: [2700, 1500], sourceId: null, sourceT: null }, symbol: 'minor-site', size: null, link: null }
    const area = { id: 'oldOpacityArea1', type: 'area', isRevealed: true, sort: 901, color: null, points: [[2600, 1400], [2950, 1400], [2950, 1650], [2600, 1650]], pattern: 'solid', opacity: null, over: null }
    await canvas.scene.update({ [`flags.point-crawl-and-zone-maps.objects.${sym.id}`]: sym, [`flags.point-crawl-and-zone-maps.objects.${area.id}`]: area })
    return { sym: sym.id, area: area.id }
  })
  await until(gm, (ids) => ids.every(id => !!canvas.pczm.objects.find(o => o.id === id)), [old.sym, old.area], { timeout: 8000 })
  await gm.evaluate((ids) => { window.__pczmOld = ids.map(id => canvas.pczm.objects.find(o => o.id === id)) }, [old.sym, old.area])
  await select(gm, old.sym, old.area)
  await menuAt(gm, { x: 2700, y: 1500 })
  const s1 = await slide(gm, 'objectOpacity', 0.5)
  if (s1) await savedAs(gm, [old.sym], 0.5)
  const a1 = await slide(gm, 'opacity', 0.6)
  if (a1) await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.opacity === 0.6, old.area, { timeout: 6000 })
  const s2 = await slide(gm, 'objectOpacity', 0.3)
  if (s2) await savedAs(gm, [old.sym], 0.3, 6000)
  await closeMenu(gm)
  const [oldSym, oldArea] = await opacities(gm, [old.sym, old.area])
  const kept = await gm.evaluate((ids) => ids.every((id, i) => window.__pczmOld?.[i] === canvas.pczm.objects.find(o => o.id === id)), [old.sym, old.area])
  p.check(s1 && a1 && s2 && oldSym === 0.3 && oldArea === 0.6 && kept,
    'on a map saved before opacity, three slider moves in one menu are all kept, and the saves do not rebuild the objects', { s1, a1, s2, oldSym, oldArea, kept })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
