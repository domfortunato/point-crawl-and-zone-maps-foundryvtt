#!/usr/bin/env node
// dev:legend: the map's key. A world setting, Always display key for players (Gamemasters only, off by
// default): on, every player always sees the Key, a small window saying what the symbols and lines
// mean, as the top of a Grimwild map page does. The line tool offers the book's paths and the barrier,
// never the dotted path, with the setting on or off. The player can drag it (its place is kept in their
// browser) but not close it: no close control, close() is refused, and Escape leaves it. Its words
// follow the scene's Map kind (the scene settings): a Region map names settlement, site and danger,
// each with its minor and major symbol under those headings, then curiosity, barrier, area, the three
// paths, pass and the waypoint "a day's ride"; a Site map names structure, nature and hazard, and an
// elevation change in place of the waypoint. Another theme (sci-fi) gives one row per symbol and its
// own lines, with no minor and major columns. Off again, the key closes for the players. A Gamemaster
// opens and closes it for themselves with the Key button in the tools column (and in the palette),
// kept across a reload.
import { moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, unpaused, until, viewScene } from './lib.mjs'

const p = probe('dev:legend', { watchdogMs: 300000 })
const ID = 'point-crawl-and-zone-maps'
const PLAYER = '[pczm-probe] Key Player'
const KEY = '#pczm-legend'

