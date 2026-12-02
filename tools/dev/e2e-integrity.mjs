#!/usr/bin/env node
// dev:integrity: what is saved is what every Gamemaster sees, however edits meet (review #2).
// - Settings saved on a Scene with nothing drawn yet are read back, by another client live and by
//   this one after a reload.
// - An edit and its undo, made faster than the server answers, leave the Scene as the canvas shows
//   it: Foundry's client drops an update that matches its not-yet-updated copy of the Scene.
// - Two Gamemasters editing the same object at once end with the same object as the Scene holds.
// - A broken entry in the Scene's flag (no type, or an id that is not its key, as a delete crossing
//   an edit can leave) is not loaded as an object, and the next save removes it.
// - A line linked to an object this build does not know keeps that link when it is edited.
// - On a map neither Gamemaster has edited yet, their first edits, made at the same moment, are both
//   kept: each saves only its own object, so neither puts back what the other deleted.
// - A map edit, this Gamemaster's or the other's, does not redraw the Scene's open config window, so
//   what is typed there and not yet saved stays.
import { PROBE_TAG, probe, probeScene, reload, sweep, until, viewScene } from './lib.mjs'

const GM2 = `${PROBE_TAG} GM2`
const p = probe('dev:integrity', { watchdogMs: 300000 })
const saved = (page) => page.evaluate(() => canvas.pczm.constructor.readFlag(canvas.scene) ?? null)
const savedIds = async (page) => ((await saved(page))?.objects ?? []).map(o => o.id)
const canvasIds = (page) => page.evaluate(() => canvas.pczm.objects.map(o => o.id))
/** Add a symbol through the layer's own API, as the symbol tool does. */
const addSymbol = (page, fx, fy) => page.evaluate(({ fx, fy }) => {
  const r = canvas.dimensions.sceneRect
  const data = { type: 'symbol', isRevealed: true, point: { point: [r.x + r.width * fx, r.y + r.height * fy] }, symbol: 'curiosity' }
  const o = CONFIG.pczm.objectTypes.symbol.create(data)
  o.deserialize({ ...data, id: o.id }, {})
  canvas.pczm.addObject(o)
  return o.id
}, { fx, fy })
const settle = (page, ms = 2000) => page.waitForTimeout(ms)

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'integrity')
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 4 }) }, GM2)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, GM2))
  const gm2 = await p.pageAs(GM2)
  await viewScene(gm2, sceneId)

  // 1. Settings before anything is drawn.
  const e0 = p.errors.length
  await gm.evaluate(async () => {
    canvas.pczm.color = '#ff0000'
    canvas.pczm.redraw()
    await canvas.pczm.dataChanged()
  })
  await settle(gm, 1500)
  p.check((await saved(gm))?.color === '#ff0000', 'a colour set on a Scene with nothing drawn reads back from the Scene', await saved(gm))
  const live = await until(gm2, () => canvas.pczm.color === '#ff0000', null, { timeout: 5000 })
  p.check(live && p.errors.length === e0, 'and another Gamemaster takes it live, with no error', { color: await gm2.evaluate(() => canvas.pczm.color), errors: p.errors.slice(e0, e0 + 2) })
  await reload(gm)
  await viewScene(gm, sceneId)
  p.check(await gm.evaluate(() => canvas.pczm.color) === '#ff0000', 'and it is still the colour after a reload', await gm.evaluate(() => canvas.pczm.color))

  // 2. An edit and its undo inside one round trip.
  const fast = await gm.evaluate(async () => {
    const L = canvas.pczm
    const r = canvas.dimensions.sceneRect
    const data = { type: 'symbol', isRevealed: true, point: { point: [r.x + r.width * 0.2, r.y + r.height * 0.2] }, symbol: 'curiosity' }
    const o = CONFIG.pczm.objectTypes.symbol.create(data)
    o.deserialize({ ...data, id: o.id }, {})
    L.addObject(o)
    await L.undo()
    return o.id
  })
  await settle(gm)
  p.check(!(await savedIds(gm)).includes(fast) && !(await canvasIds(gm2)).includes(fast),
    'a symbol drawn and undone at once is in neither the Scene nor the other canvas', { saved: await savedIds(gm), gm2: await canvasIds(gm2) })

  const kept = await addSymbol(gm, 0.4, 0.2)
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), kept)
  await settle(gm, 800)
  await gm.evaluate(async (id) => {
    const L = canvas.pczm
    L.deleteObjects(L.objects.find(o => o.id === id))
    await L.undo()
  }, kept)
  await settle(gm)
  p.check((await savedIds(gm)).includes(kept) && (await canvasIds(gm2)).includes(kept),
    'a symbol deleted and undone at once is still in the Scene and on the other canvas', { saved: await savedIds(gm), gm2: await canvasIds(gm2) })

  // 3. The same object edited by both at once.
  const both = await addSymbol(gm, 0.6, 0.2)
  await until(gm2, (id) => canvas.pczm.objects.some(o => o.id === id), both)
  await settle(gm, 800)
  await Promise.all([
    gm.evaluate((id) => {
      const L = canvas.pczm
      L.objects.find(o => o.id === id).isRevealed = false
      L.registerHistory()
    }, both),
    gm2.evaluate((id) => {
      const L = canvas.pczm
      const r = canvas.dimensions.sceneRect
      L.objects.find(o => o.id === id).point.unconstrainedPoint = [r.x + r.width * 0.65, r.y + r.height * 0.4]
      L.registerHistory()
    }, both)
  ])
  await settle(gm, 3000)
  const view = (page) => page.evaluate((id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)?.serialized
    const s = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return { canvas: o && { isRevealed: o.isRevealed, point: o.point.point }, scene: s && { isRevealed: s.isRevealed, point: s.point.point } }
  }, both)
  const v1 = await view(gm)
  const v2 = await view(gm2)
  p.check(JSON.stringify(v1.canvas) === JSON.stringify(v1.scene) && JSON.stringify(v2.canvas) === JSON.stringify(v2.scene),
    'after both edit one symbol at once, each canvas shows the symbol the Scene holds', { gm: v1, gm2: v2 })

  // 4. A broken entry in the flag.
  await gm.evaluate(async () => {
    await canvas.scene.update({
      'flags.point-crawl-and-zone-maps.objects.fragment00000001': { isRevealed: true },
      'flags.point-crawl-and-zone-maps.objects.misfiled00000001': { id: 'otherId000000001', type: 'symbol', isRevealed: true, point: { point: [100, 100] }, symbol: 'curiosity' }
    })
    canvas.pczm.fetchData()
    canvas.pczm.redraw()
  })
  const loadedIds = await canvasIds(gm)
  p.check(!loadedIds.some(id => !(id === kept || id === both)), 'broken flag entries are not loaded as objects', loadedIds)
  await addSymbol(gm, 0.8, 0.2)
  await settle(gm)
  const keys = await gm.evaluate(() => Object.keys(canvas.scene.flags['point-crawl-and-zone-maps']?.objects ?? {}))
  p.check(!keys.includes('fragment00000001') && !keys.includes('misfiled00000001'), 'and the next save removes them from the Scene', keys)

  // 5. A link to an object of a type this build does not know.
  await gm.evaluate(async () => {
    const r = canvas.dimensions.sceneRect
    await canvas.scene.update({
      'flags.point-crawl-and-zone-maps.objects.unknownType00001': { id: 'unknownType00001', type: 'no-such-type', isRevealed: true, sort: 50, extra: 7 },
      'flags.point-crawl-and-zone-maps.objects.linkedLine000001': {
        id: 'linkedLine000001', type: 'line', isRevealed: true, sort: 51, style: 'major',
        points: [{ point: [r.x + 300, r.y + 1500], sourceId: 'unknownType00001', sourceT: 0 }, { point: [r.x + 900, r.y + 1500], sourceId: null, sourceT: null }]
      }
    })
    canvas.pczm.fetchData()
    canvas.pczm.redraw()
  })
  await until(gm2, () => canvas.pczm.objects.some(o => o.id === 'linkedLine000001'))
  await gm2.evaluate(() => {
    const L = canvas.pczm
    const line = L.objects.find(o => o.id === 'linkedLine000001')
    line.isRevealed = !line.isRevealed
    L.registerHistory()
  })
  await settle(gm)
  await addSymbol(gm, 0.8, 0.5)
  await settle(gm)
  const link = await gm.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === 'linkedLine000001')?.points?.[0])
  p.check(link?.sourceId === 'unknownType00001', 'a line linked to an unknown object keeps the link through edits by both Gamemasters', link)

  // 6. A map written whole, viewed by both, then edited by both at once.
  await gm.evaluate(async () => {
    const r = canvas.dimensions.sceneRect
    const pt = (fx, fy) => [r.x + r.width * fx, r.y + r.height * fy]
    await canvas.scene.update({ 'flags.point-crawl-and-zone-maps': new foundry.data.operators.ForcedDeletion() })
    await canvas.scene.update({
      'flags.point-crawl-and-zone-maps': {
        map: { isLightMode: false, symbolScale: 1 },
        objects: {
          firstEditSym0001: { id: 'firstEditSym0001', type: 'symbol', isRevealed: true, sort: 0, point: { point: pt(0.2, 0.6) }, symbol: 'curiosity' },
          firstEditSym0002: { id: 'firstEditSym0002', type: 'symbol', isRevealed: true, sort: 1, point: { point: pt(0.4, 0.6) }, symbol: 'curiosity' }
        }
      }
    })
  })
  await reload(gm)
  await viewScene(gm, sceneId)
  await reload(gm2)
  await viewScene(gm2, sceneId)
  await settle(gm, 1500)
  const format = { gm: (await canvasIds(gm)).sort(), gm2: (await canvasIds(gm2)).sort() }
  p.check(format.gm.length === 2 && format.gm2.length === 2, 'a map written whole into the Scene is on both Gamemasters\' canvases after a reload', format)
  const [, added] = await Promise.all([
    gm.evaluate(() => {
      const L = canvas.pczm
      L.deleteObjects(L.objects.find(o => o.id === 'firstEditSym0001'))
    }),
    addSymbol(gm2, 0.6, 0.6)
  ])
  await settle(gm, 3000)
  const after = { saved: (await savedIds(gm)).sort(), gm: (await canvasIds(gm)).sort(), gm2: (await canvasIds(gm2)).sort() }
  const want = ['firstEditSym0002', added].sort()
  p.check(JSON.stringify(after.saved) === JSON.stringify(want) && JSON.stringify(after.gm) === JSON.stringify(want) && JSON.stringify(after.gm2) === JSON.stringify(want),
    "then a delete and an add made at the same moment by two Gamemasters are both kept, in the Scene and on both canvases", { want, ...after })

  // The Scene's config window, open with an unsaved name typed in it, through map edits from both.
  await gm.evaluate(async () => { await canvas.scene.sheet.render({ force: true }) })
  await until(gm, () => !!canvas.scene.sheet.element?.querySelector('input[name="name"]'))
  await gm.evaluate(() => { canvas.scene.sheet.element.querySelector('input[name="name"]').value = 'Typed, not saved' })
  const sheetBefore = await savedIds(gm)
  await addSymbol(gm, 0.3, 0.7)
  await addSymbol(gm2, 0.7, 0.3)
  await until(gm, (n) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0) >= n + 2, sheetBefore.length)
  await settle(gm, 1500)
  const typed = await gm.evaluate(() => {
    const value = canvas.scene.sheet.element?.querySelector('input[name="name"]')?.value ?? null
    return { value, saved: canvas.scene.name }
  })
  await gm.evaluate(async () => { await canvas.scene.sheet.close({ animate: false }) })
  p.check(typed.value === 'Typed, not saved' && typed.saved !== 'Typed, not saved',
    "map edits from both Gamemasters leave the Scene's open config window as it was, an unsaved name in it", typed)
} catch (err) {
  await p.threw(err)
}
await p.finish()
