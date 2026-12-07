#!/usr/bin/env node
// dev:lifecycle: the layer across activation, redraws and input, the fixes of Foundry review #1 held
// as regression checks:
// - the stage keeps one set of Point Crawl and Zone Maps listeners however often the layer is switched;
// - GPU framebuffers stay flat across select clicks and canvas redraws;
// - a tool's option bar goes when the layer is left;
// - Point Crawl and Zone Maps is the layer a canvas redraw restores, and still draws afterwards;
// - the "adjusting linked points" button flips the setting and shows it;
// - the N key flips it on the Point Crawl and Zone Maps layer only;
// - a double-click on empty canvas raises no error;
// - the zone tool, before its option bar's template has loaded, selects an area by its edge without an
//   error, and the click ends the press, so the next move with no button held is no drag.
import { at, clickAt, probe, probeScene, scaled, sweep, tool, until } from './lib.mjs'

const p = probe('dev:lifecycle', { watchdogMs: 300000 })
const framebuffers = (page) => page.evaluate(() => canvas.app.renderer.framebuffer.managedFramebuffers.length)
const redrawCanvas = async (page) => {
  await page.evaluate(async () => { await canvas.draw() })
  await until(page, () => canvas.ready, null, { timeout: 30000 })
  await page.waitForTimeout(500)
}