/** The key as a page shows it: its rows (each with its icons and words), headings, close control and place. */
const keyState = (page) => page.evaluate(() => {
  const el = document.querySelector('#pczm-legend')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return {
    rows: [...el.querySelectorAll('[data-row]')].map(row => ({
      row: row.dataset.row,
      icons: row.querySelectorAll('img, .pczm-legend-swatch').length,
      text: row.textContent.replace(/\s+/g, ' ').trim().toLowerCase()
    })),
    headings: [...el.querySelectorAll('.pczm-legend-heading')].map(h => h.textContent.trim().toLowerCase()),
    close: [...el.querySelectorAll('[data-action="close"]')].filter(b => b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none').length,
    left: Math.round(r.left),
    top: Math.round(r.top),
    visible: r.width > 0 && r.height > 0
  }
})
const rowsOf = (s) => (s?.rows ?? []).map(r => r.row)
const rowOf = (s, name) => (s?.rows ?? []).find(r => r.row === name) ?? null
const hasKey = (page) => page.evaluate(() => !!document.querySelector('#pczm-legend'))
const setMode = (page, on) => page.evaluate(async ({ id, on }) => { await game.settings.set(id, 'keyForPlayers', on) }, { id: ID, on })
const setPalette = (page, on) => page.evaluate(async ({ id, on }) => { await game.settings.set(id, 'floatingPalette', on) }, { id: ID, on })
const settingOf = (page, key) => page.evaluate(({ id, key }) => {
  const s = game.settings.settings.get(`${id}.${key}`)
  if (!s) return null
  let value = null
  try { value = game.settings.get(id, key) } catch (err) { value = String(err?.message ?? err) }
  return { name: game.i18n.localize(s.name ?? ''), scope: s.scope, config: s.config, restricted: s.restricted ?? null, default: s.default, value }
}, { id: ID, key })
const openSettings = async (page) => {
  await tool(page, 'selectObject')
  await page.locator('#scene-controls [data-tool="pczmSettings"]').first().click()
  await page.waitForSelector('#pczm-scene-properties select[name="labelFont"]', { timeout: 10000 })
  await page.waitForTimeout(scaled(300))
}
const closeSettings = (page) => page.evaluate(async () => {
  for (const app of [...foundry.applications.instances.values()]) if (app.id === 'pczm-scene-properties') await app.close({ animate: false })
})

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'legend')
  p.cleanup(() => gm.evaluate(async (id) => {
    await game.settings.set(id, 'keyForPlayers', false)
    await game.settings.set(id, 'legendOpen', false)
    await game.settings.set(id, 'legendPosition', {})
    await game.settings.set(id, 'floatingPalette', false)
  }, ID).catch(() => {}))
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  await unpaused(p, gm)
  const pl = await p.pageAs(PLAYER)
  await pl.addStyleTag({ content: '#pause { display: none !important; }' })
  await viewScene(pl, sceneId)
  await pl.waitForTimeout(scaled(800))

  // The line tool: the book's paths and the barrier, never the dotted path (here with the setting off).
  const stylesShown = async (page) => {
    await tool(page, 'drawLine')
    await page.waitForTimeout(scaled(300))
    const styles = await page.evaluate(() => [...document.querySelectorAll('#pczm-tool-options [data-action="set-line-style"]')].map(e => e.dataset.lineStyle))
    await tool(page, 'selectObject')
    return styles
  }
  const BOOK_STYLES = JSON.stringify(['major', 'minor', 'rough', 'barrier'])
  const offStyles = await stylesShown(gm)
  p.check(JSON.stringify(offStyles) === BOOK_STYLES, "the line tool offers the book's paths and the barrier, and no dotted path", offStyles)

  // Off by default: a world setting, for Gamemasters, and no key anywhere.
  const mode = await settingOf(gm, 'keyForPlayers')
  const open = await settingOf(gm, 'legendOpen')
  p.check(mode?.name === 'Always display key for players' && mode.scope === 'world' && mode.restricted === true && mode.config === true && mode.value === false && open?.scope === 'client' && !(await hasKey(pl)) && !(await hasKey(gm)),
    'Always display key for players is a world setting for Gamemasters, off by default: no key for the player or the Gamemaster', { mode, open, player: await hasKey(pl) })
  if (!mode) throw new Error('no keyForPlayers setting')

  // On: the player's key, with the Region rows.
  await setMode(gm, true)
  const shown = await until(pl, () => !!document.querySelector('#pczm-legend') && document.querySelectorAll('#pczm-legend [data-row]').length > 0, null, { timeout: 15000 })
  await pl.waitForTimeout(scaled(500))
  const region = await keyState(pl)
  await p.shot(pl, 'key-region')
  const regionRows = ['settlement', 'site', 'danger', 'curiosity', 'barrier', 'area', 'rough', 'minor', 'major', 'pass', 'waypoint']
  p.check(!!shown && region?.visible && JSON.stringify(rowsOf(region)) === JSON.stringify(regionRows),
    "on, the player sees the key with the book's Region rows and no other: settlement, site, danger, curiosity, barrier, area, the rough, minor and major paths, pass and waypoint", rowsOf(region))
  p.check(rowOf(region, 'area')?.text === 'area/zone', "the key's area row reads area/zone: the book's word and the tool's", rowOf(region, 'area'))
  p.check(['settlement', 'site', 'danger'].every(r => rowOf(region, r)?.icons === 2) && ['curiosity', 'barrier', 'area', 'rough', 'minor', 'major', 'pass', 'waypoint'].every(r => rowOf(region, r)?.icons === 1) &&
    region?.headings.includes('minor') && region.headings.includes('major'),
  'settlement, site and danger show a minor and a major symbol under those headings; the other rows one icon each', { icons: region?.rows.map(r => [r.row, r.icons]), headings: region?.headings })
  p.check(rowOf(region, 'waypoint')?.text.includes("day's ride") && rowOf(region, 'settlement')?.text.includes('settlement') && rowOf(region, 'rough')?.text.includes('rough path'),
    "the words are the book's: the waypoint is a day's ride", { waypoint: rowOf(region, 'waypoint')?.text, settlement: rowOf(region, 'settlement')?.text, rough: rowOf(region, 'rough')?.text })
  p.check(!(await hasKey(gm)), "the Gamemaster's own page shows no key until they ask for it")

  // The setting does not change the line tool.
  const bookStyles = await stylesShown(gm)
  p.check(JSON.stringify(bookStyles) === BOOK_STYLES, "with the setting on, the line tool offers the same paths and the barrier", bookStyles)

  // The player cannot close it: no close control, close() refused, Escape leaves it.
  const refused = await pl.evaluate(async () => {
    const app = foundry.applications.instances.get('pczm-legend')
    if (!app) return null
    await app.close()
    return app.rendered
  })
  await pl.mouse.move(800, 500)
  await pl.keyboard.press('Escape')
  await pl.waitForTimeout(scaled(500))
  const afterEscape = await hasKey(pl)
  // Escape with nothing else to dismiss opens the main menu; it is gone before the drag below.
  await pl.evaluate(async () => { if (ui.menu?.rendered) await ui.menu.close({ animate: false }) })
  await until(pl, () => !ui.menu?.rendered && !document.querySelector('#menu'))
  await pl.waitForTimeout(scaled(300))
  p.check(region?.close === 0 && refused === true && afterEscape, 'the player cannot close it: no close control, close() is refused, Escape leaves it', { close: region?.close, refused, afterEscape })

  // Dragged by its header, and still there, in its place, after a reload.
  const header = pl.locator('#pczm-legend .window-header').first()
  const box = await header.boundingBox()
  await pl.mouse.move(box.x + 40, box.y + box.height / 2)
  await pl.mouse.down()
  await pl.mouse.move(box.x + 190, box.y + box.height / 2 + 120, { steps: 12 })
  await pl.mouse.up()
  await pl.waitForTimeout(scaled(800))
  const moved = await keyState(pl)
  await reload(pl)
  await viewScene(pl, sceneId)
  const back = await until(pl, () => !!document.querySelector('#pczm-legend'), null, { timeout: 20000 })
  await pl.waitForTimeout(scaled(600))
  const kept = await keyState(pl)
  p.check(!!back && Math.abs(moved.left - region.left - 150) < 40 && Math.abs(kept.left - moved.left) <= 4 && Math.abs(kept.top - moved.top) <= 4,
    'the player drags it by its header, and after a reload it is back where they put it', { before: [region?.left, region?.top], moved: [moved?.left, moved?.top], kept: [kept?.left, kept?.top] })

  // The Map kind in the scene settings: Site changes the words.
  await openSettings(gm)
  const kinds = await gm.evaluate(() => {
    const el = document.querySelector('#pczm-scene-properties select[name="mapKind"]')
    return el ? { value: el.value, options: [...el.options].map(o => o.value) } : null
  })
  p.check(kinds && kinds.value === 'region' && kinds.options.includes('region') && kinds.options.includes('site'), 'the scene settings offer the Map kind, Region or Site, Region to begin with', kinds)
  if (kinds) await gm.selectOption('#pczm-scene-properties select[name="mapKind"]', 'site')
  const siteSet = await until(gm, () => canvas.pczm.mapKind === 'site' && canvas.pczm.constructor.readFlag(canvas.scene)?.mapKind === 'site')
  await closeSettings(gm)
  const siteShown = await until(pl, () => !!document.querySelector('#pczm-legend [data-row="structure"]'), null, { timeout: 15000 })
  await pl.waitForTimeout(scaled(400))
  const site = await keyState(pl)
  await p.shot(pl, 'key-site')
  const siteRows = ['structure', 'nature', 'hazard', 'curiosity', 'barrier', 'area', 'rough', 'minor', 'major', 'pass', 'elevation']
  p.check(!!siteSet && !!siteShown && JSON.stringify(rowsOf(site)) === JSON.stringify(siteRows) &&
    rowOf(site, 'elevation')?.text.includes('elevation change') && ['structure', 'nature', 'hazard'].every(r => rowOf(site, r)?.icons === 2),
  "Site: the Map kind is saved with the scene, and the player's key names structure, nature and hazard, and an elevation change in place of the waypoint", { siteSet, rows: rowsOf(site), elevation: rowOf(site, 'elevation')?.text })

  // Another theme: one row per symbol, its own lines, no minor and major columns.
  await gm.evaluate(async () => { await canvas.pczm.applyTheme('scifi') })
  const scifiShown = await until(pl, () => !!document.querySelector('#pczm-legend [data-row="scifi:station"]'), null, { timeout: 15000 })
  await pl.waitForTimeout(scaled(400))
  const scifi = await keyState(pl)
  const scifiSymbols = ['scifi:station', 'scifi:planet', 'scifi:starport', 'scifi:asteroid', 'scifi:jump-gate', 'scifi:derelict']
  p.check(!!scifiShown && scifiSymbols.every(r => rowOf(scifi, r)?.icons === 1) && ['lane', 'jump', 'barrier', 'area', 'pass'].every(r => rowsOf(scifi).includes(r)) &&
    !rowsOf(scifi).includes('dotted') && !rowsOf(scifi).includes('structure') && !rowsOf(scifi).includes('major') && scifi?.headings.length === 0,
  'the sci-fi theme: a row per symbol, its lanes and jumps, and no minor and major columns', { rows: rowsOf(scifi), headings: scifi?.headings })
  // keyState lowercases the words it reads, so compare against the page itself.
  const scifiWords = await pl.evaluate(() => Object.fromEntries(['scifi:station', 'scifi:asteroid', 'lane', 'jump'].map(r => [r, document.querySelector(`#pczm-legend [data-row="${r}"] .pczm-legend-word`)?.textContent.trim() ?? null])))
  p.check(scifiWords['scifi:station'] === 'station' && scifiWords['scifi:asteroid'] === 'asteroid field' && scifiWords.lane === 'lane' && scifiWords.jump === 'jump',
    "the sci-fi rows are worded as the book's rows are, in lowercase, not as the tool bar's labels", scifiWords)

  // Off: the player's key closes.
  await setMode(gm, false)
  const closed = await until(pl, () => !document.querySelector('#pczm-legend'), null, { timeout: 15000 })
  p.check(!!closed, "the setting off: the player's key closes")
  const allStyles = await stylesShown(gm)
  p.check(!allStyles.includes('dotted'), 'off again, the line tool still offers no dotted path', allStyles)

  // The Gamemaster's Key button, in the tools column and the palette, kept across a reload.
  await tool(gm, 'selectObject')
  const button = await gm.locator('#scene-controls [data-tool="pczmLegend"]').count()
  await gm.locator('#scene-controls [data-tool="pczmLegend"]').first().click().catch(() => {})
  const gmKey = await until(gm, () => !!document.querySelector('#pczm-legend [data-row]'), null, { timeout: 10000 })
  await gm.waitForTimeout(scaled(400))
  const gmState = await keyState(gm)
  const gmSetting = await gm.evaluate((id) => game.settings.get(id, 'legendOpen'), ID)
  p.check(button === 1 && !!gmKey && gmState?.close === 1 && gmSetting === true && rowsOf(gmState).includes('scifi:station'),
    "the Key button in the tools column opens the key for the Gamemaster, with a close control, and remembers it", { button, gmKey: !!gmKey, close: gmState?.close, gmSetting, rows: rowsOf(gmState) })
  await reload(gm)
  await viewScene(gm, sceneId)
  await tool(gm, 'selectObject')
  const stillOpen = await until(gm, () => !!document.querySelector('#pczm-legend [data-row]'), null, { timeout: 15000 })
  const kindKept = await gm.evaluate(() => canvas.pczm.mapKind)
  const pressed = await gm.locator('#scene-controls [data-tool="pczmLegend"]').first().getAttribute('aria-pressed').catch(() => null)
  p.check(!!stillOpen && kindKept === 'site' && pressed === 'true', 'after a reload the key is still open for the Gamemaster, the button pressed, and the scene is still a Site map', { stillOpen: !!stillOpen, kindKept, pressed })
  await gm.locator('#scene-controls [data-tool="pczmLegend"]').first().click()
  const gmClosed = await until(gm, () => !document.querySelector('#pczm-legend'), null, { timeout: 10000 })
  const gmOff = await gm.evaluate((id) => game.settings.get(id, 'legendOpen'), ID)
  p.check(!!gmClosed && gmOff === false, 'the button again closes it, and the setting is off')
  // Closed with its own close control, the button follows (core keeps a toggle's state until its
  // button is clicked): it is not pressed, and one click opens the key again.
  await gm.locator('#scene-controls [data-tool="pczmLegend"]').first().click()
  await until(gm, () => !!document.querySelector('#pczm-legend [data-row]'), null, { timeout: 10000 })
  await gm.locator('#pczm-legend [data-action="close"]').first().click()
  const xClosed = await until(gm, () => !document.querySelector('#pczm-legend'), null, { timeout: 10000 })
  await gm.waitForTimeout(scaled(500))
  const afterX = await gm.locator('#scene-controls [data-tool="pczmLegend"]').first().getAttribute('aria-pressed').catch(() => null)
  await gm.locator('#scene-controls [data-tool="pczmLegend"]').first().click()
  const oneClick = await until(gm, () => !!document.querySelector('#pczm-legend [data-row]'), null, { timeout: 10000 })
  p.check(!!xClosed && afterX === 'false' && !!oneClick, 'closed with its own close control, the Key button is not pressed, and one click opens the key again', { xClosed: !!xClosed, afterX, oneClick: !!oneClick })
  await gm.locator('#scene-controls [data-tool="pczmLegend"]').first().click()
  await until(gm, () => !document.querySelector('#pczm-legend'), null, { timeout: 10000 })
  await setPalette(gm, true)
  await until(gm, () => !!document.querySelector('#pczm-palette'))
  await gm.waitForTimeout(scaled(400))
  const inPalette = await gm.locator('#pczm-palette [data-tool="pczmLegend"]').count()
  await setPalette(gm, false)
  p.check(inPalette === 1, 'the palette lists the Key button too', inPalette)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
