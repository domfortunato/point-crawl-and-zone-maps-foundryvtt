#!/usr/bin/env node
// dev:zones: zone maps, as in "Using Zones instead of Battlemaps": loosely drawn regions, each with a
// name and short tags the GM adds and removes during play.
// - The Zone tool (Z) draws as the area tool does, a dragged rectangle or corner by corner; a finished
//   shape goes on the map unnamed, and a right-click names it, with the Zone tool still picked. A zone is
//   saved as type "zone" with its points, name and tags. A drag only a few pixels high (a wobble) makes no zone.
// - The name is drawn inside the zone (inside an L-shaped one too), the tags under it.
// - The right-click menu renames a zone and adds and removes tags, each one undo step. A name typed
//   without Enter is kept when the pointer leaves the menu and it closes. A tag the zone has already
//   (in any case) is refused with a warning, the text left in the field. With what is inside a zone selected
//   along with it (a drag over the zone), the menu still names the zone; with two zones selected, it does not.
// - A player sees names and tags, and a tag added in play without reloading; a hidden zone is not drawn
//   for them and is dimmed for the GM.
// - A zone's name and tags fade with its fill, by the fill's share of the pattern's own (a solid zone at
//   15%: 15/35), and are dimmed on top of that when hidden; at the pattern's own fill they are opaque.
// - Hovering a zone from the token layer shows its name and tags; a linked document opens on a
//   double-click. The API builds zones and adds and removes tags. Export draws names and tags.
// - The select tool picks a label or line inside a zone before the zone, and the topmost of overlapping zones.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:zones', { watchdogMs: 480000 })
const PLAYER = `${PROBE_TAG} Zones Player`
const API = "game.modules.get('point-crawl-and-zone-maps').api"

