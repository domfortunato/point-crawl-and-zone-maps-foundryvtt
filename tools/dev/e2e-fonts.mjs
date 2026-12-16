#!/usr/bin/env node
// dev:fonts: a font per label and per zone, bigger labels, and a size for a zone's name.
// - A label and a zone have a font of their own, saved as null while they use the map's. The right-click
//   menu has a dropdown of fonts by name: the map's first, then every label font, showing the one in use
//   ("Several fonts" when they differ); a symbol's menu has none. Picking one changes everything selected
//   that has text (a zone's name and its tags), as one edit, and the menu stays open. It stays open too
//   while the list has the focus and the pointer is off it (over the open list), and closes once the pointer
//   is well away. The map's font changing leaves them alone, and the first choice gives them back to it.
// - A label's size goes up to 12 (it stopped at 4). A zone's name has a size of its own, 0.5 to 12, with
//   its own slider; the tags keep their proportion to it and the zone's shape does not change, nor the
//   name's size when ] grows the shape.
// - A text is rasterised no larger than the graphics card's limit, or 8192 pixels: a long label at 12 is
//   drawn to its end at a lower resolution, also while an export draws it again at 4 times.
// - A zone's menu, the tallest, opened low on the screen moves up so its last row is on it, and stays open
//   on the way to its buttons.
// - Fonts and sizes survive a duplicate and a reload, and a player sees them. A font this build does not
//   know is drawn in the map's and kept. The API's builders take them and refuse what is neither.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:fonts', { watchdogMs: 480000 })
const PLAYER = `${PROBE_TAG} Fonts Player`
const API = "game.modules.get('point-crawl-and-zone-maps').api"
const LONG = 'The Long and Winding Road over the Hills to the Far Grey Sea'

const FREE = { x: 600, y: 300 }
const TOWN = { x: 1400, y: 300 }
const HALL = [[300, 700], [1300, 700], [1300, 1500], [300, 1500]]
const IN_HALL = { x: 420, y: 1420 }

