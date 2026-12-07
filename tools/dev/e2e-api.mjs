#!/usr/bin/env node
// dev:api: a scripting API (ROADMAP 7.1), `game.modules.get("point-crawl-and-zone-maps").api`, as a macro would use it.
// - Builders make an object's data (symbol, line, label, waypoint, area, image); `add` puts objects on
//   a map. On the viewed Scene, an edit goes through the tools' undo record: the tools see the object,
//   and Ctrl+Z takes it back.
// - Lines, labels and waypoints link to objects by id, and follow them when they move (`update`).
// - `hide`, `reveal` and `delete` (which pins what was linked to the deleted object) are edits too.
// - A Scene that is not viewed can be read and edited; its map is saved without an undo record. Edits
//   made to it at the same moment are made one after the other, so none undoes another.
// - Hooks: `pczmReady` when the layer has drawn a Scene's map, `pczmObjectsChanged` when a map's
//   objects change, by this API, by the tools, or by another user.
// - A Scene update made outside the layer (a macro) that removes the map's objects whole, or its whole
//   flag, is announced with every object deleted, and every canvas viewing the Scene lets them go.
// - A player cannot edit through the API, and data the module does not know is refused, unsaved; so is an
//   id that is not letters and digits (a dot, a "-=", only digits), which the save would split.
// - Wrong kinds of data are refused rather than quietly dropped: a zone's tags that are not a list (as
//   built, or as an update, which wiped them), a sort that is not a number. A tag longer than a zone
//   keeps is removed by the text it was added with.
import { PROBE_TAG, clickAt, moduleWarnings, probe, probeScene, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:api', { watchdogMs: 360000 })
const PLAYER = `${PROBE_TAG} Api Player`

const saved = (page, sceneId) => page.evaluate((sceneId) => {
  const scene = sceneId ? game.scenes.get(sceneId) : canvas.scene
  return canvas.pczm.constructor.readFlag(scene)?.objects ?? []
}, sceneId)
const near = (a, b, tol = 1) => Array.isArray(a) && Array.isArray(b) && Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'api')
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))

  const shape = await gm.evaluate(() => {
    const api = game.modules.get('point-crawl-and-zone-maps')?.api
    return api ? Object.fromEntries(['objects', 'get', 'add', 'update', 'delete', 'reveal', 'hide', 'undo', 'symbol', 'line', 'label', 'waypoint', 'area', 'image'].map(k => [k, typeof api[k]])) : null
  })
  p.check(!!shape && Object.values(shape).every(t => t === 'function'), 'game.modules.get("point-crawl-and-zone-maps").api has the reading, editing and building functions', shape)
  if (!shape) throw new Error('there is no API')

  // Hooks, recorded in the page.
  await gm.evaluate(() => {
    window.__lm = { ready: [], changed: [] }
    Hooks.on('pczmReady', (layer, scene) => window.__lm.ready.push({ scene: scene?.id, layer: layer === canvas.pczm }))
    Hooks.on('pczmObjectsChanged', (scene, info) => window.__lm.changed.push({ scene: scene?.id, ...info }))
  })

  // A macro adds a symbol; the tools see it; Ctrl+Z takes it back.
  const id = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [id] = await api.add(api.symbol({ x: 900, y: 700, symbol: 'major-settlement' }))
    return id
  })
  let s = await saved(gm)
  const drawn = await gm.evaluate((id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, id)
  p.check(typeof id === 'string' && s.some(o => o.id === id && o.type === 'symbol' && near(o.point.point, [900, 700])), 'add puts a symbol on the map, saved in the Scene', s)
  p.check(drawn, 'and it is drawn')
  await tool(gm, 'selectObject')
  await clickAt(gm, { x: 900, y: 700 })
  const selected = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  const afterClick = await gm.evaluate(() => ({ history: canvas.pczm.undoHistory.map(e => e.changes.map(c => [c.id, !!c.before])), active: canvas.pczm.active, tool: game.activeTool }))
  p.check(JSON.stringify(selected) === JSON.stringify([id]), 'the select tool picks it with a click', { selected, afterClick })
  const heard = await until(gm, (id) => window.__lm.changed.some(c => c.changed?.includes(id)), id)
  p.check(!!heard, 'pczmObjectsChanged announces it, with its id', await gm.evaluate(() => window.__lm.changed))
  await gm.keyboard.press('Control+z')
  const undone = await until(gm, (id) => !canvas.pczm.objects.some(o => o.id === id) && !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), id)
  p.check(!!undone, 'Ctrl+Z takes the added symbol back, on the canvas and in the Scene', await gm.evaluate(() => ({ history: canvas.pczm.undoHistory.length, objects: canvas.pczm.objects.map(o => o.id), focus: document.activeElement?.tagName })))
  const gone = await until(gm, (id) => window.__lm.changed.some(c => c.deleted?.includes(id)), id)
  p.check(!!gone, 'and pczmObjectsChanged announces it deleted')

  // A small map, linked by id.
  const ids = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [a, b] = await api.add([api.symbol({ x: 600, y: 900 }), api.symbol({ x: 1400, y: 900, symbol: 'minor-site', size: 2 })])
    const [line] = await api.add(api.line({ from: a, to: b, style: 'minor' }))
    const [label, way] = await api.add([api.label({ text: 'Greyhaven', on: a }), api.waypoint({ line, t: 0.5 })])
    return { a, b, line, label, way }
  })
  const model = await gm.evaluate((ids) => {
    const L = canvas.pczm
    const o = (id) => L.objects.find(x => x.id === ids[id])
    const line = o('line')
    return {
      ends: line ? [line.points[0].sourceObject?.id, line.points.at(-1).sourceObject?.id, line.points[0].point, line.points.at(-1).point] : null,
      bSize: o('b')?.size,
      label: o('label') ? { on: o('label').point.sourceObject?.id, text: o('label').text, drawn: !!o('label').sprite } : null,
      way: o('way') ? { on: o('way').point.sourceObject?.id, point: o('way').point.point } : null
    }
  }, ids)
  p.check(!!model.ends && model.ends[0] === ids.a && model.ends[1] === ids.b && near(model.ends[2], [600, 900]) && near(model.ends[3], [1400, 900]), 'a line built from one symbol to another links to both', model)
  p.check(model.bSize === 2, 'a symbol is built at a size', model.bSize)
  p.check(!!model.label && model.label.on === ids.a && model.label.text === 'Greyhaven' && model.label.drawn, 'a label is built on a symbol, linked and drawn', model.label)
  p.check(!!model.way && model.way.on === ids.line && near(model.way.point, [1000, 900]), 'a waypoint is built halfway along the line', model.way)

  // update moves a symbol; what links to it follows.
  await gm.evaluate(async (a) => { await game.modules.get('point-crawl-and-zone-maps').api.update({ id: a, point: { point: [600, 500] } }) }, ids.a)
  const moved = await gm.evaluate((ids) => {
    const L = canvas.pczm
    const line = L.objects.find(o => o.id === ids.line)
    const saved = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === ids.a)
    return { start: line.points[0].point, saved: saved?.point?.point }
  }, ids)
  p.check(near(moved.start, [600, 500]) && near(moved.saved, [600, 500]), 'update moves a symbol, saved, and the line linked to it follows', moved)

  // hide and reveal; a player sees what is revealed only.
  await gm.evaluate(async (b) => { await game.modules.get('point-crawl-and-zone-maps').api.hide(b) }, ids.b)
  s = await saved(gm)
  p.check(s.find(o => o.id === ids.b)?.isRevealed === false, 'hide hides an object, saved', s.find(o => o.id === ids.b))
  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, sceneId)
  await until(pl, (n) => canvas.pczm?.objects?.length === n, s.length, { timeout: 20000 })
  const seen = await pl.evaluate((ids) => {
    const o = (id) => canvas.pczm.objects.find(x => x.id === id)
    return { a: !!o(ids.a)?.sprite, b: !!o(ids.b)?.sprite }
  }, ids)
  p.check(seen.a && !seen.b, 'a player is shown the revealed symbol and not the hidden one', seen)
  await gm.evaluate(async (b) => { await game.modules.get('point-crawl-and-zone-maps').api.reveal([b]) }, ids.b)
  const shown = await until(pl, (b) => !!canvas.pczm.objects.find(x => x.id === b)?.sprite, ids.b)
  p.check(!!shown, 'reveal shows it to the player')

  // A player may not edit through the API.
  const refused = await pl.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    try { await api.add(api.symbol({ x: 100, y: 100 })); return null } catch (err) { return String(err?.message ?? err) }
  })
  const afterPlayer = await saved(gm)
  p.check(!!refused && afterPlayer.length === s.length, 'a player calling add is refused, and nothing is saved', { refused, count: afterPlayer.length })

  // Unknown data is refused, unsaved.
  const bad = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const out = {}
    for (const [k, data] of Object.entries({ type: { type: 'nonsense' }, point: { type: 'symbol', symbol: 'curiosity' } })) {
      try { await api.add(data); out[k] = null } catch (err) { out[k] = String(err?.message ?? err) }
    }
    return out
  })
  p.check(!!bad.type && !!bad.point && (await saved(gm)).length === s.length, 'add refuses an unknown type and a symbol with no point, saving nothing', bad)

  // An id that is not letters and digits is refused, unsaved; one that is, is kept.
  const badIds = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const out = {}
    for (const id of ['a.b', '-=x', '123', 'two words']) {
      try { await api.add(api.symbol({ x: 300, y: 300, id })); out[id] = null } catch (err) { out[id] = String(err?.message ?? err) }
    }
    return out
  })
  const afterBad = await saved(gm)
  p.check(Object.values(badIds).every(e => !!e) && afterBad.length === s.length && !afterBad.some(o => /[^A-Za-z0-9]/.test(o.id)),
    'add refuses an id with a dot, a "-=", only digits or a space, saving nothing', { badIds, count: afterBad.length, ids: afterBad.map(o => o.id) })
  const [kept] = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    return api.add(api.symbol({ x: 300, y: 300, id: 'Market7' }))
  })
  p.check(kept === 'Market7' && (await saved(gm)).some(o => o.id === 'Market7'), 'an id of letters and digits is kept', kept)
  await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.delete('Market7') })
  await until(gm, () => !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === 'Market7'))

  // Wrong kinds of data refused; a long tag removed by the text it was added with.
  const kinds = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const err = async (fn) => { try { await fn(); return null } catch (e) { return String(e?.message ?? e) } }
    const points = [[100, 100], [400, 100], [400, 400]]
    const long = 'a very long tag that goes past forty characters'
    const out = {}
    out.builtTags = await err(() => api.add(api.zone({ points, name: 'Str', tags: 'slippery' })))
    const [z] = await api.add(api.zone({ points, name: 'Long', tags: [long] }))
    out.updateTags = await err(() => api.update({ id: z, tags: 'oops' }))
    out.tagsKept = api.get(z)?.tags
    out.sort = await err(() => api.update({ id: z, sort: 'top' }))
    out.sortKept = typeof api.get(z)?.sort
    out.removed = await api.removeTag(z, long)
    out.tagsAfter = api.get(z)?.tags
    await api.delete(z)
    out.strays = api.objects().filter(o => o.name === 'Str').length
    return out
  })
  p.check(!!kinds.builtTags && !!kinds.updateTags && kinds.tagsKept?.length === 1 && !!kinds.sort && kinds.sortKept === 'number' && kinds.strays === 0,
    "a zone's tags that are not a list, built or updated, and a sort that is not a number are refused, changing nothing", kinds)
  p.check(kinds.removed === true && kinds.tagsAfter?.length === 0, 'a tag longer than a zone keeps is removed by the text it was added with', kinds)

  // delete pins what was linked to the deleted object.
  await gm.evaluate(async (b) => { await game.modules.get('point-crawl-and-zone-maps').api.delete(b) }, ids.b)
  const pinned = await gm.evaluate((ids) => {
    const saved = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    const line = saved.find(o => o.id === ids.line)
    return { b: saved.some(o => o.id === ids.b), end: line?.points?.at(-1) }
  }, ids)
  p.check(!pinned.b && pinned.end?.sourceId === null && near(pinned.end?.point, [1400, 900]), 'delete removes an object, and the line end linked to it stays where it was', pinned)

  // The tools' own edits are announced too.
  const before = await gm.evaluate(() => window.__lm.changed.length)
  await tool(gm, 'drawSymbol')
  await clickAt(gm, { x: 1800, y: 1300 })
  const byTool = await until(gm, (n) => window.__lm.changed.length > n && window.__lm.changed.slice(n).some(c => c.changed?.length), before)
  p.check(!!byTool, 'an edit with the tools is announced by pczmObjectsChanged', await gm.evaluate((n) => window.__lm.changed.slice(n), before))

  // The map's objects removed whole by a Scene update made outside the layer, as a macro would: the
  // hooks for it have run by the time the update resolves. The player's canvas views the Scene too.
  const wiped = await gm.evaluate(async () => {
    const scene = canvas.scene
    const ids = (canvas.pczm.constructor.readFlag(scene)?.objects ?? []).map(o => o.id)
    const n = window.__lm.changed.length
    await scene.update({ 'flags.point-crawl-and-zone-maps.objects': new foundry.data.operators.ForcedDeletion() })
    return { ids, heard: window.__lm.changed.slice(n).filter(c => c.scene === scene.id), shown: canvas.pczm.objects.map(o => o.id) }
  })
  p.check(wiped.ids.length > 0 && wiped.heard.some(c => wiped.ids.every(id => c.deleted?.includes(id))),
    "pczmObjectsChanged names every object deleted when a Scene update removes the map's objects whole", wiped)
  const plWiped = await until(pl, () => canvas.pczm.objects.length === 0, null, { timeout: 10000 })
  p.check(!!plWiped, "and the player's canvas lets every object go", await pl.evaluate(() => canvas.pczm.objects.map(o => o.id)))
  p.check(wiped.shown.length === 0, 'and so does the canvas of the Gamemaster who made that update', wiped.shown)
  // Then a symbol added, and the map's whole flag removed.
  const flagGone = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const scene = canvas.scene
    await api.add(api.symbol({ x: 700, y: 300 }))
    const ids = (canvas.pczm.constructor.readFlag(scene)?.objects ?? []).map(o => o.id)
    const n = window.__lm.changed.length
    await scene.update({ 'flags.point-crawl-and-zone-maps': new foundry.data.operators.ForcedDeletion() })
    return { ids, heard: window.__lm.changed.slice(n).filter(c => c.scene === scene.id) }
  })
  p.check(flagGone.ids.length > 0 && flagGone.heard.some(c => flagGone.ids.every(id => c.deleted?.includes(id))),
    "pczmObjectsChanged names every object deleted when a Scene update removes the map's whole flag", flagGone)

  // Another Scene: read and edited without viewing it.
  const otherId = await gm.evaluate(async (name) => {
    const scene = await foundry.documents.Scene.create({ name, width: 2000, height: 1500, padding: 0, grid: { type: 0 }, navigation: false })
    return scene.id
  }, `${PROBE_TAG} api, other`)
  p.cleanup(() => gm.evaluate(async (id) => { await game.scenes.get(id)?.delete() }, otherId))
  const other = await gm.evaluate(async (otherId) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const scene = game.scenes.get(otherId)
    const [id] = await api.add(api.symbol({ x: 500, y: 400, symbol: 'curiosity' }), { scene })
    return { id, read: api.objects(otherId).map(o => o.id), get: api.get(id, { scene: otherId })?.symbol, viewed: canvas.scene.id }
  }, otherId)
  const otherSaved = await saved(gm, otherId)
  p.check(other.viewed === sceneId && otherSaved.some(o => o.id === other.id) && other.read.includes(other.id) && other.get === 'curiosity',
    'add and objects work on a Scene that is not viewed, by document or id', { other, otherSaved })
  const both = await gm.evaluate(async ({ otherId, id }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    await Promise.all([
      api.update({ id, size: 2 }, { scene: otherId }),
      api.update({ id, color: '#ff0000' }, { scene: otherId }),
      api.add(api.symbol({ x: 900, y: 400, symbol: 'curiosity' }), { scene: otherId })
    ])
    const o = api.get(id, { scene: otherId })
    const [zone] = await api.add(api.zone({ points: [[100, 900], [600, 900], [600, 1300]], name: 'Yard' }), { scene: otherId })
    const added = await Promise.all([api.addTag(zone, 'muddy', { scene: otherId }), api.addTag(zone, 'dark', { scene: otherId })])
    const tags = api.get(zone, { scene: otherId })?.tags
    await api.delete(zone, { scene: otherId })
    return { size: o?.size, color: o?.color, count: api.objects(otherId).length, added, tags }
  }, { otherId, id: other.id })
  p.check(both.size === 2 && both.color === '#ff0000' && both.count === 2 && both.added.every(Boolean) && both.tags?.length === 2,
    'edits to a Scene not viewed, made at the same moment, are all kept (two tags added at once too)', both)
  await viewScene(gm, otherId)
  const ready = await until(gm, (id) => window.__lm?.ready?.some(r => r.scene === id && r.layer), otherId)
  const shownThere = await gm.evaluate((id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, other.id)
  p.check(!!ready, 'pczmReady announces the layer drawing a Scene', await gm.evaluate(() => window.__lm?.ready))
  p.check(shownThere, 'viewing that Scene shows the symbol added to it')

  // api.undo takes back this user's last edit on the viewed Scene.
  const [extra] = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    return api.add(api.area({ points: [[200, 200], [400, 200], [300, 380]], pattern: 'dots' }))
  })
  await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.undo() })
  await gm.waitForTimeout(scaled(500))
  const areaGone = !(await saved(gm)).some(o => o.id === extra)
  p.check(typeof extra === 'string' && areaGone, 'an area is built, and api.undo takes it back', { extra })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
