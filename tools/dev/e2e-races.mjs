#!/usr/bin/env node
// dev:races: an edit that lands while the map is not in a state to diff against must never save the
// map away (review #1 of 2026-12-02, findings 1 and 3).
// - The same Scene drawn again (a theme, a level, another module's canvas.draw): between the layer's
//   tear-down and its reload the layer holds no objects. A zone's name box confirmed then, the scene
//   settings saved then, or an API edit then, must not delete the saved objects.
// - An export with hidden objects asked for draws them as if revealed. A save made while the export is
//   still running (an edit through the API, another window) must save them still hidden.
// - This client's own saves answered only after the same Scene, drawn again, was read: the layer's
//   saves made before the redraw, and an API edit made while the map was not loaded (saved straight
//   to the Scene), are each taken in by the canvas once answered. But not over a newer save of the
//   same object made since: the canvas keeps the newer one, as the Scene does. Nor when such a save is
//   answered during a drag, and so taken in after the drop, which saved the same object again.
import { dragThrough, moduleWarnings, probe, probeScene, scaled, sweep, tool, until } from './lib.mjs'

const p = probe('dev:races', { watchdogMs: 300000 })
const API = "game.modules.get('point-crawl-and-zone-maps').api"

const savedIds = (page) => page.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).map(o => o.id).sort())
const savedOf = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, id)

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await probeScene(p, gm, 'races')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })

  // A map of four objects, one of them hidden.
  const ids = await gm.evaluate(async (api) => {
    const a = eval(api)
    const sr = canvas.dimensions.sceneRect
    const [line, sym, hidden, zone] = await a.add([
      a.line({ from: [sr.x + 200, sr.y + 300], to: [sr.x + 800, sr.y + 300] }),
      a.symbol({ x: sr.x + 1000, y: sr.y + 300, symbol: 'major-settlement' }),
      a.symbol({ x: sr.x + 1400, y: sr.y + 300, symbol: 'major-settlement', revealed: false }),
      a.zone({ points: [[sr.x + 200, sr.y + 900], [sr.x + 900, sr.y + 900], [sr.x + 900, sr.y + 1500], [sr.x + 200, sr.y + 1500]], name: 'Yard' })
    ])
    return { line, sym, hidden, zone }
  }, API)
  await until(gm, (n) => canvas.pczm.objects.length >= n, 4)
  const before = await savedIds(gm)
  p.check(before.length === 4, 'the map starts with four saved objects', before)

  // 1. The same Scene drawn again, held between the layer's tear-down and its reload.
  await tool(gm, 'drawZone')
  await dragThrough(gm, [{ x: 1300, y: 900 }, { x: 1600, y: 1100 }, { x: 1900, y: 1300 }])
  await gm.waitForSelector('textarea.pczm-text-content', { timeout: scaled(10000) })
  await gm.fill('textarea.pczm-text-content', 'Mid-redraw')
  const held = await gm.evaluate(() => {
    const layer = canvas.pczm
    window.__gate = null
    window.__release = null
    const loaded = layer._texturesLoaded.bind(layer)
    layer._texturesLoaded = async () => {
      await new Promise(resolve => { window.__release = resolve; window.__gate = true })
      delete layer._texturesLoaded
      return loaded()
    }
    window.__draw = canvas.draw()
    return true
  })
  const inGate = await until(gm, () => window.__gate === true && canvas.pczm.objects.length === 0, null, { timeout: 20000 })
  p.check(held && inGate, 'the redraw is held after the tear-down (the layer holds no objects)', inGate)

  // The zone's name confirmed now, the scene settings saved now, an API edit now.
  await gm.keyboard.press('Enter')
  await gm.waitForTimeout(scaled(800))
  await gm.evaluate(async () => { await canvas.pczm.dataChanged().catch(() => {}) })
  const apiErr = await gm.evaluate(async ({ api, sym }) => {
    try { await eval(api).update([{ id: sym, isRevealed: true }]); return null } catch (e) { return String(e?.message ?? e) }
  }, { api: API, sym: ids.sym })
  await gm.waitForTimeout(scaled(800))
  const during = await savedIds(gm)
  p.check(before.every(id => during.includes(id)), 'nothing saved during the held redraw deleted a saved object', { before, during })

  await gm.evaluate(async () => { window.__release?.(); await window.__draw })
  await until(gm, () => canvas.ready && !!canvas.pczm.objectContainer && canvas.pczm.objects.length > 0, null, { timeout: 30000 })
  await gm.waitForTimeout(scaled(600))
  const after = await gm.evaluate(() => ({
    shown: canvas.pczm.objects.map(o => o.id).sort(),
    saved: (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).map(o => o.id).sort()
  }))
  p.check(before.every(id => after.saved.includes(id) && after.shown.includes(id)),
    'after the redraw every object is still saved and drawn', { before, after, apiErr })
  // An edit refused for the redraw leaves no undo step that would delete the map.
  const undo = await gm.evaluate(() => canvas.pczm.undoHistory.map(e => e.changes.length))
  p.check(undo.every(n => n < 4), 'no undo step names the whole map', undo)

  // 3. A save while an export with hidden objects is running, on objects of its own (part 1 may
  // have lost the others).
  await tool(gm, 'selectObject')
  const raced = await gm.evaluate(async ({ api }) => {
    const a = eval(api)
    const layer = canvas.pczm
    const sr = canvas.dimensions.sceneRect
    const [line, hidden] = await a.add([
      a.line({ from: [sr.x + 200, sr.y + 1700], to: [sr.x + 800, sr.y + 1700] }),
      a.symbol({ x: sr.x + 1400, y: sr.y + 1700, symbol: 'major-settlement', revealed: false })
    ])
    const t1 = Date.now()
    while (!layer.objects.find(o => o.id === hidden) && Date.now() - t1 < 10000) await new Promise(r => setTimeout(r, 50))
    // Hold the export at its last await, the image file being made, while it is still drawn as asked.
    const toBlob = HTMLCanvasElement.prototype.toBlob
    let release
    const gate = new Promise(resolve => { release = resolve })
    let reached = false
    HTMLCanvasElement.prototype.toBlob = function (...args) { reached = true; gate.then(() => toBlob.apply(this, args)) }
    try {
      const exporting = layer.exportImage({ hidden: true })
      const t0 = Date.now()
      while (!reached && Date.now() - t0 < 15000) await new Promise(r => setTimeout(r, 50))
      // During the export: an edit of another object, saved through the layer.
      await a.update([{ id: line, color: '#20a020' }])
      const whileExporting = layer.constructor.readFlag(canvas.scene).objects.find(o => o.id === hidden)?.isRevealed
      release()
      await exporting.catch(() => {})
      return { hidden, reached, whileExporting, drawnRevealed: layer.objects.find(o => o.id === hidden)?.isRevealed }
    } finally {
      HTMLCanvasElement.prototype.toBlob = toBlob
      release()
    }
  }, { api: API })
  await gm.waitForTimeout(scaled(800))
  const hiddenNow = await savedOf(gm, raced.hidden)
  p.check(raced.reached, 'the export was held mid-way', raced)
  p.check(hiddenNow?.isRevealed === false && raced.whileExporting === false,
    'a save during an export with hidden objects leaves the hidden symbol hidden', { raced, saved: hiddenNow?.isRevealed })
  p.check(raced.drawnRevealed === false, 'after the export the hidden symbol is still hidden on the canvas', raced)

  // 4. This client's own saves, answered only after the same Scene drawn again was read. Two saves of
  // the layer's made before the redraw (a symbol hidden, then the map's color), and an API edit made
  // while the redraw is held after the tear-down (the map is not loaded, so the API saves it straight
  // to the Scene). The saves sent are held until the redraw has read the Scene, then let go in the
  // order sent; the layer's second save waits in its queue behind the first.
  const late = await gm.evaluate(async ({ api }) => {
    const a = eval(api)
    const layer = canvas.pczm
    const L = layer.constructor
    const scene = canvas.scene
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
    const sr = canvas.dimensions.sceneRect
    const [first, second] = await a.add([
      a.symbol({ x: sr.x + 2000, y: sr.y + 1700, symbol: 'major-settlement' }),
      a.symbol({ x: sr.x + 2400, y: sr.y + 1700, symbol: 'major-settlement' })
    ])
    const color = layer.color === '#3060c0' ? '#c06030' : '#3060c0'
    const out = { first, second, color }
    const held = []
    const update = scene.update
    scene.update = function (data, options) {
      if (!Object.keys(data ?? {}).some(k => k.startsWith('flags.point-crawl-and-zone-maps'))) return update.call(this, data, options)
      return new Promise((resolve, reject) => { held.push(() => update.call(this, data, options).then(resolve, reject)) })
    }
    let releaseDraw = null
    let apiDone = null
    try {
      layer.objects.find(o => o.id === first).isRevealed = false
      layer.redraw()
      layer.registerHistory()
      layer.color = color
      layer.redraw()
      layer.dataChanged()
      const loaded = layer._texturesLoaded.bind(layer)
      layer._texturesLoaded = async () => {
        await new Promise(resolve => { releaseDraw = resolve })
        delete layer._texturesLoaded
        return loaded()
      }
      const drawing = canvas.draw(scene)
      const t0 = Date.now()
      while (!releaseDraw && Date.now() - t0 < 20000) await sleep(50)
      out.loadedInGate = layer.loaded
      apiDone = a.update([{ id: second, isRevealed: false }]).then(() => null, e => String(e?.message ?? e))
      const t1 = Date.now()
      while (held.length < 2 && Date.now() - t1 < 10000) await sleep(50)
      out.held = held.length
      releaseDraw()
      await drawing
      out.read = { first: layer.objects.find(o => o.id === first)?.isRevealed, color: layer.color }
    } finally {
      delete scene.update
      if (releaseDraw) releaseDraw()
      else delete layer._texturesLoaded
      for (const go of held.splice(0)) go()
    }
    out.apiErr = await apiDone
    // When the Scene holds a save, the updateScene hooks for it have already run.
    const savedNow = () => {
      const f = L.readFlag(scene)
      const o = (id) => f?.objects?.find(x => x.id === id)?.isRevealed
      return { first: o(first), second: o(second), color: L.colorOf(f) }
    }
    const t2 = Date.now()
    out.saved = savedNow()
    while (!(out.saved.first === false && out.saved.second === false && out.saved.color === color) && Date.now() - t2 < 15000) {
      await sleep(50)
      out.saved = savedNow()
    }
    const o = (id) => layer.objects.find(x => x.id === id)?.isRevealed
    out.shown = { first: o(first), second: o(second), color: layer.color }
    return out
  }, { api: API })
  p.check(late.held === 2 && late.loadedInGate === false && late.read?.first === true && late.read?.color !== late.color,
    'the redraw read the Scene while the saves were still unanswered (the symbol still shown, the old color)', late)
  p.check(late.saved.first === false && late.shown.first === false,
    "a layer save answered after the same Scene was read again is taken in: the symbol it hid is hidden on the canvas", late)
  p.check(late.saved.color === late.color && late.shown.color === late.color,
    'a color saved before the redraw and answered after it is the color on the canvas', late)
  p.check(late.apiErr === null && late.saved.second === false && late.shown.second === false,
    'an API edit made while the map was not loaded, answered after the redraw read the Scene, is taken in: the symbol is hidden on the canvas', late)

  // 5. A save of this client's made before such a redraw (a symbol hidden), answered only after a newer
  // save of the same symbol made since the read (it grown), with one more save queued behind that (a
  // second symbol grown). The Scene ends with the newer symbol, and the canvas must too.
  const newer = await gm.evaluate(async ({ api }) => {
    const a = eval(api)
    const layer = canvas.pczm
    const L = layer.constructor
    const scene = canvas.scene
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
    const sr = canvas.dimensions.sceneRect
    const [x, y] = await a.add([
      a.symbol({ x: sr.x + 1200, y: sr.y + 1700, symbol: 'major-settlement' }),
      a.symbol({ x: sr.x + 1600, y: sr.y + 1700, symbol: 'major-settlement' })
    ])
    const out = { x, y }
    const held = []
    const update = scene.update
    scene.update = function (data, options) {
      if (!Object.keys(data ?? {}).some(k => k.startsWith('flags.point-crawl-and-zone-maps'))) return update.call(this, data, options)
      return new Promise((resolve, reject) => { held.push(() => update.call(this, data, options).then(resolve, reject)) })
    }
    let releaseDraw = null
    try {
      layer.objects.find(o => o.id === x).isRevealed = false
      layer.redraw()
      layer.registerHistory()
      const loaded = layer._texturesLoaded.bind(layer)
      layer._texturesLoaded = async () => {
        await new Promise(resolve => { releaseDraw = resolve })
        delete layer._texturesLoaded
        return loaded()
      }
      const drawing = canvas.draw(scene)
      const t0 = Date.now()
      while ((!releaseDraw || held.length < 1) && Date.now() - t0 < 20000) await sleep(50)
      out.held = held.length
      if (releaseDraw) releaseDraw()
      await drawing
      out.read = layer.objects.find(o => o.id === x)?.isRevealed
      layer.objects.find(o => o.id === x).size = 2
      layer.redraw()
      layer.registerHistory()
      layer.objects.find(o => o.id === y).size = 2
      layer.redraw()
      layer.registerHistory()
    } finally {
      delete scene.update
      if (releaseDraw) releaseDraw()
      else delete layer._texturesLoaded
      for (const go of held.splice(0)) go()
    }
    const savedNow = () => {
      const f = L.readFlag(scene)
      const o = f?.objects?.find(v => v.id === x)
      const q = f?.objects?.find(v => v.id === y)
      return { x: o ? { shown: o.isRevealed, size: o.size } : null, y: q ? { size: q.size } : null }
    }
    const t2 = Date.now()
    out.saved = savedNow()
    while (!(out.saved.x?.size === 2 && out.saved.y?.size === 2) && Date.now() - t2 < 15000) {
      await sleep(50)
      out.saved = savedNow()
    }
    await sleep(500)
    const o = layer.objects.find(v => v.id === x)
    out.shown = o ? { shown: o.isRevealed, size: o.size } : null
    return out
  }, { api: API })
  p.check(newer.held === 1 && newer.read === true, 'the redraw read the Scene while the older save was still unanswered (the symbol still shown)', newer)
  p.check(newer.saved.x?.shown === true && newer.saved.x?.size === 2 && newer.shown?.shown === true && newer.shown?.size === 2,
    'an older save of a symbol, answered after a newer save of it was sent, leaves the canvas showing the newer symbol, as the Scene does', newer)

  // 6. A save of this client's made before such a redraw (a symbol hidden), answered during a drag, and
  // so taken in only once the drag is dropped. The drop, as the adjust tool's, saves the same symbol
  // (it grown) without waiting for the save, then takes in the saves deferred during the drag; one
  // more save is queued behind (a second symbol grown). The deferred save is older than the drop's,
  // which the server puts over it: it must not put the symbol back on the canvas, at the drop or after.
  const dropped = await gm.evaluate(async ({ api }) => {
    const a = eval(api)
    const layer = canvas.pczm
    const L = layer.constructor
    const scene = canvas.scene
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
    const sr = canvas.dimensions.sceneRect
    const [x, y] = await a.add([
      a.symbol({ x: sr.x + 400, y: sr.y + 1700, symbol: 'major-settlement' }),
      a.symbol({ x: sr.x + 800, y: sr.y + 1700, symbol: 'major-settlement' })
    ])
    const out = { x, y }
    const held = []
    const update = scene.update
    scene.update = function (data, options) {
      if (!Object.keys(data ?? {}).some(k => k.startsWith('flags.point-crawl-and-zone-maps'))) return update.call(this, data, options)
      return new Promise((resolve, reject) => { held.push(() => update.call(this, data, options).then(resolve, reject)) })
    }
    const symbolOf = (id) => {
      const o = layer.objects.find(v => v.id === id)
      return o ? { shown: o.isRevealed, size: o.size } : null
    }
    let releaseDraw = null
    try {
      layer.objects.find(o => o.id === x).isRevealed = false
      layer.redraw()
      layer.registerHistory()
      const loaded = layer._texturesLoaded.bind(layer)
      layer._texturesLoaded = async () => {
        await new Promise(resolve => { releaseDraw = resolve })
        delete layer._texturesLoaded
        return loaded()
      }
      const drawing = canvas.draw(scene)
      const t0 = Date.now()
      while ((!releaseDraw || held.length < 1) && Date.now() - t0 < 20000) await sleep(50)
      out.held = held.length
      if (releaseDraw) releaseDraw()
      await drawing
      out.read = layer.objects.find(o => o.id === x)?.isRevealed
      // A drag under way as the layer sees it, and the older save answered in the middle of it. The
      // pointer is left alone: PIXI's own pointer moves would reach the active tool as a drag of nothing.
      Object.defineProperty(layer, 'interactionData', { value: { isDragging: true }, configurable: true, writable: true })
      const older = held.shift()
      if (older) await older()
      await sleep(200)
      out.duringDrag = { x: symbolOf(x), deferred: layer.store.deferredMerges.length }
      // The drop.
      layer.objects.find(o => o.id === x).size = 2
      layer.redraw()
      layer.registerHistory()
      delete layer.interactionData
      layer._flushMerges()
      out.atDrop = symbolOf(x)
      layer.objects.find(o => o.id === y).size = 2
      layer.redraw()
      layer.registerHistory()
    } finally {
      if (Object.prototype.hasOwnProperty.call(layer, 'interactionData')) {
        delete layer.interactionData
        layer._flushMerges()
      }
      delete scene.update
      if (releaseDraw) releaseDraw()
      else delete layer._texturesLoaded
      for (const go of held.splice(0)) go()
    }
    const savedNow = () => {
      const f = L.readFlag(scene)
      const o = f?.objects?.find(v => v.id === x)
      const q = f?.objects?.find(v => v.id === y)
      return { x: o ? { shown: o.isRevealed, size: o.size } : null, y: q ? { size: q.size } : null }
    }
    const t2 = Date.now()
    out.saved = savedNow()
    while (!(out.saved.x?.size === 2 && out.saved.y?.size === 2) && Date.now() - t2 < 15000) {
      await sleep(50)
      out.saved = savedNow()
    }
    await sleep(500)
    out.shown = symbolOf(x)
    return out
  }, { api: API })
  p.check(dropped.held === 1 && dropped.read === true && dropped.duringDrag?.deferred > 0 && dropped.duringDrag?.x?.shown === true,
    'the older save was answered during the drag, after the redraw read the Scene, and held back until the drop', dropped)
  p.check(dropped.atDrop?.shown === true && dropped.atDrop?.size === 2,
    'when the drop takes in the older save that came in during the drag, the canvas keeps the dropped symbol', dropped)
  p.check(dropped.saved.x?.shown === true && dropped.saved.x?.size === 2 && dropped.shown?.shown === true && dropped.shown?.size === 2,
    'once every save is answered, the canvas shows the dropped symbol, as the Scene does', dropped)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