const savedObj = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, id)
const savedIs = (page, id, key, value) => until(page, ({ id, key, value }) => {
  const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
  return !!o && o[key] === value
}, { id, key, value }, { timeout: 5000 })
/** How an object's text is drawn now: the font, its size in pixels, the sprite's size, per text. */
const drawn = (page, id) => page.evaluate((id) => {
  const o = canvas.pczm?.objects.find(o => o.id === id)
  const one = (s) => s && !s.destroyed
    ? { font: [].concat(s.style.fontFamily)[0].replaceAll('"', ''), px: s.style.fontSize, width: s.width, height: s.height, resolution: s.resolution }
    : null
  if (!o) return null
  return o.constructor.type === 'text' ? { text: one(o.sprite) } : { name: one(o.nameSprite), tags: one(o.tagsSprite) }
}, id)
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const menuOn = async (page, ids, point) => {
  await select(page, ...ids)
  await clickAt(page, point, { button: 'right' })
  await page.waitForTimeout(scaled(300))
}
const closeMenu = async (page) => {
  await page.evaluate(async () => { await foundry.applications.instances.get('pczm-context-menu')?.close({ animate: false }) })
  await page.waitForTimeout(scaled(300))
}
const slider = (page, name) => page.locator(`.pczm-menu input[type="range"][name="${name}"]`)
const FONT = '.pczm-menu select[name="font"]'
/** The menu's dropdown of fonts: the ones to pick (value and name), and what it shows now. */
const fontList = (page) => page.evaluate((FONT) => {
  const s = document.querySelector(FONT)
  return s && {
    label: s.getAttribute('aria-label'),
    picks: [...s.options].filter(o => !o.disabled).map(o => [o.value, o.textContent.trim()]),
    shown: s.selectedOptions[0]?.textContent.trim() ?? null,
    value: s.selectedOptions[0]?.disabled ? null : s.value
  }
}, FONT)
const menuOpen = (page) => page.evaluate(() => !!document.querySelector('#pczm-context-menu'))
/** Pick a font in the open menu ('' for the map's), and whether the menu stayed open for the next choice. */
const pickFont = async (page, key) => {
  const list = page.locator(FONT)
  if (!await list.count()) { await closeMenu(page); return null }
  await list.selectOption(key)
  await page.waitForTimeout(scaled(300))
  const open = await menuOpen(page)
  await closeMenu(page)
  return { open }
}
const edits = (page) => page.evaluate(() => canvas.pczm.undoHistory.length)
const undo = async (page) => { await page.evaluate(async () => { await canvas.pczm.undo() }); await page.waitForTimeout(scaled(600)) }
const redo = async (page) => { await page.evaluate(async () => { await canvas.pczm.redo() }); await page.waitForTimeout(scaled(600)) }
const times = (a, b, n, by = 0.06) => !!a && !!b && Math.abs(a / b / n - 1) < by

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'fonts')
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))

  const ids = await gm.evaluate(async ({ api, FREE, TOWN, HALL }) => {
    const a = eval(api)
    const [town] = await a.add(a.symbol({ x: TOWN.x, y: TOWN.y, symbol: 'minor-site' }))
    const [free, plain, hall] = await a.add([
      a.label({ text: 'Greyhaven', x: FREE.x, y: FREE.y }),
      a.label({ text: 'Greyhaven', x: FREE.x, y: FREE.y + 120 }),
      a.zone({ points: HALL, name: 'Hall', tags: ['dark', 'cold'] })
    ])
    return { town, free, plain, hall }
  }, { api: API, FREE, TOWN, HALL })
  await tool(gm, 'selectObject')
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.nameSprite, ids.hall)

  // F1: saved as null while the map's font and the usual size are used.
  const l0 = await savedObj(gm, ids.free), z0 = await savedObj(gm, ids.hall)
  p.check(l0 && 'font' in l0 && l0.font === null && z0 && 'font' in z0 && z0.font === null && 'nameSize' in z0 && z0.nameSize === null,
    "a label and a zone are saved with font null while they use the map's, and a zone with nameSize null", { label: l0 && l0.font, zone: z0 && [z0.font, z0.nameSize] })

  // F2: the dropdown of fonts in the menu.
  const d0 = await drawn(gm, ids.free), h0 = await drawn(gm, ids.hall)
  await menuOn(gm, [ids.free], FREE)
  const list = await fontList(gm)
  await p.shot(gm, 'menu-label')
  await closeMenu(gm)
  await menuOn(gm, [ids.town], TOWN)
  const townList = await fontList(gm)
  await closeMenu(gm)
  const fonts = await gm.evaluate(() => [...CONFIG.pczm.labelFonts])
  p.check(list && list.label && !list.label.startsWith('pczm.') && list.picks.length === fonts.length + 1 && list.picks[0][0] === '' && !list.picks[0][1].startsWith('pczm.') && list.value === '' &&
    fonts.every((f, i) => list.picks[i + 1][0] === f && list.picks[i + 1][1] === f) && townList === null,
  "a label's menu has a dropdown of fonts by name: the map's first, the one in use, then each label font; a symbol's menu has none", { list, townList })

  // F2b: the menu stays while the list has the focus (its open list reaches past the menu), then closes.
  await menuOn(gm, [ids.free], FREE)
  let focused = null
  if (await gm.locator(FONT).count()) {
    const box = await gm.locator(FONT).boundingBox()
    await gm.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 4 })
    await gm.locator(FONT).focus()
    await gm.mouse.move(box.x + box.width / 2, box.y + 110, { steps: 8 })
    await gm.waitForTimeout(scaled(300))
    const below = await menuOpen(gm)
    await gm.mouse.move(60, 900, { steps: 12 })
    await gm.waitForTimeout(scaled(400))
    focused = { below, away: await menuOpen(gm) }
  }
  await closeMenu(gm)
  p.check(focused?.below === true && focused.away === false, 'with the focus in the dropdown the menu stays open when the pointer goes below it, and closes once the pointer is well away', focused)

  // F3: one label changes, as one edit.
  const e0 = await edits(gm)
  await menuOn(gm, [ids.free], FREE)
  const picked = await pickFont(gm, 'VT323')
  await savedIs(gm, ids.free, 'font', 'VT323')
  const d1 = await drawn(gm, ids.free), plain1 = await drawn(gm, ids.plain), s1 = await savedObj(gm, ids.free)
  const e1 = await edits(gm)
  p.check(picked?.open && s1?.font === 'VT323' && d1?.text?.font === 'VT323' && Math.abs(d1.text.width - d0.text.width) > 5 && plain1?.text?.font === d0?.text?.font && e1 === e0 + 1,
    'picking VT323 draws that label in it and saves it, as one edit, the menu still open; the other label keeps the map\'s font', { picked, saved: s1?.font, before: d0?.text, after: d1?.text, other: plain1?.text?.font, edits: e1 - e0 })
  let undone = null, redone = null
  if (e1 > e0) {
    await undo(gm)
    undone = { saved: (await savedObj(gm, ids.free))?.font, font: (await drawn(gm, ids.free))?.text?.font }
    await redo(gm)
    redone = { saved: (await savedObj(gm, ids.free))?.font, font: (await drawn(gm, ids.free))?.text?.font }
  }
  p.check(undone?.saved === null && undone.font === d0.text.font && redone?.saved === 'VT323' && redone.font === 'VT323', 'one undo takes the font back, and redo gives it again', { undone, redone })

  // F4: a label and a zone together, the zone's name and tags both.
  const e2 = await edits(gm)
  await menuOn(gm, [ids.free, ids.hall], IN_HALL)
  const mixed = await fontList(gm)
  await pickFont(gm, 'Orbitron')
  await savedIs(gm, ids.hall, 'font', 'Orbitron')
  const h1 = await drawn(gm, ids.hall), d2 = await drawn(gm, ids.free), e3 = await edits(gm)
  p.check(mixed && mixed.value === null && mixed.shown && !mixed.shown.startsWith('pczm.') && !fonts.includes(mixed.shown) && mixed.shown !== list?.picks[0][1] && h1?.name?.font === 'Orbitron' && h1.tags?.font === 'Orbitron' && d2?.text?.font === 'Orbitron' && e3 === e2 + 1,
    "with a label and a zone selected, whose fonts differ, the dropdown says so; picking one changes the label and the zone's name and tags, as one edit",
    { mixed, zone: [h1?.name?.font, h1?.tags?.font], label: d2?.text?.font, edits: e3 - e2 })

  // F5: the map's font changes the ones that use it, and only them.
  await gm.evaluate(async () => { const L = canvas.pczm; L.labelFont = 'IM Fell English'; L.redraw(); await L.dataChanged() })
  await gm.waitForTimeout(scaled(600))
  const m1 = { plain: (await drawn(gm, ids.plain))?.text?.font, free: (await drawn(gm, ids.free))?.text?.font, zone: (await drawn(gm, ids.hall))?.name?.font }
  p.check(m1.plain === 'IM Fell English' && m1.free === 'Orbitron' && m1.zone === 'Orbitron', "changing the map's label font changes the labels without a font of their own, and leaves the others", m1)

  // F6: back to the map's.
  await menuOn(gm, [ids.hall], IN_HALL)
  const own = await fontList(gm)
  const backPicked = await pickFont(gm, '')
  await gm.waitForTimeout(scaled(500))
  const back = { saved: (await savedObj(gm, ids.hall))?.font, font: (await drawn(gm, ids.hall))?.name?.font }
  p.check(own?.value === 'Orbitron' && backPicked && back.saved === null && back.font === 'IM Fell English',
    "the dropdown shows the zone's own font, and its first choice gives the zone back to the map's", { own, back })

  // F7: the zone's name has a size of its own.
  const h2 = await drawn(gm, ids.hall)
  const e4 = await edits(gm)
  await menuOn(gm, [ids.hall], IN_HALL)
  const ns = slider(gm, 'nameSize')
  const nsIs = await ns.count() ? { min: await ns.getAttribute('min'), max: await ns.getAttribute('max'), value: await ns.inputValue() } : null
  await p.shot(gm, 'menu-zone')
  // Slid through 2 and let go at 3: one edit.
  if (nsIs) {
    await ns.evaluate(el => { el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })) })
    await ns.fill('3')
  }
  await closeMenu(gm)
  await savedIs(gm, ids.hall, 'nameSize', 3)
  const h3 = await drawn(gm, ids.hall), z3 = await savedObj(gm, ids.hall), e5 = await edits(gm)
  p.check(nsIs && Number(nsIs.min) === 0.5 && Number(nsIs.max) === 12 && Number(nsIs.value) === 1 && z3?.nameSize === 3 && times(h3?.name?.px, h2?.name?.px, 3) && times(h3?.tags?.px, h2?.tags?.px, 3) &&
    times(h3?.name?.height, h2?.name?.height, 3, 0.1) && JSON.stringify(z3.points) === JSON.stringify(z0.points) && e5 === e4 + 1,
  "a zone's menu has a slider for its name's size, 0.5 to 12: at 3 the name and tags are three times as big, the zone the same, as one edit",
  { slider: nsIs, saved: z3?.nameSize, before: h2, after: h3, edits: e5 - e4 })
  await select(gm, ids.hall)
  await gm.keyboard.press('BracketRight')
  await gm.waitForTimeout(scaled(600))
  const z4 = await savedObj(gm, ids.hall)
  p.check(z4?.nameSize === 3 && JSON.stringify(z4.points) !== JSON.stringify(z3?.points), "] grows the zone's shape and leaves its name's size", { nameSize: z4?.nameSize })
  await undo(gm)
  await menuOn(gm, [ids.hall], IN_HALL)
  // An event, not a real double-click: a click in the middle of the slider would set a size by itself.
  if (await slider(gm, 'nameSize').count()) await slider(gm, 'nameSize').dispatchEvent('dblclick')
  await closeMenu(gm)
  await gm.waitForTimeout(scaled(400))
  const z5 = await savedObj(gm, ids.hall), h5 = await drawn(gm, ids.hall)
  p.check(!!nsIs && z5?.nameSize === null && h5?.name?.px === h2?.name?.px, "a double-click on the slider puts the name back to its usual size, saved as null", { nameSize: z5?.nameSize, px: h5?.name?.px })

  // The zone's menu opened near the bottom of the screen.
  await select(gm, ids.hall)
  await gm.evaluate((pt) => canvas.pan({ x: pt.x, y: pt.y - 400, scale: 1 }), IN_HALL)
  await gm.waitForTimeout(scaled(300))
  const low = await gm.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), IN_HALL)
  await gm.mouse.move(low.x, low.y, { steps: 3 })
  await gm.mouse.click(low.x, low.y, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const rows = () => gm.evaluate(() => {
    const box = (s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && [Math.round(r.x + r.width / 2), Math.round(r.top), Math.round(r.bottom)] }
    return { colors: box('.pczm-menu .pczm-menu-colors'), extra: box('.pczm-menu .pczm-menu-extra'), height: innerHeight }
  })
  const lowMenu = await rows()
  await p.shot(gm, 'menu-low')
  if (lowMenu.extra) await gm.mouse.move(lowMenu.extra[0], (lowMenu.extra[1] + lowMenu.extra[2]) / 2, { steps: 25 })
  await gm.waitForTimeout(scaled(300))
  const reached = await rows()
  await closeMenu(gm)
  p.check(low.y > 850 && lowMenu.colors?.[2] <= lowMenu.height && !!reached.extra, "a zone's menu opened low on the screen has its last row on it, and stays open on the way up to its buttons", { clickedAt: low.y, lowMenu, reached })

  // F8: a label up to 12.
  const small = await drawn(gm, ids.plain)
  await menuOn(gm, [ids.plain], { x: FREE.x, y: FREE.y + 120 })
  const max = await slider(gm, 'size').getAttribute('max').catch(() => null)
  await slider(gm, 'size').fill(String(Math.min(12, Number(max) || 4)))
  await closeMenu(gm)
  await savedIs(gm, ids.plain, 'size', 12)
  const big = await drawn(gm, ids.plain), bigSaved = (await savedObj(gm, ids.plain))?.size
  p.check(Number(max) === 12 && bigSaved === 12 && times(big?.text?.width, small?.text?.width, 12), "a label's size slider goes to 12, where it is twelve times as wide", { max, saved: bigSaved, small: small?.text, big: big?.text })
  await p.shot(gm, 'label-12')
  await undo(gm)

  // F9: a long label at 12 is within the texture limit, and drawn to its end.
  const long = await gm.evaluate(async ({ api, LONG }) => {
    const a = eval(api)
    const [one] = await a.add(a.label({ text: LONG, x: 1500, y: 1000, size: 1 }))
    await new Promise(r => setTimeout(r, 500))
    const width1 = canvas.pczm.objects.find(o => o.id === one).sprite.width
    await a.update({ id: one, size: 12 })
    await new Promise(r => setTimeout(r, 900))
    const s = canvas.pczm.objects.find(o => o.id === one).sprite
    const gl = canvas.app.renderer.gl
    const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192)
    const w = s.canvas.width, h = s.canvas.height
    // The picture's last twentieth: the final letters are in it.
    const px = s.canvas.getContext('2d').getImageData(Math.floor(w * 0.95), 0, Math.floor(w * 0.05), h).data
    let inked = 0
    for (let i = 3; i < px.length; i += 4) if (px[i] > 128) inked++
    return { id: one, size: canvas.pczm.objects.find(o => o.id === one).size, ratio: s.width / width1, texture: [w, h], limit, inked }
  }, { api: API, LONG })
  p.check(long.size === 12 && Math.abs(long.ratio / 12 - 1) < 0.06 && Math.max(...long.texture) <= long.limit && long.inked > 100,
    'a long label at 12 is twelve times as wide, its picture no larger than the limit, and drawn to its last letters', long)

  // F10: an export at 4 times keeps within the limit too, and puts the resolution back.
  const exported = await gm.evaluate(async ({ api, id, limit }) => {
    const before = canvas.pczm.objects.find(o => o.id === id).sprite.resolution
    const proto = PIXI.Text.prototype, was = proto.updateText
    let widest = 0, error = null, size = 0
    proto.updateText = function (...args) { const r = was.apply(this, args); widest = Math.max(widest, this.canvas.width, this.canvas.height); return r }
    try {
      const blob = await eval(api).exportImage({ rect: { x: 1300, y: 800, width: 400, height: 400 }, scale: 4 })
      size = blob.size
    } catch (err) { error = String(err) } finally { proto.updateText = was }
    await new Promise(r => setTimeout(r, 500))
    return { before, after: canvas.pczm.objects.find(o => o.id === id).sprite.resolution, widest, limit, size, error }
  }, { api: API, id: long.id, limit: long.limit })
  p.check(!exported.error && exported.size > 0 && exported.widest > 0 && exported.widest <= exported.limit && exported.after === exported.before,
    'an export at 4 times draws it within the limit, and the map has it back as it was', exported)
  await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id: long.id })

  // F11: a label in a font of its own put on a symbol sits its own font's height clear of it.
  await gm.evaluate(async ({ api, id }) => { await eval(api).update({ id, font: 'VT323', size: 2 }) }, { api: API, id: ids.free })
  await tool(gm, 'adjustObject')
  await select(gm, ids.free)
  await dragThrough(gm, [FREE, { x: 1000, y: 300 }, TOWN])
  await gm.waitForTimeout(scaled(600))
  const gap = await gm.evaluate(({ free, town }) => {
    const o = canvas.pczm.objects.find(o => o.id === free), t = canvas.pczm.objects.find(o => o.id === town)
    const height = (font) => {
      const s = new foundry.canvas.containers.PreciseText(o.text, { fontFamily: [font, 'serif'], fontSize: 36, align: 'center' })
      const h = s.getLocalBounds().height
      s.destroy(true)
      return h
    }
    return { on: o.point.sourceObject === t, offset: [...o.offset], own: -(t.textAscent + height('VT323')), map: -(t.textAscent + height(canvas.pczm.labelFont)) }
  }, { free: ids.free, town: ids.town })
  p.check(gap.on && gap.offset[0] === 0 && Math.abs(gap.offset[1] - gap.own) < 0.6 && Math.abs(gap.own - gap.map) > 2,
    "a label dragged onto a symbol sits clear of it by its own font's height, not the map's", gap)

  // F12: a font this build does not know: drawn in the map's, and kept.
  const unknown = await gm.evaluate(async ({ api, id }) => {
    const a = eval(api)
    await a.update({ id, font: 'Papyrus of Elsewhere' })
    await new Promise(r => setTimeout(r, 500))
    const o = canvas.pczm.objects.find(o => o.id === id)
    const font = [].concat(o.sprite.style.fontFamily)[0].replaceAll('"', '')
    await a.update({ id, text: 'Greyhaven II' })
    await new Promise(r => setTimeout(r, 500))
    return { font, map: canvas.pczm.labelFont, saved: canvas.pczm.constructor.readFlag(canvas.scene).objects.find(o => o.id === id).font }
  }, { api: API, id: ids.plain })
  await tool(gm, 'selectObject')
  await menuOn(gm, [ids.plain], { x: FREE.x, y: FREE.y + 120 })
  unknown.list = await fontList(gm)
  await closeMenu(gm)
  p.check(unknown.font === unknown.map && unknown.saved === 'Papyrus of Elsewhere' && unknown.list?.value === 'Papyrus of Elsewhere',
    "a font this build does not know is drawn in the map's font, kept when the label is edited, and shown by its name in the dropdown", unknown)

  // F13: the API.
  const api = await gm.evaluate(async ({ api, free, hall }) => {
    const a = eval(api)
    const tried = async (patch) => { try { await a.update(patch); return 'taken' } catch { return 'refused' } }
    const points = [[0, 0], [100, 0], [100, 100]]
    const label = a.label({ text: 'x', x: 0, y: 0, font: 'Orbitron', size: 12 })
    const zone = a.zone({ points, name: 'x', font: 'Orbitron', nameSize: 2.5 })
    const plain = [a.label({ text: 'x', x: 0, y: 0 }).font, a.zone({ points }).font, a.zone({ points }).nameSize]
    return { label: [label.font, label.size], zone: [zone.font, zone.nameSize], plain, badFont: await tried({ id: free, font: 7 }), badZoneFont: await tried({ id: hall, font: {} }), badSize: await tried({ id: hall, nameSize: 'big' }) }
  }, { api: API, free: ids.free, hall: ids.hall })
  p.check(api.label[0] === 'Orbitron' && api.label[1] === 12 && api.zone[0] === 'Orbitron' && api.zone[1] === 2.5 && api.plain.every(v => v === null) && api.badFont === 'refused' && api.badZoneFont === 'refused' && api.badSize === 'refused',
    "the API's label and zone take a font and a size, null when left out, and refuse a font that is not a name and a size that is not a number", api)

  // F14: a copy, a reload and a player's view.
  await gm.evaluate(async ({ api, free, hall }) => { await eval(api).update([{ id: free, font: 'VT323', size: 6 }, { id: hall, font: 'Orbitron', nameSize: 1.5 }]) }, { api: API, free: ids.free, hall: ids.hall })
  await gm.waitForTimeout(scaled(500))
  await tool(gm, 'selectObject')
  const known = await gm.evaluate(() => canvas.pczm.objects.map(o => o.id))
  await select(gm, ids.free, ids.hall)
  await gm.evaluate(async () => { await canvas.pczm.duplicateSelection() })
  await gm.waitForTimeout(scaled(800))
  const copies = await gm.evaluate((known) => canvas.pczm.constructor.readFlag(canvas.scene).objects.filter(o => !known.includes(o.id)).map(o => [o.type, o.font, o.size ?? o.nameSize]), known)
  const has = (type, font, size) => copies.some(c => c[0] === type && c[1] === font && c[2] === size)
  p.check(copies.length === 2 && has('text', 'VT323', 6) && has('zone', 'Orbitron', 1.5), "a duplicate keeps the font and the size", copies)
  await reload(gm)
  await viewScene(gm, sceneId)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.nameSprite, ids.hall)
  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, sceneId)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id)?.nameSprite, ids.hall, { timeout: 20000 })
  const seen = {}
  for (const [who, page] of [['gm', gm], ['player', pl]]) {
    const t = (await drawn(page, ids.free))?.text, z = await drawn(page, ids.hall)
    seen[who] = [t?.font, t?.px, z?.name?.font, z?.name?.px, z?.tags?.font]
  }
  const want = JSON.stringify(['VT323', 216, 'Orbitron', 54, 'Orbitron'])
  p.check(JSON.stringify(seen.gm) === want && JSON.stringify(seen.player) === want, 'after a reload the fonts and sizes are the same, and a player sees them', seen)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