try {
  const page = await p.gmPage()
  await sweep(page)
  await probeScene(p, page, 'lifecycle')
  await tool(page, 'drawSymbol')
  await clickAt(page, await at(page, 0.3, 0.3))
  p.check(await page.evaluate(() => canvas.pczm.objects.length === 1), 'a symbol to redraw')

  // Listeners: Tokens <-> Point Crawl and Zone Maps five times.
  await tool(page, 'selectObject')
  const lc0 = await page.evaluate(() => canvas.stage.listenerCount('pointermove'))
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => ui.controls.activate({ control: 'tokens' }))
    await page.waitForTimeout(200)
    await tool(page, 'selectObject')
  }
  const lc1 = await page.evaluate(() => canvas.stage.listenerCount('pointermove'))
  p.check(lc0 >= 1 && lc1 === lc0, 'the stage has the same pointermove listeners after five layer switches', `${lc0} -> ${lc1}`)

  // GPU memory: ten select clicks on empty canvas each redraw the map in high quality.
  const empty = await at(page, 0.7, 0.7)
  await clickAt(page, empty)
  const f0 = await framebuffers(page)
  for (let i = 0; i < 10; i++) await clickAt(page, { x: empty.x + i, y: empty.y })
  const f1 = await framebuffers(page)
  p.check(f1 - f0 <= 1, 'framebuffers stay flat over ten select clicks', `${f0} -> ${f1}`)

  // The option bar.
  await tool(page, 'drawLine')
  const bars0 = await until(page, () => document.querySelectorAll('#ui-top .pczm-tool-ui').length || null, null, { timeout: 5000 })
  await page.evaluate(() => ui.controls.activate({ control: 'tokens' }))
  await page.waitForTimeout(500)
  const bars1 = await page.evaluate(() => document.querySelectorAll('#ui-top .pczm-tool-ui').length)
  p.check(bars0 === 1 && bars1 === 0, "the line tool's option bar shows, and goes when the layer is left", `${bars0} -> ${bars1}`)

  // A canvas redraw restores Point Crawl and Zone Maps, with working input.
  await tool(page, 'selectObject')
  await redrawCanvas(page)
  const restored = await page.evaluate(() => ({ layer: canvas.activeLayer?.constructor?.name, control: ui.controls.control?.name }))
  p.check(restored.layer === 'MapLayer' && restored.control === 'pczm', 'after canvas.draw() Point Crawl and Zone Maps is still the active layer', restored)
  const lc2 = await page.evaluate(() => canvas.stage.listenerCount('pointermove'))
  p.check(lc2 >= 1, 'the restored layer has its stage listeners back', lc2)
  await tool(page, 'drawSymbol')
  await clickAt(page, await at(page, 0.4, 0.3))
  p.check(await page.evaluate(() => canvas.pczm.objects.length === 2), 'the restored layer draws: a click places a second symbol')

  const fa = await framebuffers(page)
  for (let i = 0; i < 3; i++) await redrawCanvas(page)
  const fb = await framebuffers(page)
  p.check(fb - fa <= 2, 'framebuffers stay flat over three canvas redraws', `${fa} -> ${fb}`)

  // The linked-points button.
  await tool(page, 'selectObject')
  const t0 = await page.evaluate(() => canvas.pczm.adjustLinked)
  const seen = []
  for (let i = 0; i < 2; i++) {
    await page.locator('#scene-controls [data-tool="adjustLinked"]').first().click()
    await page.waitForTimeout(300)
    seen.push(await page.evaluate(() => ({ value: canvas.pczm.adjustLinked, button: ui.controls.tools?.adjustLinked?.active })))
  }
  p.check(t0 === true && seen[0].value === false && seen[0].button === false && seen[1].value === true && seen[1].button === true,
    'the "adjusting linked points" button turns the setting off and on, and shows it', { start: t0, seen })

  // The N key, off the layer and on it.
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.evaluate(() => ui.controls.activate({ control: 'tokens' }))
  await page.waitForTimeout(300)
  await page.keyboard.press('n')
  await page.waitForTimeout(300)
  const nTokens = await page.evaluate(() => canvas.pczm.adjustLinked)
  p.check(nTokens === true, 'N on the Tokens layer leaves the setting alone', nTokens)
  await tool(page, 'selectObject')
  await page.keyboard.press('n')
  await page.waitForTimeout(300)
  const nLinked = await page.evaluate(() => ({ value: canvas.pczm.adjustLinked, button: ui.controls.tools?.adjustLinked?.active }))
  p.check(nLinked.value === false && nLinked.button === false, 'N on the Point Crawl and Zone Maps layer turns it off, and the button shows it', nLinked)
  await page.keyboard.press('n')
  await page.waitForTimeout(scaled(300))

  // A double-click on empty canvas.
  const e0 = p.errors.length
  await clickAt(page, await at(page, 0.8, 0.2), { clicks: 2 })
  await page.waitForTimeout(scaled(500))
  p.check(p.errors.length === e0, 'a double-click on empty canvas raises no error', p.errors.slice(e0))

  // The zone tool's first activation in a session, while its option bar's template still loads. Once
  // the bar is up, the loaded template is taken away to hold the tool in that state. The area is built
  // through the API, and the zone tool picks it as it picks a zone (a zone is an area).
  const edge = await page.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const r = canvas.dimensions.sceneRect
    const x0 = Math.round(r.x + r.width * 0.55), y0 = Math.round(r.y + r.height * 0.55)
    const x1 = Math.round(r.x + r.width * 0.75), y1 = Math.round(r.y + r.height * 0.85)
    const [id] = await api.add(api.area({ points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }))
    return { id, x: Math.round((x0 + x1) / 2), y: y0 }
  })
  await tool(page, 'drawZone')
  const barUp = await until(page, () => !!canvas.pczm.tools.drawZone.optionsTemplate && !!document.querySelector('#ui-top .pczm-tool-ui'), null, { timeout: 5000 })
  await page.evaluate(() => {
    const t = canvas.pczm.tools.drawZone
    window.__pczmTemplate = t.optionsTemplate
    t.optionsTemplate = undefined
  })
  const e1 = p.errors.length
  await clickAt(page, { x: edge.x, y: edge.y })
  const c = await page.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), { x: edge.x, y: edge.y })
  await page.mouse.move(c.x + 30, c.y + 40, { steps: 6 })
  await page.mouse.move(c.x + 60, c.y + 80, { steps: 6 })
  await page.waitForTimeout(scaled(300))
  const pressed = await page.evaluate(() => ({
    selected: canvas.pczm.selection.map(o => o.id),
    press: !!canvas.pczm.interactionData,
    dragging: !!canvas.pczm.interactionData?.isDragging
  }))
  p.check(!!barUp && pressed.selected.join() === edge.id && !pressed.press && !pressed.dragging && p.errors.length === e1,
    "the zone tool, its option bar's template not loaded yet, selects an area by its edge without an error, and a move after the click is no drag",
    { barUp, pressed, area: edge.id, errors: p.errors.slice(e1, e1 + 2) })
  await page.evaluate(() => {
    const t = canvas.pczm.tools.drawZone
    t.optionsTemplate ??= window.__pczmTemplate
  })
} catch (err) {
  await p.threw(err)
}
await p.finish()
