#!/usr/bin/env node
// dev:export: export the map as PNG, WebP or PDF. The Point Crawl and Zone Maps controls have an Export map button;
// its window takes the whole scene or a dragged area, a format, a size (1×, 2×, 4×), a background, and
// whether hidden objects go in. The image is drawn afresh, without the selection.
// - A whole-scene PNG has the scene's size; a dragged area's has the area's; 2× doubles both sides.
// - A red line's pixels are red where the line is (selected or not).
// - A hidden symbol is left out unless asked for. A white background leaves no transparent pixel.
// - WebP is WebP. The window's Export downloads the file; PDF opens the image for the print dialog.
// - No texture is left behind by an export. Its errors are translated (an empty area: nothing to export).
// - While an export waits for sharp symbol art, a symbol on the map can still be measured and clicked.
// - An export on the scene's background keeps its lines when the map is redrawn while the picture loads.
// - An area picked on one Scene is not the export's area on another; a pick under way ends when the
//   Gamemaster leaves the layer; a pick started from another layer switches to the map layer.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, scaled, sweep, tool, until } from './lib.mjs'

const p = probe('dev:export', { watchdogMs: 360000 })

/** Export through the API and read the image back: its type, size, and pixels at image points. */
const exported = (page, opts, points = []) => page.evaluate(async ({ opts, points }) => {
  const sr = canvas.dimensions.sceneRect
  const o = { ...opts }
  if (o.rect) o.rect = { x: sr.x + o.rect.x, y: sr.y + o.rect.y, width: o.rect.width, height: o.rect.height }
  const blob = await game.modules.get('point-crawl-and-zone-maps').api.exportImage(o)
  const bmp = await createImageBitmap(blob)
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const ctx = c.getContext('2d')
  ctx.drawImage(bmp, 0, 0)
  const all = ctx.getImageData(0, 0, bmp.width, bmp.height).data
  let transparent = 0
  for (let i = 3; i < all.length; i += 4) if (all[i] < 255) transparent++
  const at = points.map(([x, y]) => {
    const d = ctx.getImageData(Math.max(0, x - 3), Math.max(0, y - 3), 7, 7).data
    let best = [0, 0, 0, 0]
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > best[3]) best = [d[i], d[i + 1], d[i + 2], d[i + 3]]
    return best
  })
  return { type: blob.type, width: bmp.width, height: bmp.height, transparent, at, scene: [sr.width, sr.height] }
}, { opts, points })
const isRed = (px) => px && px[3] > 200 && px[0] > 140 && px[1] < 80 && px[2] < 80

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await probeScene(p, gm, 'export')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  // Map points are given from the scene's top-left corner.
  const ids = await gm.evaluate(async () => {
    const sr = canvas.dimensions.sceneRect
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [line, sym] = await api.add([
      api.line({ from: [sr.x + 200, sr.y + 300], to: [sr.x + 800, sr.y + 300], style: 'major', size: 3, color: '#d01010' }),
      api.symbol({ x: sr.x + 1000, y: sr.y + 300, symbol: 'major-settlement', size: 2, revealed: false })
    ])
    return { line, sym }
  })
  await tool(gm, 'selectObject')
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), ids.sym)
  await gm.evaluate((id) => { const L = canvas.pczm; L.setSelection(L.objects.find(o => o.id === id)) }, ids.line)

  // The whole scene, 1×.
  const whole = await exported(gm, {}, [[500, 300], [1000, 300]])
  p.check(whole.type === 'image/png' && whole.width === whole.scene[0] && whole.height === whole.scene[1],
    'a whole-scene PNG has the scene\'s size', { type: whole.type, size: [whole.width, whole.height], scene: whole.scene })
  p.check(isRed(whole.at[0]), 'the selected red line is drawn red where it is (not in the selection color)', whole.at[0])
  p.check(whole.at[1][3] < 30, 'the hidden symbol is left out', whole.at[1])

  // 2×, and hidden objects asked for.
  const double = await exported(gm, { scale: 2, hidden: true }, [[1000, 600], [2000, 600]])
  p.check(double.width === whole.width * 2 && double.height === whole.height * 2 && isRed(double.at[0]),
    '2× doubles both sides, the line where it should be', { size: [double.width, double.height], px: double.at[0] })
  p.check(double.at[1][3] > 200, 'with hidden objects asked for, the hidden symbol is drawn', double.at[1])

  // An area, on white.
  const part = await exported(gm, { rect: { x: 100, y: 200, width: 600, height: 300 }, background: 'white' }, [[400, 100]])
  p.check(part.width === 600 && part.height === 300 && isRed(part.at[0]) && part.transparent === 0,
    'an area exports at its size, the line in it, on white with no transparent pixel', { size: [part.width, part.height], px: part.at[0], transparent: part.transparent })

  const webp = await exported(gm, { type: 'image/webp', rect: { x: 0, y: 0, width: 400, height: 400 } })
  p.check(webp.type === 'image/webp', 'WebP is WebP', webp.type)

  // No texture left behind (the second of two identical exports).
  const leak = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const count = () => canvas.app.renderer.texture.managedTextures.length
    await api.exportImage({ scale: 2 })
    const before = count()
    await api.exportImage({ scale: 2 })
    await api.exportImage({ scale: 2 })
    return { before, after: count() }
  })
  p.check(leak.after <= leak.before, 'exports leave no texture behind', leak)

  // An empty area: the error is a translated string.
  const empty = await gm.evaluate(async () => {
    try { await game.modules.get('point-crawl-and-zone-maps').api.exportImage({ rect: { x: 0, y: 0, width: 0, height: 0 } }); return null } catch (err) { return String(err?.message ?? err) }
  })
  const emptyKey = await gm.evaluate(() => game.i18n.has('pczm.export.nothing') ? game.i18n.localize('pczm.export.nothing') : null)
  p.check(!!emptyKey && empty === emptyKey, "an empty area's error is a translated string", { empty, emptyKey })

  // While an export waits for sharp symbol art, a hover, a click, a snap or a resize reads a symbol's
  // size. A stand-in among the sharp art stays unloaded until released, which holds the export in its
  // wait; hidden objects are asked for, so the hidden symbol is in the export's drawing too.
  const waiting = await gm.evaluate(async ({ id, ms }) => {
    const L = canvas.pczm
    const sym = L.objects.find(o => o.id === id)
    const key = 'pczm-probe:held:2'
    let loaded = false
    L.renderer.sharpTextures.set(key, { icon: { baseTexture: { get valid () { return loaded } } }, footprint: undefined })
    try {
      let settled = false
      const exporting = game.modules.get('point-crawl-and-zone-maps').api.exportImage({ hidden: true })
      exporting.then(() => { settled = true }, () => { settled = true })
      await new Promise(resolve => setTimeout(resolve, ms))
      const seen = { held: !settled }
      try {
        seen.destroyed = !!sym.sprite?.destroyed
        seen.size = [sym.sprite.width, sym.sprite.height]
        seen.hit = sym.testSelection(sym.point.point)
      } catch (err) {
        seen.error = `${err?.name}: ${err?.message}`
      }
      loaded = true
      await exporting
      return seen
    } finally {
      loaded = true
      L.renderer.sharpTextures.delete(key)
    }
  }, { id: ids.sym, ms: scaled(100) })
  p.check(waiting.held && !waiting.error && !waiting.destroyed && waiting.size?.[0] > 0 && waiting.hit === true,
    'while an export waits for sharp symbol art, a symbol on the map can still be measured and clicked', waiting)

  // An export on the scene's background, and the map redrawn while the picture loads (as another user's
  // save or art arriving does). The probe Scene has no background: a stand-in is named, core's texture
  // loader holds its load until the redraw is done, then hands back a white texture.
  const behind = await gm.evaluate(async ({ ms }) => {
    const L = canvas.pczm
    const loader = foundry.canvas.TextureLoader.loader
    const own = Object.getPrototypeOf(loader).loadTexture
    const src = 'probe-held-background.webp'
    let asked = false
    let release
    const gate = new Promise(resolve => { release = resolve })
    loader.loadTexture = async function (s) {
      if (s !== src) return own.call(this, s)
      asked = true
      await gate
      return PIXI.Texture.WHITE.baseTexture
    }
    Object.defineProperty(L.exporter, 'sceneBackground', { configurable: true, get: () => src })
    try {
      const exporting = game.modules.get('point-crawl-and-zone-maps').api.exportImage({ background: 'scene' })
      const end = Date.now() + ms
      while (!asked && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 20))
      L.redraw()
      release()
      const blob = await exporting
      const bmp = await createImageBitmap(blob)
      const c = new OffscreenCanvas(bmp.width, bmp.height)
      const ctx = c.getContext('2d')
      ctx.drawImage(bmp, 0, 0)
      // The red line crosses the image's point (500, 300): its red pixels around it.
      const d = ctx.getImageData(495, 295, 11, 11).data
      let red = 0
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] > 140 && d[i + 1] < 80 && d[i + 2] < 80) red++
      return { asked, red, background: [...ctx.getImageData(100, 1000, 1, 1).data] }
    } finally {
      release()
      delete loader.loadTexture
      delete L.exporter.sceneBackground
    }
  }, { ms: scaled(12000) })
  p.check(behind.asked && behind.red > 0,
    "an export on the scene's background keeps its lines when the map is redrawn while the picture loads", behind)

  // The window: a dragged area, then Export downloads a PNG.
  const button = gm.locator('#scene-controls [data-tool="pczmExport"]').first()
  const has = await button.count()
  if (has) await button.click()
  await gm.locator('#pczm-export').first().waitFor({ timeout: scaled(10000) }).catch(() => {})
  const opened = (await gm.locator('#pczm-export').count()) > 0
  p.check(has > 0 && opened, 'the Point Crawl and Zone Maps controls have an Export map button that opens its window')
  if (!opened) throw new Error('no Export map window')
  await p.shot(gm, 'window')
  await gm.locator('#pczm-export [data-action="pick"]').first().click()
  await gm.waitForTimeout(scaled(600))
  const sr = await gm.evaluate(() => { const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y } })
  await dragThrough(gm, [{ x: sr.x + 150, y: sr.y + 150 }, { x: sr.x + 500, y: sr.y + 300 }, { x: sr.x + 850, y: sr.y + 450 }])
  await gm.waitForTimeout(scaled(800))
  const picked = await gm.evaluate(() => ({
    checked: document.querySelector('#pczm-export input[name="area"][value="picked"]')?.checked,
    pixels: document.querySelector('#pczm-export .pczm-export-pixels')?.textContent?.trim()
  }))
  p.check(picked.checked && /700\D+300/.test(picked.pixels ?? ''), 'dragging an area picks it: the window shows its size', picked)
  // The download is a link clicked for the file: watch the link (and any error the window shows).
  await gm.evaluate(() => {
    window.__downloads = []
    window.__errors = []
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) window.__downloads.push({ name: this.download, href: this.href.slice(0, 5) })
      return click.call(this)
    }
    const error = ui.notifications.error.bind(ui.notifications)
    ui.notifications.error = (msg, ...rest) => { window.__errors.push(String(msg)); return error(msg, ...rest) }
  })
  await gm.locator('#pczm-export [data-action="export"]').first().click()
  const got = await until(gm, () => window.__downloads.length || window.__errors.length ? { downloads: window.__downloads, errors: window.__errors } : null, null, { timeout: 20000 })
  p.check(!!got && got.downloads.length === 1 && /\.png$/.test(got.downloads[0].name) && got.downloads[0].href === 'blob:',
    'Export downloads a PNG named after the scene', got)

  // PDF: the image in a window for the print dialog.
  await gm.evaluate(() => {
    window.__printDoc = document.implementation.createHTMLDocument('print')
    window.open = () => ({ document: window.__printDoc, print: () => {}, addEventListener: () => {} })
  })
  await gm.locator('#pczm-export select[name="format"]').first().selectOption('pdf')
  await gm.waitForTimeout(scaled(600))
  await gm.locator('#pczm-export [data-action="export"]').first().click()
  const pdf = await until(gm, () => {
    const d = window.__printDoc
    const img = d?.querySelector('img')
    return img && { src: img.src.slice(0, 5), page: /@page/.test(d.querySelector('style')?.textContent ?? '') }
  })
  p.check(!!pdf && pdf.src === 'blob:' && pdf.page, 'PDF opens the image alone on a page, for the print dialog', pdf)

  // Another Scene, the window still open: the area picked on the first is not this one's.
  const otherId = await gm.evaluate(async (name) => (await foundry.documents.Scene.create({
    name, width: 4000, height: 2500, padding: 0, grid: { type: 0 }, navigation: false, ownership: { default: 2 }
  })).id, `${PROBE_TAG} export other`)
  p.cleanup(() => gm.evaluate(async (id) => { await game.scenes.get(id)?.delete() }, otherId))
  // Viewed directly: lib's viewScene closes every window, this one included.
  await gm.evaluate(async (id) => { await game.scenes.get(id).view() }, otherId)
  await until(gm, (id) => canvas.ready && canvas.scene?.id === id, otherId, { timeout: 60000 })
  await tool(gm, 'selectObject')
  await gm.waitForTimeout(scaled(800))
  const other = await gm.evaluate(() => {
    const app = foundry.applications.instances.get('pczm-export')
    const r = app?.area
    return {
      open: !!app?.rendered,
      area: r && { width: r.width, height: r.height },
      picked: document.querySelector('#pczm-export input[name="area"][value="picked"]')?.checked ?? null,
      pixels: document.querySelector('#pczm-export .pczm-export-pixels')?.textContent?.trim()
    }
  })
  p.check(other.open && other.area?.width === 4000 && other.area?.height === 2500 && !other.picked && /4000\D+2500/.test(other.pixels ?? ''),
    'on another Scene the export is of that whole Scene, not the area picked on the first', other)

  // A pick under way ends when the Gamemaster leaves the layer, and the window comes back.
  await gm.locator('#pczm-export [data-action="pick"]').first().click()
  await gm.waitForTimeout(scaled(600))
  const picking = await gm.evaluate(() => !!canvas.pczm.capture)
  await gm.evaluate(() => ui.controls.activate({ control: 'tokens' }))
  await gm.waitForTimeout(scaled(800))
  const left = await gm.evaluate(() => ({
    capture: !!canvas.pczm.capture,
    minimized: !!foundry.applications.instances.get('pczm-export')?.minimized
  }))
  p.check(picking && !left.capture && !left.minimized, 'leaving the layer ends a pick under way, and the window comes back', { picking, ...left })

  // A pick started from another layer (Tokens, from the step above): the map layer becomes the active
  // one, so the drag reaches the pick.
  await gm.locator('#pczm-export [data-action="pick"]').first().click()
  await gm.waitForTimeout(scaled(600))
  const switched = await gm.evaluate(() => ({ active: canvas.pczm.active, capture: !!canvas.pczm.capture }))
  const otherRect = await gm.evaluate(() => { const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y } })
  await dragThrough(gm, [{ x: otherRect.x + 150, y: otherRect.y + 150 }, { x: otherRect.x + 500, y: otherRect.y + 300 }, { x: otherRect.x + 850, y: otherRect.y + 450 }])
  await gm.waitForTimeout(scaled(800))
  const fromOther = await gm.evaluate(() => ({
    capture: !!canvas.pczm.capture,
    minimized: !!foundry.applications.instances.get('pczm-export')?.minimized,
    picked: document.querySelector('#pczm-export input[name="area"][value="picked"]')?.checked ?? null,
    pixels: document.querySelector('#pczm-export .pczm-export-pixels')?.textContent?.trim()
  }))
  p.check(switched.active && switched.capture && !fromOther.capture && !fromOther.minimized && fromOther.picked && /700\D+300/.test(fromOther.pixels ?? ''),
    'a pick started from another layer switches to the map layer, and the drag picks the area', { ...switched, ...fromOther })
  // A pick left waiting (the drag missed it) is ended, so the window comes back before the cleanups.
  await gm.evaluate(() => canvas.pczm.capture?.cancel())
  await gm.waitForTimeout(scaled(400))

  // Escape during a pick cancels the pick, and the window comes back: core's Escape closes every framed
  // window first, and it closed this one with the pick.
  await gm.locator('#pczm-export [data-action="pick"]').first().click()
  await gm.waitForTimeout(scaled(600))
  const pickingEsc = await gm.evaluate(() => ({ capture: !!canvas.pczm.capture, minimized: !!foundry.applications.instances.get('pczm-export')?.minimized }))
  await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(900))
  const escaped = await gm.evaluate(() => {
    const app = foundry.applications.instances.get('pczm-export')
    return { capture: !!canvas.pczm.capture, open: !!app?.rendered, minimized: !!app?.minimized, mainMenu: !!document.querySelector('#menu') }
  })
  p.check(pickingEsc.capture && pickingEsc.minimized && !escaped.capture && escaped.open && !escaped.minimized && !escaped.mainMenu,
    'Escape during a pick cancels the pick, and the window comes back', { ...pickingEsc, ...escaped })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
