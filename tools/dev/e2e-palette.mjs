#!/usr/bin/env node
// dev:palette: a floating tool palette, instead of the tools column on Foundry's left bar. A client
// setting (Configure Settings, off by default). While it is on and the Point Crawl and Zone Maps layer is active, a
// small draggable window holds the Point Crawl and Zone Maps tools, toggles and buttons, and the left bar's tools
// column is hidden; the Point Crawl and Zone Maps control button itself stays, as Foundry needs it.
// - Off: no palette. On: the palette shows the layer's tools, and the tools column is hidden.
// - A tool picked in the palette is the active tool, marked in the palette; a hotkey's tool is marked
//   too. A toggle flips its setting; a button runs (the Guide opens its window).
// - Layers, in the palette, opens the layers in the palette itself, under the tools: a row per group,
//   whose eye and lock act and show as the Layers window's do (a change made elsewhere shows too), the
//   Layers button pressed and no separate window. Layers again closes them, and the palette is as tall
//   as before. Open or closed, it stays so after a reload. With the palette off, the left bar's Layers
//   opens the Layers window as before, and that window closes when the palette's layers open.
// - On another layer the palette goes and the tools column is back; back on Point Crawl and Zone Maps it returns.
// - It is dragged by its header and stays there after a reload. Closing it turns the setting off.
// - Escape leaves it open and does what it does on the layer: a zone drawn corner by corner is dropped.
import { clickAt, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:palette', { watchdogMs: 300000 })

const palette = (page) => page.locator('#pczm-palette')
const visible = async (page) => (await palette(page).count()) > 0 && await palette(page).first().isVisible()
const toolsColumnShown = (page) => page.evaluate(() => {
  const el = document.querySelector('#scene-controls-tools')
  return !!el && getComputedStyle(el).display !== 'none'
})
const pressed = (page, name) => page.locator(`#pczm-palette [data-tool="${name}"]`).first().getAttribute('aria-pressed')
const setPalette = (page, on) => page.evaluate(async (on) => { await game.settings.set('point-crawl-and-zone-maps', 'floatingPalette', on) }, on)
const paletteHeight = (page) => page.evaluate(() => Math.round(document.querySelector('#pczm-palette')?.getBoundingClientRect().height ?? 0))
/** The layers in the palette: shown or not, and each group's eye and lock as pressed. */
const paletteLayers = (page) => page.evaluate(() => {
  const list = document.querySelector('#pczm-palette .pczm-layers-list')
  const shown = !!list && list.getClientRects().length > 0 && getComputedStyle(list).display !== 'none'
  const rows = [...document.querySelectorAll('#pczm-palette .pczm-layers-row')].map(r => ({
    group: r.dataset.group,
    hidden: r.querySelector('[data-action="toggleHidden"]')?.getAttribute('aria-pressed'),
    locked: r.querySelector('[data-action="toggleLocked"]')?.getAttribute('aria-pressed')
  }))
  return { shown, rows }
})
const layersWindow = (page) => page.evaluate(() => !!document.querySelector('#pczm-layers'))
const rowOf = (state, group) => state.rows.find(r => r.group === group) ?? null

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'palette')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  p.cleanup(() => gm.evaluate(async () => {
    await game.settings.set('point-crawl-and-zone-maps', 'floatingPalette', false)
    await game.settings.set('point-crawl-and-zone-maps', 'palettePosition', {})
    if (game.settings.settings.has('point-crawl-and-zone-maps.paletteLayers')) await game.settings.set('point-crawl-and-zone-maps', 'paletteLayers', false)
    await game.settings.set('point-crawl-and-zone-maps', 'groups', { hidden: [], locked: [] })
  }).catch(() => {}))
  await tool(gm, 'selectObject')

  const registered = await gm.evaluate(() => game.settings.settings.has('point-crawl-and-zone-maps.floatingPalette') && game.settings.get('point-crawl-and-zone-maps', 'floatingPalette') === false)
  p.check(registered && !(await visible(gm)) && await toolsColumnShown(gm), 'off by default: no palette, the tools column on the left bar', registered)
  if (!registered) throw new Error('no floatingPalette setting')

  await setPalette(gm, true)
  await until(gm, () => !!document.querySelector('#pczm-palette'))
  await gm.waitForTimeout(scaled(400))
  const names = await gm.evaluate(() => [...document.querySelectorAll('#pczm-palette [data-tool]')].map(b => b.dataset.tool))
  const expected = await gm.evaluate(() => Object.values(ui.controls.controls.pczm.tools).filter(t => t.visible !== false).map(t => t.name))
  await p.shot(gm, 'palette')
  p.check(await visible(gm) && expected.every(n => names.includes(n)), 'on: the palette shows every Point Crawl and Zone Maps tool, toggle and button', { names, expected })
  p.check(!(await toolsColumnShown(gm)) && (await gm.locator('#scene-controls [data-control="pczm"]').count()) > 0,
    'the tools column is hidden; the Point Crawl and Zone Maps control button stays')

  // A tool, a hotkey, a toggle, a button.
  await gm.locator('#pczm-palette [data-tool="drawLine"]').first().click()
  await gm.waitForTimeout(scaled(400))
  const lineTool = await gm.evaluate(() => ({ tool: ui.controls.tool?.name, layer: canvas.pczm.activeTool?.constructor?.name }))
  p.check(lineTool.tool === 'drawLine' && (await pressed(gm, 'drawLine')) === 'true' && (await pressed(gm, 'selectObject')) === 'false',
    'a tool picked in the palette is the active tool, and marked there', lineTool)
  await gm.mouse.move(800, 500)
  await gm.keyboard.press('KeyS')
  await until(gm, () => ui.controls.tool?.name === 'drawSymbol')
  await gm.waitForTimeout(scaled(300))
  p.check((await pressed(gm, 'drawSymbol')) === 'true', "a hotkey's tool is marked in the palette too")
  const linked = await gm.evaluate(() => canvas.pczm.adjustLinked)
  await gm.locator('#pczm-palette [data-tool="adjustLinked"]').first().click()
  await gm.waitForTimeout(scaled(400))
  const flipped = await gm.evaluate(() => canvas.pczm.adjustLinked)
  p.check(flipped === !linked && (await pressed(gm, 'adjustLinked')) === String(flipped), 'a toggle in the palette flips its setting, and shows it', { linked, flipped })
  await gm.locator('#pczm-palette [data-tool="adjustLinked"]').first().click()
  await gm.locator('#pczm-palette [data-tool="pczmGuide"]').first().click()
  const guide = await until(gm, () => !!document.querySelector('#pczm-guide'), null, { timeout: 8000 }).catch(() => false)
  p.check(!!guide, 'a button in the palette runs (the Guide opens its window)')
  await gm.evaluate(async () => { await foundry.applications.instances.get('pczm-guide')?.close() })
  await gm.waitForTimeout(scaled(300))

  // Layers opens the layers in the palette itself.
  const groups = await gm.evaluate(() => canvas.pczm.constructor.Groups)
  const shortHeight = await paletteHeight(gm)
  const closedBefore = await paletteLayers(gm)
  await gm.locator('#pczm-palette [data-tool="pczmLayers"]').first().click()
  await gm.waitForTimeout(scaled(600))
  const opened = await paletteLayers(gm)
  const tallHeight = await paletteHeight(gm)
  const openWindow = await layersWindow(gm)
  p.check(!closedBefore.shown && opened.shown && JSON.stringify(opened.rows.map(r => r.group)) === JSON.stringify(groups) && !openWindow &&
    (await pressed(gm, 'pczmLayers')) === 'true' && tallHeight > shortHeight + 60,
  "Layers in the palette opens the layers under its tools, a row per group, the button pressed, and no separate window", { closedBefore: closedBefore.shown, opened, shortHeight, tallHeight, openWindow })
  await gm.locator('#pczm-palette .pczm-layers-row[data-group="lines"] [data-action="toggleHidden"]').first().click().catch(() => {})
  await gm.waitForTimeout(scaled(500))
  const hiddenOn = { groups: await gm.evaluate(() => canvas.pczm.groups.hidden), row: rowOf(await paletteLayers(gm), 'lines') }
  await gm.locator('#pczm-palette .pczm-layers-row[data-group="lines"] [data-action="toggleHidden"]').first().click().catch(() => {})
  await gm.locator('#pczm-palette .pczm-layers-row[data-group="lines"] [data-action="toggleLocked"]').first().click().catch(() => {})
  await gm.waitForTimeout(scaled(500))
  const lockedOn = { groups: await gm.evaluate(() => ({ ...canvas.pczm.groups })), row: rowOf(await paletteLayers(gm), 'lines') }
  await gm.locator('#pczm-palette .pczm-layers-row[data-group="lines"] [data-action="toggleLocked"]').first().click().catch(() => {})
  await gm.waitForTimeout(scaled(500))
  p.check(hiddenOn.groups.includes('lines') && hiddenOn.row?.hidden === 'true' && lockedOn.groups.locked?.includes('lines') && !lockedOn.groups.hidden?.includes('lines') && lockedOn.row?.locked === 'true',
    "the palette's eye hides a group and its lock locks it, as the Layers window's do, and they show it", { hiddenOn, lockedOn })
  await gm.evaluate(async () => { await canvas.pczm.setGroup('symbols', 'locked', true) })
  await gm.waitForTimeout(scaled(500))
  const elsewhere = rowOf(await paletteLayers(gm), 'symbols')
  await gm.evaluate(async () => { await canvas.pczm.setGroup('symbols', 'locked', false) })
  await gm.waitForTimeout(scaled(400))
  p.check(elsewhere?.locked === 'true', 'a group locked elsewhere shows locked in the palette', elsewhere)
  await gm.locator('#pczm-palette [data-tool="pczmLayers"]').first().click()
  await gm.waitForTimeout(scaled(600))
  const closedAgain = await paletteLayers(gm)
  const backHeight = await paletteHeight(gm)
  p.check(!closedAgain.shown && Math.abs(backHeight - shortHeight) <= 2 && (await pressed(gm, 'pczmLayers')) === 'false' && !(await layersWindow(gm)),
    'Layers again closes them: the palette is as tall as before and the button unpressed', { closedAgain: closedAgain.shown, shortHeight, backHeight })
  // Open again, to see it kept after the reload below.
  await gm.locator('#pczm-palette [data-tool="pczmLayers"]').first().click()
  await gm.waitForTimeout(scaled(500))

  // Another layer, and back.
  await gm.evaluate(() => ui.controls.activate({ control: 'tokens' }))
  await gm.waitForTimeout(scaled(600))
  const away = { palette: await visible(gm), column: await toolsColumnShown(gm) }
  await gm.evaluate(() => ui.controls.activate({ control: 'pczm' }))
  await until(gm, () => !!document.querySelector('#pczm-palette'))
  await gm.waitForTimeout(scaled(400))
  p.check(!away.palette && away.column && await visible(gm), 'on another layer the palette goes and the tools column is back; on Point Crawl and Zone Maps it returns', away)

  // Dragged by its header; kept after a reload.
  const header = gm.locator('#pczm-palette .window-header').first()
  const box = await header.boundingBox()
  await gm.mouse.move(box.x + 30, box.y + box.height / 2)
  await gm.mouse.down()
  await gm.mouse.move(box.x + 230, box.y + box.height / 2 + 150, { steps: 12 })
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(800))
  const moved = await gm.evaluate(() => { const r = document.querySelector('#pczm-palette').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top) } })
  await reload(gm)
  await viewScene(gm, sceneId)
  await tool(gm, 'selectObject')
  await until(gm, () => !!document.querySelector('#pczm-palette'), null, { timeout: 15000 })
  await gm.waitForTimeout(scaled(600))
  const kept = await gm.evaluate(() => { const r = document.querySelector('#pczm-palette').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top) } })
  p.check(Math.abs(moved.left - box.x - 200) < 40 && Math.abs(kept.left - moved.left) <= 4 && Math.abs(kept.top - moved.top) <= 4,
    'dragged by its header, the palette stays where it was put after a reload', { box: { x: Math.round(box.x), y: Math.round(box.y) }, moved, kept })
  const keptOpen = await paletteLayers(gm)
  p.check(keptOpen.shown && (await pressed(gm, 'pczmLayers')) === 'true', "the palette's layers, left open, are open after a reload", keptOpen.shown)
  await gm.locator('#pczm-palette [data-tool="pczmLayers"]').first().click()
  await gm.waitForTimeout(scaled(500))

  // Escape leaves the palette open, and reaches the layer: a zone being drawn corner by corner is dropped
  // (unfinished, so no name is asked).
  await tool(gm, 'drawZone')
  await clickAt(gm, { x: 1200, y: 900 })
  await clickAt(gm, { x: 1500, y: 900 })
  const drafting = await gm.evaluate(() => !!canvas.pczm.tools.drawZone?.drafting)
  await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(600))
  const esc = {
    drafting,
    dropped: await gm.evaluate(() => !canvas.pczm.tools.drawZone?.drafting),
    palette: await visible(gm),
    setting: await gm.evaluate(() => game.settings.get('point-crawl-and-zone-maps', 'floatingPalette')),
    menu: await gm.evaluate(() => !!ui.menu?.rendered)
  }
  if (esc.menu) await gm.keyboard.press('Escape')
  p.check(esc.drafting && esc.dropped && esc.palette && esc.setting === true && !esc.menu,
    'Escape leaves the palette open and drops a zone being drawn corner by corner', esc)
  await tool(gm, 'selectObject')
  if (!esc.palette || esc.setting !== true) {
    await setPalette(gm, true)
    await until(gm, () => !!document.querySelector('#pczm-palette'))
  }

  // Closing it turns it off.
  await gm.locator('#pczm-palette [data-action="close"]').first().click()
  await gm.waitForTimeout(scaled(600))
  const off = await gm.evaluate(() => game.settings.get('point-crawl-and-zone-maps', 'floatingPalette'))
  p.check(off === false && !(await visible(gm)) && await toolsColumnShown(gm), "closing the palette turns the setting off and brings the tools column back", off)

  // With the palette off, the left bar's Layers opens the Layers window; the palette's layers close it.
  await gm.locator('#scene-controls [data-tool="pczmLayers"]').first().click().catch(() => {})
  const barWindow = await until(gm, () => !!document.querySelector('#pczm-layers'), null, { timeout: 8000 }).catch(() => false)
  await setPalette(gm, true)
  await until(gm, () => !!document.querySelector('#pczm-palette'))
  await gm.waitForTimeout(scaled(400))
  await gm.locator('#pczm-palette [data-tool="pczmLayers"]').first().click()
  await gm.waitForTimeout(scaled(700))
  const swapped = { inPalette: (await paletteLayers(gm)).shown, window: await layersWindow(gm) }
  p.check(!!barWindow && swapped.inPalette && !swapped.window,
    "with the palette off, the left bar's Layers opens the Layers window; opening the palette's layers closes it", { barWindow: !!barWindow, ...swapped })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
