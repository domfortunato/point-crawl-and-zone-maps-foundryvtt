#!/usr/bin/env node
// dev:review2: what the second Foundry review of the package found before 1.1.0, each check failing on
// the code it reviewed for the reason given, and passing once fixed.
// - Scripting: an edit of a Scene not viewed, holding a map saved before 1.1.0, sends only the
//   objects it changes; a link that leads back to its own object, a label offset that is not two
//   numbers and a link position that is not a number are refused before anything is saved; a save
//   another package refuses (its preUpdateScene hook) is reported, not taken as saved.
// - A Gamemaster's hidden groups (Layers) stay theirs: a player in the same browser sees the whole map.
// - A 2x export draws symbols at 2x: their edges are no wider than at 1x.
// - Art that failed to load before the map waits for it never holds the canvas up.
// - A drag that passes over the interface, its button held, is still a drag, dropped where it is let go.
// - The middle button does nothing on the map.
// - A link that would loop warns once, when the end is let go, not on every move.
// - The arrow keys move a zone's corner handles with it.
// - The right-click menu acts on the map as it is now, after an undo with the menu open; its sliders
//   keep their places when it shows a change; it is drawn above windows; one closed while it was
//   still being made never appears.
// - A tag typed with markup is shown as typed in the warning.
// - Picking no theme changes the symbols the open symbol tool offers.
// - The floating palette does not jump in front of a window whenever the controls are drawn again.
// - Delete all objects, confirmed after the canvas moved to another Scene, empties neither map.
// - The module's Readme link in Manage Modules is a web address.
import { MODULE_ID, PROBE_TAG, clickAt, moduleWarnings, probe, probeScene, scaled, screenAt, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:review2', { watchdogMs: 600000 })
const PLAYER = `${PROBE_TAG} Review2 Player`

const api = (page, fn, arg) => page.evaluate(fn, arg)
const savedObjects = (page, sceneId) => page.evaluate(({ id, MODULE_ID }) => Object.keys(game.scenes.get(id)?.flags?.[MODULE_ID]?.objects ?? {}), { id: sceneId, MODULE_ID })
const live = (page, id) => page.evaluate((id) => {
  const o = canvas.pczm.objects.find(x => x.id === id)
  return o ? { point: o.point?.point ?? null, size: o.size ?? null, points: o.points ?? null } : null
}, id)
const savedOf = (page, id) => page.evaluate(({ id, MODULE_ID }) => canvas.scene.flags?.[MODULE_ID]?.objects?.[id] ?? null, { id, MODULE_ID })
const inked = (page, box) => page.evaluate((box) => {
  const px = canvas.app.renderer.extract.pixels(canvas.pczm.renderTexture, new PIXI.Rectangle(Math.round(box.x), Math.round(box.y), box.w, box.h))
  let n = 0
  for (let i = 3; i < px.length; i += 4) if (px[i] > 64) n++
  return n
}, box)
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const closeMenu = async (page) => {
  await page.mouse.move(10, 10)
  await page.waitForTimeout(scaled(500))
  await page.evaluate(() => canvas.pczm.tools?.selectObject?.closeMenu?.())
  await page.waitForTimeout(scaled(200))
}
const slide = async (page, name, value) => {
  const s = page.locator(`.pczm-menu input[type="range"][name="${name}"]`)
  if (!(await s.count())) return false
  await s.first().fill(String(value))
  await page.waitForTimeout(scaled(300))
  return true
}
const sliderValue = (page, name) => page.evaluate((name) => document.querySelector(`.pczm-menu input[type="range"][name="${name}"]`)?.value ?? null, name)
/** Finishing a zone asks for its name: type it (empty leaves the zone unnamed), then Enter. */
const nameBox = async (page, name = '') => {
  await page.waitForSelector('textarea.pczm-text-content', { timeout: scaled(10000) })
  await page.fill('textarea.pczm-text-content', name)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(scaled(800))
}

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const A = await probeScene(p, gm, 'review2')
  const B = await gm.evaluate(async (name) => (await foundry.documents.Scene.create({ name, width: 3000, height: 2000, padding: 0, grid: { type: 0 }, navigation: false })).id, `${PROBE_TAG} review2 other`)
  p.cleanup(() => gm.evaluate(async (id) => { await game.scenes.get(id)?.delete() }, B))
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await tool(gm, 'selectObject')

  // The menu closed while it was still being made (the first of the session: its template loads first).
  const s0 = await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    return (await a.add(a.symbol({ x: 400, y: 400, symbol: 'major-settlement' })))[0]
  })
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), s0)
  const orphan = await gm.evaluate(async (id) => {
    const L = canvas.pczm
    L.setSelection(L.objects.find(o => o.id === id))
    const t = L.tools.selectObject
    t.onClickRight({ interactionData: { origin: { x: 400, y: 400 } } })
    t.closeMenu()
    await new Promise(r => setTimeout(r, 1500))
    const shown = !!document.querySelector('#pczm-context-menu')
    await foundry.applications.instances.get('pczm-context-menu')?.close({ animate: false })
    L.setSelection()
    return shown
  }, s0)
  p.check(!orphan, 'a menu closed while it is still being made never appears')

  // The Readme link.
  const readme = await gm.evaluate((id) => game.modules.get(id)?.readme ?? null, MODULE_ID)
  p.check(/^https:\/\//.test(readme ?? ''), "the module's Readme (Manage Modules) is a web address, not a file name the game page cannot serve", readme)

  // An edit of a Scene not viewed, whose map was saved before 1.1.0 (no opacity key).
  const sent = await gm.evaluate(async ({ B, MODULE_ID }) => {
    const scene = game.scenes.get(B)
    const old = (id, x) => ({ id, type: 'symbol', isRevealed: true, sort: 1, color: null, point: { point: [x, 300], sourceId: null, sourceT: null }, symbol: 'minor-site', size: null, link: null })
    await scene.update({ [`flags.${MODULE_ID}.objects`]: { oldSymOne1: old('oldSymOne1', 300), oldSymTwo2: old('oldSymTwo2', 600) } })
    let keys = null
    const prefix = `flags.${MODULE_ID}.objects.`
    const spy = (doc, changes) => { if (doc.id === B) keys = Object.keys(foundry.utils.flattenObject(changes)).filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length).split('.')[0]) }
    Hooks.on('preUpdateScene', spy)
    try { await game.modules.get(MODULE_ID).api.update({ id: 'oldSymOne1', size: 2 }, { scene: B }) } finally { Hooks.off('preUpdateScene', spy) }
    return [...new Set(keys ?? [])]
  }, { B, MODULE_ID })
  p.check(JSON.stringify(sent) === '["oldSymOne1"]', 'an API edit of one object on a Scene not viewed, saved before 1.1.0, sends that object only', sent)

  // Links that lead back to their own object, refused before anything is saved.
  const cycles = await gm.evaluate(async ({ B, MODULE_ID }) => {
    const a = game.modules.get(MODULE_ID).api
    const tryAdd = async (data) => { try { await a.add(data, { scene: B }); return 'saved' } catch (err) { return String(err?.message ?? err) } }
    const self = tryAdd({ ...a.symbol({ x: 100, y: 100, id: 'selfLinkSym1' }), point: { point: [100, 100], sourceId: 'selfLinkSym1', sourceT: 0 } })
    const r1 = await self
    const r2 = await tryAdd([
      { ...a.symbol({ x: 200, y: 200, id: 'loopSymOne1' }), point: { point: [200, 200], sourceId: 'loopSymTwo2', sourceT: 0 } },
      { ...a.symbol({ x: 250, y: 250, id: 'loopSymTwo2' }), point: { point: [250, 250], sourceId: 'loopSymOne1', sourceT: 0 } }
    ])
    return { self: r1, pair: r2, saved: Object.keys(game.scenes.get(B).flags?.[MODULE_ID]?.objects ?? {}) }
  }, { B, MODULE_ID })
  p.check(cycles.self !== 'saved' && cycles.pair !== 'saved' && !cycles.saved.some(id => /selfLink|loopSym/.test(id)),
    'a symbol linked to itself, and two symbols linked to each other, are refused and not saved', cycles)

  // A label offset that is not two numbers, and a link position that is not a number.
  const shapes = await gm.evaluate(async ({ B, MODULE_ID }) => {
    const a = game.modules.get(MODULE_ID).api
    const tryAdd = async (data) => { try { await a.add(data, { scene: B }); return 'saved' } catch (err) { return String(err?.message ?? err) } }
    const [line] = await a.add(a.line({ from: [100, 900], to: [900, 900], id: 'shapeLine1' }), { scene: B })
    return {
      offset: await tryAdd(a.label({ text: 'x', x: 50, y: 50, offset: { x: 0, y: -40 }, id: 'badOffsetLbl1' })),
      t: await tryAdd({ ...a.symbol({ x: 500, y: 900, id: 'badTSym1' }), point: { point: [500, 900], sourceId: line, sourceT: 'half' } }),
      saved: Object.keys(game.scenes.get(B).flags?.[MODULE_ID]?.objects ?? {})
    }
  }, { B, MODULE_ID })
  p.check(shapes.offset !== 'saved' && shapes.t !== 'saved' && !shapes.saved.some(id => /badOffset|badT/.test(id)),
    "a label offset given as {x, y}, and a link's position given as a word, are refused and not saved", shapes)

  // A save another package refuses.
  const veto = await gm.evaluate(async ({ A, B, MODULE_ID }) => {
    const a = game.modules.get(MODULE_ID).api
    const hook = (doc, changes) => (changes.flags?.[MODULE_ID] ? false : undefined)
    const id = Hooks.on('preUpdateScene', hook)
    const errors = []
    const notify = ui.notifications.error.bind(ui.notifications)
    ui.notifications.error = (...args) => { errors.push(String(args[0])); return notify(...args) }
    let other
    try {
      await a.add(a.symbol({ x: 700, y: 700, id: 'vetoSymA1' }))
      await new Promise(r => setTimeout(r, 1500))
      try { await a.add(a.symbol({ x: 700, y: 700, id: 'vetoSymB1' }), { scene: B }); other = 'resolved' } catch (err) { other = String(err?.message ?? err) }
    } finally {
      Hooks.off('preUpdateScene', id)
      ui.notifications.error = notify
    }
    return {
      canvas: !!canvas.pczm.objects.find(o => o.id === 'vetoSymA1'),
      saved: !!game.scenes.get(A).flags?.[MODULE_ID]?.objects?.vetoSymA1,
      errors: errors.length,
      other
    }
  }, { A, B, MODULE_ID })
  p.check(!veto.canvas && !veto.saved && veto.errors > 0, 'a save refused by another package is reported, and the map shows what the Scene holds', veto)
  p.check(veto.other !== 'resolved', 'an API edit of another Scene that a package refuses is an error, not a success', veto.other)

  // A Gamemaster's hidden groups, and a player in the same browser.
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  const area = await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    return (await a.add(a.area({ points: [[1900, 1400], [2300, 1400], [2300, 1800], [1900, 1800]], pattern: 'solid', opacity: 1, color: '#c03030' })))[0]
  })
  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, A)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id), area, { timeout: 20000 })
  await pl.evaluate(async (id) => { await game.settings.set(id, 'groups', { hidden: ['areas', 'labels'], locked: [] }) }, MODULE_ID)
  await pl.waitForTimeout(scaled(800))
  const seen = await inked(pl, { x: 2050, y: 1550, w: 100, h: 100 })
  p.check(seen > 9000, "a player whose browser holds a Gamemaster's hidden groups still sees the whole map", seen)
  await pl.context().close()

  // A 2x export draws symbols at 2x.
  const big = await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    return (await a.add(a.symbol({ x: 2600, y: 400, symbol: 'major-settlement', size: 2 })))[0]
  })
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, big)
  const edge = await gm.evaluate(async () => {
    const rect = { x: 2450, y: 250, width: 300, height: 300 }
    const measure = async (scale) => {
      const blob = await game.modules.get('point-crawl-and-zone-maps').api.exportImage({ rect, scale })
      const bmp = await createImageBitmap(blob)
      const c = new OffscreenCanvas(bmp.width, bmp.height)
      const ctx = c.getContext('2d')
      ctx.drawImage(bmp, 0, 0)
      const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data
      let partial = 0
      let solid = 0
      for (let i = 3; i < d.length; i += 4) {
        if (d[i] >= 230) solid++
        else if (d[i] > 25) partial++
      }
      return { partial, solid, ratio: solid ? partial / solid : null }
    }
    return { x1: await measure(1), x2: await measure(2) }
  })
  p.check(edge.x1.ratio && edge.x2.ratio && edge.x2.ratio <= edge.x1.ratio * 0.75,
    "in a 2x export a symbol's edges are as sharp as at 1x: half as many soft pixels for each solid one, not stretched", edge)

  // Art that failed before the map waited for it.
  const art = await gm.evaluate(async () => {
    const L = canvas.pczm
    CONFIG.pczm.symbols.pczmProbeBroken = { icon: 'data:image/svg+xml;base64,PHN2Zz48' }
    try {
      L.renderer.makeTextures()
      await new Promise(r => setTimeout(r, 1500))
      return await Promise.race([L._texturesLoaded().then(() => true), new Promise(r => setTimeout(() => r(false), 4000))])
    } finally {
      delete CONFIG.pczm.symbols.pczmProbeBroken
      L.renderer.makeTextures()
    }
  })
  p.check(art === true, 'a symbol whose art failed to load before the map waited for it does not hold the map up')

  // A drag that crosses the interface and comes back.
  const mover = await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    return (await a.add(a.symbol({ x: 1500, y: 1000, symbol: 'minor-site' })))[0]
  })
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, mover)
  await tool(gm, 'selectObject')
  await select(gm, mover)
  const c0 = await screenAt(gm, { x: 1500, y: 1000 })
  const side = await gm.evaluate(() => { const r = document.querySelector('#sidebar')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null })
  await gm.mouse.move(c0.x, c0.y, { steps: 3 })
  await gm.mouse.down()
  await gm.mouse.move(c0.x + 40, c0.y, { steps: 6 })
  await gm.mouse.move(side?.x ?? 1580, side?.y ?? 500, { steps: 12 })
  await gm.waitForTimeout(150)
  await gm.mouse.move(c0.x + 200, c0.y, { steps: 12 })
  await gm.waitForTimeout(150)
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(1000))
  const moved = { canvas: (await live(gm, mover))?.point, saved: (await savedOf(gm, mover))?.point?.point }
  p.check(moved.canvas && Math.abs(moved.canvas[0] - 1700) <= 6 && Math.abs(moved.canvas[1] - 1000) <= 6 && JSON.stringify(moved.saved) === JSON.stringify(moved.canvas),
    'a symbol dragged over the sidebar and back onto the map, the button held, is dropped where it is let go, and saved', moved)

  // The middle button.
  await tool(gm, 'drawSymbol')
  const before = await gm.evaluate(() => canvas.pczm.objects.length)
  await clickAt(gm, { x: 600, y: 1500 }, { button: 'middle' })
  await gm.waitForTimeout(scaled(500))
  const after = await gm.evaluate(() => canvas.pczm.objects.length)
  p.check(after === before, 'a middle click with the symbol tool places nothing', { before, after })

  // A loop warned once.
  await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    const [lineA] = await a.add(a.line({ from: [900, 300], to: [1300, 300], id: 'teeLineA1' }))
    const lineB = { ...a.line({ from: [1100, 600], to: [1100, 300], id: 'teeLineB1' }), points: [{ point: [1100, 600], sourceId: null, sourceT: null }, { point: [1100, 300], sourceId: lineA, sourceT: 0.5 }] }
    await a.add(lineB)
    return lineA
  })
  await until(gm, () => canvas.pczm.objects.filter(o => /^tee/.test(o.id)).length === 2)
  await tool(gm, 'adjustObject')
  await gm.evaluate(() => {
    window.__pczmWarns = 0
    const warn = ui.notifications.warn.bind(ui.notifications)
    window.__pczmWarn = warn
    ui.notifications.warn = (msg, ...rest) => { if (String(msg) === game.i18n.localize('pczm.error.cyclicConstraint') || String(msg) === 'pczm.error.cyclicConstraint') window.__pczmWarns++; return warn(msg, ...rest) }
  })
  await screenAt(gm, { x: 1200, y: 450 })
  const scr = await gm.evaluate((pts) => pts.map(pt => canvas.clientCoordinatesFromCanvas(pt)), [{ x: 1300, y: 300 }, { x: 1150, y: 560 }, { x: 1100, y: 600 }, { x: 1102, y: 600 }, { x: 1100, y: 602 }, { x: 1101, y: 601 }, { x: 1100, y: 600 }])
  await gm.mouse.move(scr[0].x, scr[0].y, { steps: 3 })
  await gm.mouse.down()
  for (const pt of scr.slice(1)) {
    await gm.mouse.move(pt.x, pt.y, { steps: 4 })
    await gm.waitForTimeout(120)
  }
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(600))
  const warns = await gm.evaluate(() => { ui.notifications.warn = window.__pczmWarn; return window.__pczmWarns })
  p.check(warns === 1, 'a line end dragged onto a line linked to it warns once, when it is let go, not on every move', warns)

  // The arrow keys and a zone's corner handles.
  await tool(gm, 'drawZone')
  const box = await screenAt(gm, { x: 600, y: 1000 })
  const far = await gm.evaluate(() => canvas.clientCoordinatesFromCanvas({ x: 800, y: 1150 }))
  await gm.mouse.move(box.x, box.y, { steps: 3 })
  await gm.mouse.down()
  await gm.mouse.move(far.x, far.y, { steps: 12 })
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(800))
  await nameBox(gm).catch(() => {})
  const handles = async () => gm.evaluate(() => {
    const L = canvas.pczm
    const sel = L.selection[0]
    const b = L.preview.getLocalBounds()
    return sel?.points ? { minX: Math.min(...sel.points.map(pt => pt[0])), previewX: b.x + 10, children: L.preview.children.length } : null
  })
  const h0 = await handles()
  await gm.mouse.move(far.x + 30, far.y + 30)
  for (let i = 0; i < 3; i++) await gm.keyboard.press('Shift+ArrowRight')
  await gm.waitForTimeout(scaled(800))
  const h1 = await handles()
  p.check(h0 && h1 && Math.abs(h1.minX - h0.minX - 30) <= 1 && Math.abs(h1.previewX - h1.minX) <= 3,
    "the arrow keys move a just-drawn zone, and its corner handles go with it", { h0, h1 })
  // Not Escape: with nothing for the layer to drop, core opens its main menu over the map.
  await gm.evaluate(() => canvas.pczm.setSelection())
  await tool(gm, 'selectObject')

  // The menu after an undo made with it open.
  const sym = await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    return (await a.add(a.symbol({ x: 1500, y: 600, symbol: 'minor-site', id: 'menuSym1' })))[0]
  })
  await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    await a.add(a.symbol({ x: 1700, y: 600, symbol: 'minor-site', id: 'undoneSym1' }))
  })
  await until(gm, () => !!canvas.pczm.objects.find(o => o.id === 'undoneSym1'))
  await select(gm, sym)
  await clickAt(gm, { x: 1500, y: 600 }, { button: 'right' })
  await until(gm, () => !!document.querySelector('.pczm-menu input[name="size"]'), null, { timeout: 5000 })
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(600))
  const undone = await gm.evaluate(() => !canvas.pczm.objects.find(o => o.id === 'undoneSym1'))
  const slid = await slide(gm, 'size', 2)
  await until(gm, (id) => canvas.scene.flags?.['point-crawl-and-zone-maps']?.objects?.[id]?.size === 2, sym, { timeout: 4000 })
  await closeMenu(gm)
  const sized = { live: (await live(gm, sym))?.size, saved: (await savedOf(gm, sym))?.size }
  p.check(undone && slid && sized.live === 2 && sized.saved === 2, 'after an undo with the menu open, its size slider still sizes the symbol, and it is saved', { undone, slid, sized })

  // A zone's menu showing a change keeps its sliders where they were; a tag with markup in a warning.
  const zone = await api(gm, async () => {
    const a = game.modules.get('point-crawl-and-zone-maps').api
    return (await a.add(a.zone({ points: [[2200, 900], [2700, 900], [2700, 1200], [2200, 1200]], name: 'Hall', tags: ['<i>q</i>'] })))[0]
  })
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), zone)
  await select(gm, zone)
  await clickAt(gm, { x: 2450, y: 1050 }, { button: 'right' })
  await until(gm, () => !!document.querySelector('.pczm-menu input[name="zoneTag"]'), null, { timeout: 5000 })
  await slide(gm, 'opacity', 0.2)
  await slide(gm, 'scale', 1.5)
  const tagField = gm.locator('.pczm-menu input[name="zoneTag"]')
  await tagField.fill('dark')
  await tagField.press('Enter')
  await gm.waitForTimeout(scaled(600))
  const thumbs = { opacity: await sliderValue(gm, 'opacity'), scale: await sliderValue(gm, 'scale') }
  p.check(Number(thumbs.opacity) === 0.2 && Number(thumbs.scale) === 1.5, "after a tag is added, the zone menu's Fill and Area size sliders stay where they were slid", thumbs)
  await gm.evaluate(() => { ui.notifications.clear?.(); document.querySelectorAll('#notifications > li').forEach(e => e.remove()) })
  const tagAgain = gm.locator('.pczm-menu input[name="zoneTag"]')
  await tagAgain.fill('<i>q</i>')
  await tagAgain.press('Enter')
  const told = await until(gm, () => [...document.querySelectorAll('#notifications .notification')].map(n => n.textContent).find(t => t.includes('q')) ?? null, null, { timeout: 4000 })
  p.check(typeof told === 'string' && told.includes('<i>q</i>'), 'the warning for a tag the zone has shows the tag as typed, markup and all', told)
  await closeMenu(gm)

  // The menu above windows.
  await gm.locator('#scene-controls [data-tool="pczmLayers"]').first().click()
  await until(gm, () => !!document.querySelector('#pczm-layers'), null, { timeout: 5000 })
  // Out of the middle of the screen, where the probe clicks the map.
  await gm.evaluate(() => foundry.applications.instances.get('pczm-layers')?.setPosition({ left: 1150, top: 80 }))
  await select(gm, sym)
  await clickAt(gm, { x: 1500, y: 600 }, { button: 'right' })
  await until(gm, () => !!document.querySelector('#pczm-context-menu'), null, { timeout: 5000 })
  const z = await gm.evaluate(() => ({
    menu: Number(getComputedStyle(document.querySelector('#pczm-context-menu')).zIndex) || 0,
    layers: Number(getComputedStyle(document.querySelector('#pczm-layers')).zIndex) || 0
  }))
  p.check(z.menu > z.layers, 'the right-click menu is drawn above an open window', z)
  await closeMenu(gm)

  // The floating palette and a window in front of it.
  await gm.evaluate(async (id) => { await game.settings.set(id, 'floatingPalette', true) }, MODULE_ID)
  p.cleanup(() => gm.evaluate(async (id) => { await game.settings.set(id, 'floatingPalette', false) }, MODULE_ID).catch(() => {}))
  await until(gm, () => !!document.querySelector('#pczm-palette'), null, { timeout: 5000 })
  await gm.evaluate(() => foundry.applications.instances.get('pczm-layers')?.bringToFront())
  await gm.waitForTimeout(scaled(300))
  await gm.evaluate(() => ui.controls.render())
  await gm.waitForTimeout(scaled(800))
  const front = await gm.evaluate(() => ({
    palette: Number(getComputedStyle(document.querySelector('#pczm-palette')).zIndex) || 0,
    layers: Number(getComputedStyle(document.querySelector('#pczm-layers')).zIndex) || 0
  }))
  p.check(front.layers > front.palette, 'the controls drawn again leave the Layers window in front of the palette', front)
  await gm.evaluate(async (id) => {
    await foundry.applications.instances.get('pczm-layers')?.close({ animate: false })
    await game.settings.set(id, 'floatingPalette', false)
  }, MODULE_ID)
  await gm.waitForTimeout(scaled(400))

  // No theme, and the symbol tool's bar.
  await gm.evaluate(async () => { await canvas.pczm.applyTheme('scifi') })
  await tool(gm, 'drawSymbol')
  await until(gm, () => !!document.querySelector('#pczm-tool-options [data-action="set-symbol"]'), null, { timeout: 5000 })
  const offered = () => gm.evaluate(() => [...document.querySelectorAll('#pczm-tool-options [data-action="set-symbol"]')].map(a => a.dataset.lineStyle).sort().join(','))
  const scifi = await offered()
  await gm.locator('#scene-controls [data-tool="pczmSettings"]').first().click()
  await gm.waitForSelector('#pczm-scene-properties select[name="theme"]', { timeout: 10000 })
  await gm.locator('#pczm-scene-properties select[name="theme"]').first().selectOption('')
  await until(gm, () => !canvas.scene.flags?.['point-crawl-and-zone-maps']?.map?.theme, null, { timeout: 5000 })
  await gm.waitForTimeout(scaled(600))
  const none = await offered()
  const want = await gm.evaluate(() => Object.keys(canvas.pczm.themed(CONFIG.pczm.symbols, 'symbols')).sort().join(','))
  p.check(scifi !== want && none === want, "picking no theme in the scene settings changes the open symbol tool's symbols to the plain set", { scifi: scifi.slice(0, 60), none: none.slice(0, 60), want: want.slice(0, 60) })
  await gm.evaluate(async () => { for (const app of [...foundry.applications.instances.values()]) if (app.id === 'pczm-scene-properties') await app.close({ animate: false }) })
  await tool(gm, 'selectObject')

  // Delete all, confirmed after the canvas moved to another Scene.
  const C = await gm.evaluate(async (name) => (await foundry.documents.Scene.create({ name, width: 3000, height: 2000, padding: 0, grid: { type: 0 }, navigation: false })).id, `${PROBE_TAG} review2 third`)
  p.cleanup(() => gm.evaluate(async (id) => { await game.scenes.get(id)?.delete() }, C))
  await gm.evaluate(async ({ C, MODULE_ID }) => {
    const a = game.modules.get(MODULE_ID).api
    await a.add(a.symbol({ x: 500, y: 500, id: 'keepSymC1' }), { scene: C })
  }, { C, MODULE_ID })
  const countA = (await savedObjects(gm, A)).length
  await gm.locator('#scene-controls [data-tool="clearObjects"]').first().click()
  await until(gm, () => !!document.querySelector('.application.dialog button[data-action="yes"]'), null, { timeout: 5000 })
  await gm.evaluate(async (C) => { await game.scenes.get(C).view() }, C)
  await until(gm, (C) => canvas.ready && canvas.scene?.id === C && canvas.pczm?.loaded, C, { timeout: 30000 })
  await gm.waitForTimeout(scaled(600))
  await gm.locator('.application.dialog button[data-action="yes"]').first().click().catch(() => {})
  await gm.waitForTimeout(scaled(1200))
  const kept = { A: (await savedObjects(gm, A)).length, countA, C: await savedObjects(gm, C) }
  p.check(kept.C.includes('keepSymC1') && kept.A === countA, 'Delete all objects, confirmed once another Scene is on the canvas, empties neither map', kept)
  await viewScene(gm, A)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