const zones = (page) => page.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'zone'))
const saved = async (page, id) => (await zones(page)).find(z => z.id === id) ?? null
const round = (pts) => (pts ?? []).map(pt => pt.map(Math.round))
const newZone = (page, before) => until(page, (n) => {
  const z = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'zone')
  return z.length > n ? z[z.length - 1] : null
}, before, { timeout: 10000 }).catch(() => null)
/** What a zone draws, on this client: its name and tags text, whether they are inside it, their alpha. */
const drawn = (page, id) => page.evaluate((id) => {
  const z = canvas.pczm.objects.find(o => o.id === id)
  if (!z) return null
  const poly = z._polygon
  const centre = (s) => s && !s.destroyed ? { x: s.x, y: s.y } : null
  const n = centre(z.nameSprite), t = centre(z.tagsSprite)
  return {
    name: z.nameSprite && !z.nameSprite.destroyed ? z.nameSprite.text : null,
    tags: z.tagsSprite && !z.tagsSprite.destroyed ? z.tagsSprite.text : null,
    nameInside: !!n && poly.contains(n.x, n.y),
    tagsInside: !t || poly.contains(t.x, t.y),
    tagsBelow: !t || !n || t.y > n.y,
    alpha: z.nameSprite && !z.nameSprite.destroyed ? z.nameSprite.alpha : null,
    tagsAlpha: z.tagsSprite && !z.tagsSprite.destroyed ? z.tagsSprite.alpha : null
  }
}, id)
const outlines = (page) => page.evaluate(() => (canvas.pczm.drawn?.[0]?.children ?? []).filter(c => c instanceof PIXI.Graphics).length)
const menuInput = (page, name) => page.locator(`.pczm-menu input[name="${name}"]`).first()
/** Open the right-click menu on a zone with the select tool. */
const openMenu = async (page, pt) => {
  await tool(page, 'selectObject')
  await clickAt(page, pt)
  await clickAt(page, pt, { button: 'right' })
  await page.waitForTimeout(scaled(400))
}
/** Type into one of the menu's fields and press Enter. */
const menuEnter = async (page, name, text) => {
  const input = menuInput(page, name)
  await input.waitFor({ timeout: scaled(8000) })
  await input.fill(text)
  await input.press('Enter')
  await page.waitForTimeout(scaled(700))
}
/** Name the zone at a point from its right-click menu, with the tool in use, and leave the menu. */
const nameFromMenu = async (page, pt, name) => {
  await clickAt(page, pt, { button: 'right' })
  await menuEnter(page, 'zoneName', name)
  await page.mouse.move(5, 5, { steps: 4 })
  await page.waitForTimeout(scaled(300))
}
const screenOf = async (page, pt) => {
  await page.evaluate((pt) => canvas.pan({ x: pt.x, y: pt.y, scale: 1 }), pt)
  await page.waitForTimeout(scaled(300))
  return page.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), pt)
}
const hover = async (page, pt) => {
  const s = await screenOf(page, pt)
  await page.mouse.move(s.x - 40, s.y - 40)
  await page.mouse.move(s.x, s.y, { steps: 4 })
  await page.waitForTimeout(scaled(500))
  return page.evaluate(() => {
    const t = document.getElementById('tooltip')
    return { cursor: getComputedStyle(canvas.app.view).cursor, tooltip: t?.classList.contains('active') ? t.textContent.replace(/\s+/g, ' ').trim() : null }
  })
}
const openSheets = (page) => page.evaluate(() => [...foundry.applications.instances.values()]
  .filter(a => a.rendered && a.document?.documentName === 'JournalEntry').map(a => a.document.name))

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const docs = await gm.evaluate(async (tag) => {
    for (const j of game.journal.filter(j => j.name.startsWith(tag))) await j.delete()
    const entry = await foundry.documents.JournalEntry.create({ name: `${tag} Zone Notes`, ownership: { default: 2 } })
    const [page] = await entry.createEmbeddedDocuments('JournalEntryPage', [{ name: 'The Market', type: 'text', text: { content: '<p>Stalls and awnings.</p>' } }])
    return { page: page.uuid, entryId: entry.id }
  }, PROBE_TAG)
  p.cleanup(() => gm.evaluate(async (id) => { await game.journal.get(id)?.delete() }, docs.entryId))
  const sceneId = await probeScene(p, gm, 'zones')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))

  // 1. The tool, and its hotkey.
  const control = await gm.evaluate(() => !!ui.controls.controls?.pczm?.tools?.drawZone)
  p.check(control, 'the Point Crawl and Zone Maps control has a Zone tool')
  await tool(gm, 'selectObject')
  await gm.mouse.move(800, 500)
  await gm.keyboard.press('z')
  await gm.waitForTimeout(scaled(500))
  const active = await gm.evaluate(() => game.activeTool)
  p.check(active === 'drawZone', 'Z selects the Zone tool', active)
  if (!control) throw new Error('there is no Zone tool')
  await tool(gm, 'drawZone')

  // 2. A dragged zone and one drawn corner by corner, each named from its right-click menu, in the Zone tool.
  let n = (await zones(gm)).length
  await dragThrough(gm, [{ x: 300, y: 300 }, { x: 700, y: 550 }, { x: 1100, y: 800 }])
  const market = await newZone(gm, n)
  const isRect = !!market && market.points.length === 4 && new Set(market.points.map(pt => Math.round(pt[0]))).size === 2
  p.check(isRect && market.name === '' && market.pattern === 'solid',
    'a dragged zone is saved as a "zone" rectangle, unnamed, solid by default', market && { points: round(market.points), name: market.name, pattern: market.pattern })
  await nameFromMenu(gm, { x: 700, y: 650 }, 'Market Square')
  const marketName = (await saved(gm, market?.id))?.name

  n = (await zones(gm)).length
  const pentagon = [[1400, 300], [2300, 300], [2400, 600], [1900, 850], [1400, 700]]
  await gm.evaluate(() => canvas.pczm.setSelection())
  for (const [x, y] of pentagon.slice(0, 4)) await clickAt(gm, { x, y })
  await clickAt(gm, { x: pentagon[4][0], y: pentagon[4][1] }, { clicks: 2 })
  const alley = await newZone(gm, n)
  p.check(!!alley && JSON.stringify(round(alley.points)) === JSON.stringify(pentagon) && alley.name === '',
    'a zone drawn corner by corner is saved with exactly those corners, unnamed', alley && { points: round(alley.points), name: alley.name })
  await nameFromMenu(gm, { x: 1800, y: 650 }, 'The Alley')
  const alleyName = (await saved(gm, alley?.id))?.name
  const toolAfter = await gm.evaluate(() => game.activeTool)
  p.check(marketName === 'Market Square' && alleyName === 'The Alley' && toolAfter === 'drawZone',
    'a right-click on each, with the Zone tool still picked, names it', { marketName, alleyName, toolAfter })
  const undoSteps = await gm.evaluate(() => canvas.pczm.undoHistory?.length ?? null)

  // 3. The name is drawn inside the zone, an L-shaped one included.
  const bend = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [id] = await a.add(a.zone({ points: [[300, 1100], [1300, 1100], [1300, 1300], [600, 1300], [600, 1900], [300, 1900]], name: 'Bend', tags: ['narrow'] }))
    return id
  }, API)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.nameSprite, bend)
  const d1 = await drawn(gm, market?.id)
  const dBend = await drawn(gm, bend)
  p.check(d1?.name === 'Market Square' && d1.nameInside, "the zone's name is drawn inside it", d1)
  p.check(dBend?.name === 'Bend' && dBend.nameInside && dBend.tags?.includes('narrow') && dBend.tagsInside && dBend.tagsBelow,
    'in an L-shaped zone the name and the tags under it are drawn inside the shape', dBend)

  // 4. The menu: rename, add tags, remove one; each one undo step.
  const M = { x: 700, y: 650 }
  await openMenu(gm, M)
  const hasFields = (await menuInput(gm, 'zoneName').count()) > 0 && (await menuInput(gm, 'zoneTag').count()) > 0
  p.check(hasFields, "a zone's right-click menu has a name field and a tag field")
  if (!hasFields) throw new Error('the menu has no zone fields')
  await menuEnter(gm, 'zoneName', 'Grand Market')
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.name === 'Grand Market', market.id)
  await menuEnter(gm, 'zoneTag', 'slippery')
  await menuEnter(gm, 'zoneTag', 'objects on fire')
  let z = await saved(gm, market.id)
  const d2 = await drawn(gm, market.id)
  p.check(z?.name === 'Grand Market' && JSON.stringify(z?.tags) === JSON.stringify(['slippery', 'objects on fire']) && d2?.name === 'Grand Market' && d2?.tags?.includes('slippery') && d2?.tags?.includes('objects'),
    'the menu renames the zone and adds tags, saved and drawn', { saved: z && { name: z.name, tags: z.tags }, drawn: d2 })
  const remove = gm.locator('.pczm-menu [data-action="removeTag"][data-tag="slippery"]').first()
  const canRemove = await remove.count()
  if (canRemove) await remove.click()
  await gm.waitForTimeout(scaled(700))
  z = await saved(gm, market.id)
  const d3 = await drawn(gm, market.id)
  p.check(!!canRemove && JSON.stringify(z?.tags) === JSON.stringify(['objects on fire']) && !d3?.tags?.includes('slippery'),
    "a tag's × in the menu removes it", { tags: z?.tags, drawn: d3?.tags })
  await gm.mouse.move(5, 5)
  await gm.keyboard.press('Escape')
  await gm.evaluate(async (api) => { await eval(api).undo() }, API)
  await gm.waitForTimeout(scaled(500))
  const u1 = (await saved(gm, market.id))?.tags
  await gm.evaluate(async (api) => { await eval(api).undo() }, API)
  await gm.waitForTimeout(scaled(500))
  const u2 = (await saved(gm, market.id))?.tags
  await gm.evaluate(async (api) => { const a = eval(api); await a.redo(); await a.redo() }, API)
  await gm.waitForTimeout(scaled(500))
  const r2 = (await saved(gm, market.id))?.tags
  p.check(JSON.stringify(u1) === JSON.stringify(['slippery', 'objects on fire']) && JSON.stringify(u2) === JSON.stringify(['slippery']) && JSON.stringify(r2) === JSON.stringify(['objects on fire']),
    'each tag change is one undo step, and redo makes them again', { u1, u2, r2, undoSteps })

  // 5. A player sees names and tags, and a tag added in play without reloading.
  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, sceneId)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id)?.nameSprite, market.id, { timeout: 20000 })
  const pd = await drawn(pl, market.id)
  p.check(pd?.name === 'Grand Market' && pd?.tags?.includes('objects'), 'a player sees the zone\'s name and tags', pd)
  await gm.evaluate(async ({ api, id }) => { await eval(api).addTag(id, 'dark') }, { api: API, id: market.id })
  const live = await until(pl, (id) => {
    const z = canvas.pczm.objects.find(o => o.id === id)
    return z?.tags?.includes('dark') && z.tagsSprite?.text?.includes('dark')
  }, market.id, { timeout: 15000 })
  p.check(!!live, 'a tag the GM adds in play appears for the player without a reload')

  // 6. A hidden zone: not drawn for the player, dimmed for the GM.
  const plOutlines = await outlines(pl)
  await gm.evaluate(async ({ api, id }) => { await eval(api).hide(id) }, { api: API, id: alley.id })
  await until(pl, (id) => canvas.pczm.objects.find(o => o.id === id)?.isRevealed === false, alley.id)
  await pl.waitForTimeout(scaled(400))
  const plHidden = await drawn(pl, alley.id)
  const plOutlinesHidden = await outlines(pl)
  const gmHidden = await drawn(gm, alley.id)
  p.check(plHidden?.name === null && plOutlinesHidden === plOutlines - 1, 'a hidden zone is not drawn for the player, name nor outline', { plHidden, plOutlines, plOutlinesHidden })
  p.check(gmHidden?.name === 'The Alley' && gmHidden.alpha < 1, 'a hidden zone is dimmed for the GM', gmHidden)

  // 6b. A zone's name and tags fade with its fill, by the fill's share of the pattern's own (a solid zone
  // at 15%: 15/35), dimmed on top of that when hidden; at the pattern's own fill they are opaque. Made
  // where nothing else is, and deleted after: the reload below counts the zones.
  const fading = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [faint, plain] = await a.add([
      a.zone({ points: [[2500, 100], [2950, 100], [2950, 480], [2500, 480]], name: 'Mist', tags: ['damp'], opacity: 0.15 }),
      a.zone({ points: [[2500, 540], [2950, 540], [2950, 950], [2500, 950]], name: 'Clearing', tags: ['open'] })
    ])
    return { faint, plain }
  }, API)
  await until(gm, (ids) => [ids.faint, ids.plain].every(id => !!canvas.pczm.objects.find(o => o.id === id)?.tagsSprite), fading)
  const share = 0.15 / 0.35
  const dFaint = await drawn(gm, fading.faint)
  const dPlain = await drawn(gm, fading.plain)
  p.check(Math.abs(dFaint?.alpha - share) <= 0.03 && Math.abs(dFaint?.tagsAlpha - share) <= 0.03,
    "a solid zone at a 15% fill draws its name and tags at 15/35", dFaint)
  await gm.evaluate(async ({ api, id }) => { await eval(api).hide(id) }, { api: API, id: fading.faint })
  await until(gm, (id) => canvas.pczm.objects.find(o => o.id === id)?.isRevealed === false, fading.faint)
  const dFaintHidden = await drawn(gm, fading.faint)
  p.check(Math.abs(dFaintHidden?.alpha - share * 0.4) <= 0.03, 'hidden, its name is dimmed on top of that for the GM', dFaintHidden)
  p.check(dPlain?.alpha === 1 && dPlain?.tagsAlpha === 1, "a zone at its pattern's own fill draws its name and tags opaque", dPlain)
  await gm.evaluate(async ({ api, ids }) => { await eval(api).delete(ids) }, { api: API, ids: [fading.faint, fading.plain] })
  await until(gm, (ids) => !canvas.pczm.objects.some(o => ids.includes(o.id)), [fading.faint, fading.plain])

  // 7. Hover from the token layer, and a linked document.
  await gm.evaluate(async ({ api, id, uuid }) => { await eval(api).update({ id, link: uuid }) }, { api: API, id: market.id, uuid: docs.page })
  await until(pl, ({ id, uuid }) => canvas.pczm.objects.find(o => o.id === id)?.link === uuid, { id: market.id, uuid: docs.page })
  const H = { x: 450, y: 420 }
  const h = await hover(pl, H)
  p.check(!!h.tooltip && h.tooltip.includes('Grand Market') && h.tooltip.includes('objects on fire') && h.tooltip.includes('dark') && h.tooltip.includes('The Market') && h.cursor === 'pointer',
    "hovering the zone from the token layer shows its name, its tags and the linked page's name, with a pointer", h)
  const s = await screenOf(pl, H)
  await pl.mouse.dblclick(s.x, s.y)
  const opened = await until(pl, (name) => [...foundry.applications.instances.values()].some(a => a.rendered && a.document?.name === name), `${PROBE_TAG} Zone Notes`)
  p.check(!!opened, "a double-click on the zone opens the linked journal for the player", await openSheets(pl))
  const hHidden = await hover(pl, { x: 1700, y: 500 })
  p.check(hHidden.tooltip === null, 'a hidden zone shows the player no tooltip', hHidden)

  // 8. The API builds zones and adds and removes tags (trimmed, no blanks, no repeats); a reload keeps everything.
  const tagsApi = await gm.evaluate(async ({ api, id }) => {
    const a = eval(api)
    await a.addTag(id, '  muddy  ')
    await a.addTag(id, 'muddy')
    await a.addTag(id, '   ')
    await a.removeTag(id, 'narrow')
    return (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.tags
  }, { api: API, id: bend })
  p.check(JSON.stringify(tagsApi) === JSON.stringify(['muddy']), 'the API adds a tag (trimmed, once, never blank) and removes one', tagsApi)
  await reload(gm)
  await viewScene(gm, sceneId)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.nameSprite, market.id, { timeout: 20000 })
  const after = await gm.evaluate(() => canvas.pczm.objects.filter(o => o.constructor.type === 'zone').map(z => ({ name: z.name, tags: z.tags, link: z.link ?? null })))
  const kept = after.find(z => z.name === 'Grand Market')
  p.check(after.length === 3 && JSON.stringify(kept?.tags) === JSON.stringify(['objects on fire', 'dark']) && kept?.link === docs.page && after.some(z => z.name === 'Bend' && z.tags?.[0] === 'muddy'),
    'after a reload the zones keep their names, tags and link', after)
  const layers = await gm.evaluate((id) => ({ group: canvas.pczm.constructor.groupOf(canvas.pczm.objects.find(o => o.id === id)), groups: canvas.pczm.constructor.Groups }), market.id)
  // One Zones row holds zones and the old Area tool's shapes; a setting saved with the old Areas row counts for it.
  const oldArea = await gm.evaluate(async (api) => (await eval(api).add(eval(api).area({ points: [[100, 1600], [300, 1600], [300, 1800]] })))[0], API)
  const rows = await gm.evaluate(async ({ id, oldArea }) => {
    const L = canvas.pczm, before = game.settings.get(id, 'groups')
    await game.settings.set(id, 'groups', { hidden: ['areas'], locked: [] })
    const hidden = [...L.groups.hidden]
    await game.settings.set(id, 'groups', before)
    return { area: L.constructor.groupOf(L.objects.find(o => o.id === oldArea)), hidden }
  }, { id: 'point-crawl-and-zone-maps', oldArea })
  await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id: oldArea })
  p.check(layers.group === 'zones' && rows.area === 'zones' && JSON.stringify(layers.groups) === JSON.stringify(['images', 'zones', 'lines', 'symbols', 'labels']) && JSON.stringify(rows.hidden) === '["zones"]',
    "zones and the old Area tool's shapes share the Zones row of the Layers window, and the old Areas row's setting counts for it", { ...layers, ...rows })
  // The user sees one word for these shapes: zone, as the module's name says. (The Grimwild key reads area/zone.)
  const words = await gm.evaluate(() => {
    const t = (key) => game.i18n.localize(key)
    return {
      scale: t('pczm.menu.scale'), scaleKeys: t('pczm.menu.scaleKeys'), opacity: t('pczm.menu.opacity'), front: t('pczm.menu.bringToFront'),
      tool: t('pczm.tools.drawZone'), card: t('pczm.tips.drawZone.title'), cardName: t('pczm.tips.drawZone.name.how'),
      reshape: t('pczm.tips.adjustObject.reshape.how'), moveName: t('pczm.tips.adjustObject.name.what'),
      key: t('pczm.keybindings.drawZoneTool'), finish: t('pczm.keybindings.finishArea'),
      make: t('pczm.menu.makeZone'), field: t('pczm.menu.zoneName'), size: t('pczm.menu.nameSize'),
      repeated: t('pczm.menu.tagRepeated'), full: t('pczm.menu.tagsFull'),
      grid: t('pczm.grid.mismatch'), gridOne: t('pczm.grid.mismatchOne'), tooMany: t('pczm.grid.tooMany'),
      rows: canvas.pczm.constructor.Groups.map(g => t(`pczm.layers.${g}`))
    }
  })
  const areaWords = Object.entries(words).filter(([, v]) => /\bareas?\b/i.test([v].flat().join(' ')))
  p.check(areaWords.length === 0 && /\bzone/i.test(words.tool) && words.make === 'Make a zone of it' && words.field === 'Zone name' && /^Zone size/.test(words.scale),
    "the Z tool, its card and key, the menu, its sliders and the Layers rows say zone, not area", { areaWords, tool: words.tool, make: words.make, field: words.field, scale: words.scale })

  // 9. Export draws the name and the tags (opaque text over the zone's 35% fill).
  await gm.evaluate(async ({ api, id }) => { await eval(api).update({ id, color: '#ff0000' }) }, { api: API, id: market.id })
  await gm.waitForTimeout(scaled(600))
  const ex = await gm.evaluate(async ({ api, id }) => {
    const z = canvas.pczm.objects.find(o => o.id === id)
    const count = async (sprite) => {
      if (!sprite) return -1
      const b = sprite.getLocalBounds()
      const rect = { x: sprite.x + b.x, y: sprite.y + b.y, width: b.width, height: b.height }
      const blob = await eval(api).exportImage({ rect })
      const bmp = await createImageBitmap(blob)
      const c = new OffscreenCanvas(bmp.width, bmp.height)
      const ctx = c.getContext('2d')
      ctx.drawImage(bmp, 0, 0)
      const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data
      let opaque = 0
      for (let i = 3; i < d.length; i += 4) if (d[i] > 200) opaque++
      return opaque
    }
    return { name: await count(z?.nameSprite), tags: await count(z?.tagsSprite) }
  }, { api: API, id: market.id })
  p.check(ex.name > 50 && ex.tags > 50, "an export draws the zone's name and tags", ex)

  // 10. Picking with the select tool: a label or a line inside a zone is picked before the zone, whichever
  // was drawn first; of two overlapping zones the topmost; the zone where nothing else is.
  const pk = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [early] = await a.add(a.label({ text: 'Well', x: 2200, y: 1300 }))
    const [yard, road, late, shed] = await a.add([
      a.zone({ points: [[2000, 1100], [2900, 1100], [2900, 1900], [2000, 1900]], name: 'Yard' }),
      a.line({ from: [2050, 1650], to: [2350, 1650] }),
      a.label({ text: 'Gate', x: 2600, y: 1250 }),
      a.zone({ points: [[2450, 1450], [2850, 1450], [2850, 1850], [2450, 1850]], name: 'Shed' })
    ])
    return { early, yard, road, late, shed }
  }, API)
  await until(gm, (ids) => [ids.early, ids.late].every(id => !!canvas.pczm.objects.find(o => o.id === id)?.sprite), pk)
  await tool(gm, 'selectObject')
  const picked = async (pt) => {
    await gm.evaluate(() => canvas.pczm.setSelection())
    await clickAt(gm, pt)
    return gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  }
  const got = {
    early: await picked({ x: 2200, y: 1300 }),
    late: await picked({ x: 2600, y: 1250 }),
    road: await picked({ x: 2200, y: 1650 }),
    overlap: await picked({ x: 2800, y: 1500 }),
    yard: await picked({ x: 2100, y: 1200 })
  }
  const one = (list, id) => list.length === 1 && list[0] === id
  p.check(one(got.early, pk.early) && one(got.late, pk.late), 'a click on a label inside a zone picks the label, drawn before or after the zone', got)
  p.check(one(got.road, pk.road), 'a click on a line inside a zone picks the line', got.road)
  p.check(one(got.overlap, pk.shed) && one(got.yard, pk.yard), 'of overlapping zones the topmost is picked; elsewhere in it, the zone', got)

  // 11. A name typed in the menu without Enter is kept when the pointer leaves the menu and it closes.
  await openMenu(gm, { x: 2100, y: 1200 })
  const leaveField = menuInput(gm, 'zoneName')
  const hasLeaveField = await leaveField.waitFor({ timeout: scaled(8000) }).then(() => true, () => false)
  if (hasLeaveField) {
    await leaveField.hover()
    await leaveField.fill('Back Yard')
    await gm.mouse.move(5, 5, { steps: 4 })
    await gm.waitForTimeout(scaled(800))
  }
  const left = {
    menuOpen: (await gm.locator('.pczm-menu').count()) > 0,
    saved: (await saved(gm, pk.yard))?.name ?? null,
    drawn: (await drawn(gm, pk.yard))?.name ?? null
  }
  p.check(hasLeaveField && !left.menuOpen && left.saved === 'Back Yard' && left.drawn === 'Back Yard',
    'a name typed in the menu without Enter is saved when the pointer leaves the menu', left)

  // 11b. The same where no change event comes: Firefox fires no blur, so no change, when the focused
  // field is removed with the menu. Here the value is set with the field not focused, which leaves the
  // same state (a new value, no change event) in Chromium.
  await openMenu(gm, { x: 2100, y: 1200 })
  const quietField = menuInput(gm, 'zoneName')
  const hasQuietField = await quietField.waitFor({ timeout: scaled(8000) }).then(() => true, () => false)
  if (hasQuietField) {
    await gm.evaluate(() => {
      const el = document.querySelector('.pczm-menu input[name="zoneName"]')
      if (document.activeElement === el) el.blur()
      el.value = 'Garden Plot'
    })
    await gm.mouse.move(5, 5, { steps: 4 })
    await gm.waitForTimeout(scaled(800))
  }
  const quiet = {
    menuOpen: (await gm.locator('.pczm-menu').count()) > 0,
    saved: (await saved(gm, pk.yard))?.name ?? null,
    drawn: (await drawn(gm, pk.yard))?.name ?? null
  }
  p.check(hasQuietField && !quiet.menuOpen && quiet.saved === 'Garden Plot' && quiet.drawn === 'Garden Plot',
    'a name left in the menu with no change event (as Firefox leaves it) is saved when the menu closes', quiet)

  // 12. A tag the zone has already is refused with a warning, and the text stays in the field.
  await gm.evaluate(() => {
    window.__warnings = []
    const warn = ui.notifications.warn.bind(ui.notifications)
    ui.notifications.warn = (msg, ...rest) => { window.__warnings.push(String(msg)); return warn(msg, ...rest) }
  })
  await openMenu(gm, { x: 2100, y: 1200 })
  await menuEnter(gm, 'zoneTag', 'muddy')
  await menuEnter(gm, 'zoneTag', 'MUDDY')
  const refused = {
    tags: (await saved(gm, pk.yard))?.tags ?? null,
    field: await menuInput(gm, 'zoneTag').inputValue().catch(() => null),
    warnings: await gm.evaluate(() => window.__warnings)
  }
  await gm.mouse.move(5, 5, { steps: 4 })
  p.check(JSON.stringify(refused.tags) === JSON.stringify(['muddy']) && refused.field === 'MUDDY' && refused.warnings.length === 1,
    'a tag the zone has already is refused with a warning, its text left in the field', refused)

  // 12b. Escape with the cursor in a field closes the menu, as it does anywhere else (core leaves the
  // key to the field), and opens no main menu.
  await openMenu(gm, { x: 2100, y: 1200 })
  await menuInput(gm, 'zoneTag').fill('wet')
  await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(600))
  const escField = {
    menuOpen: (await gm.locator('.pczm-menu').count()) > 0,
    mainMenu: await gm.evaluate(() => !!document.querySelector('#menu')),
    tags: (await saved(gm, pk.yard))?.tags ?? null
  }
  p.check(!escField.menuOpen && !escField.mainMenu && JSON.stringify(escField.tags) === JSON.stringify(['muddy']),
    'Escape with the cursor in the tag field closes the menu, and the tag typed there is not added', escField)
  if (escField.mainMenu) await gm.evaluate(() => ui.menu.close({ animate: false }))

  // 12c. A name typed and left with a click into the tag field is saved by the field's change event,
  // and the cursor stays where it went: what is typed next goes into the tag field.
  await openMenu(gm, { x: 2100, y: 1200 })
  await menuInput(gm, 'zoneName').fill('Kitchen Garden')
  await menuInput(gm, 'zoneTag').click()
  await gm.waitForTimeout(scaled(700))
  await gm.keyboard.type('shady')
  await gm.waitForTimeout(scaled(300))
  const typedOn = await gm.evaluate(() => ({
    name: document.querySelector('.pczm-menu input[name="zoneName"]')?.value ?? null,
    tag: document.querySelector('.pczm-menu input[name="zoneTag"]')?.value ?? null,
    focused: document.activeElement?.getAttribute('name') ?? null
  }))
  const typedSaved = (await saved(gm, pk.yard))?.name ?? null
  await gm.mouse.move(5, 5, { steps: 4 })
  await gm.waitForTimeout(scaled(500))
  p.check(typedSaved === 'Kitchen Garden' && typedOn.name === 'Kitchen Garden' && typedOn.tag === 'shady' && typedOn.focused === 'zoneTag',
    'a name left by a click into the tag field is saved, and what is typed next goes into the tag field', { typedSaved, ...typedOn })

  // 12d. A drag over a whole zone selects what is in it too: the menu still has the zone's name field, renames
  // the zone and leaves the rest selected. With two zones selected it has Name size, but no name field.
  const orchard = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [zone, tree, path] = await a.add([
      a.zone({ points: [[1450, 1150], [1900, 1150], [1900, 1850], [1450, 1850]] }),
      a.symbol({ x: 1600, y: 1400 }),
      a.line({ from: [1500, 1700], to: [1850, 1700] })
    ])
    return { zone, tree, path }
  }, API)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, orchard.tree)
  const closeMenu = async () => {
    await gm.mouse.move(5, 5, { steps: 4 })
    await gm.evaluate(async () => { await foundry.applications.instances.get('pczm-context-menu')?.close({ animate: false }) })
    await gm.waitForTimeout(scaled(300))
  }
  const all3 = (ids) => [orchard.zone, orchard.tree, orchard.path].every(id => ids.includes(id))
  await tool(gm, 'selectObject')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await dragThrough(gm, [{ x: 1420, y: 1120 }, { x: 1700, y: 1500 }, { x: 1930, y: 1880 }])
  await gm.waitForTimeout(scaled(500))
  const swept = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  await clickAt(gm, { x: 1750, y: 1250 }, { button: 'right' })
  await gm.waitForTimeout(scaled(400))
  const mixedField = (await menuInput(gm, 'zoneName').count()) > 0
  if (mixedField) await menuEnter(gm, 'zoneName', 'Orchard')
  const mixed = {
    swept: swept.length,
    mixedField,
    name: (await saved(gm, orchard.zone))?.name ?? null,
    after: await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  }
  await closeMenu()
  p.check(all3(swept) && mixedField && mixed.name === 'Orchard' && all3(mixed.after),
    'with a zone dragged over, what is in it selected too, its menu still names the zone and the rest stays selected', { ...mixed, after: mixed.after.length })
  await gm.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, [orchard.zone, pk.yard])
  await clickAt(gm, { x: 1750, y: 1250 }, { button: 'right' })
  await gm.waitForTimeout(scaled(400))
  const twoZones = { field: await menuInput(gm, 'zoneName').count(), nameSize: await menuInput(gm, 'nameSize').count() }
  await closeMenu()
  p.check(twoZones.field === 0 && twoZones.nameSize > 0, 'with two zones selected the menu has Name size but no name field', twoZones)

  // 13. A drag only a few pixels high makes no zone.
  await tool(gm, 'drawZone')
  await gm.evaluate(() => canvas.pczm.setSelection())
  const zonesBefore = (await zones(gm)).length
  await dragThrough(gm, [{ x: 300, y: 1960 }, { x: 500, y: 1962 }, { x: 700, y: 1963 }])
  await gm.waitForTimeout(scaled(1000))
  const zonesAfter = (await zones(gm)).length
  p.check(zonesAfter === zonesBefore, 'a drag only a few pixels high makes no zone', { zonesBefore, zonesAfter })
  await tool(gm, 'selectObject')

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
