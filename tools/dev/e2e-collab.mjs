#!/usr/bin/env node
// dev:collab: two Gamemasters on the same map.
// - Each sees what the other draws, without a reload.
// - A Gamemaster's undo takes back only their own edit, never the other's.
// - Two edits saved at the same moment both survive, on both clients and in the Scene's flag (each
//   object is its own flag key, so the server merges the two saves).
// - A save by one Gamemaster while the other drags reaches the dragging canvas only after the drop, the
//   drag saves what it moved, and the dragging Gamemaster's undo takes back only the move.
import { PROBE_TAG, at, clickAt, probe, probeScene, scaled, screenAt, sweep, tool, until, viewScene } from './lib.mjs'

const GM2 = `${PROBE_TAG} GM2`
const p = probe('dev:collab', { watchdogMs: 300000 })
const ids = (page) => page.evaluate(() => canvas.pczm.objects.map(o => o.id))
/** Add a symbol through the layer's own API, as a tool would. */
const addSymbol = (page, fx, fy) => page.evaluate(({ fx, fy }) => {
  const r = canvas.dimensions.sceneRect
  const data = { type: 'symbol', isRevealed: true, point: { point: [r.x + r.width * fx, r.y + r.height * fy] }, symbol: 'curiosity' }
  const o = CONFIG.pczm.objectTypes.symbol.create(data)
  o.deserialize({ ...data, id: o.id }, {})
  canvas.pczm.addObject(o)
  return o.id
}, { fx, fy })

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'collab')
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 4 }) }, GM2)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, GM2))
  const gm2 = await p.pageAs(GM2)
  await viewScene(gm2, sceneId)
  await tool(gm, 'selectObject')
  await tool(gm2, 'selectObject')

  await tool(gm, 'drawSymbol')
  await clickAt(gm, await at(gm, 0.25, 0.3))
  const [mine] = await ids(gm)
  const seen2 = await until(gm2, (id) => canvas.pczm.objects.some(o => o.id === id), mine)
  p.check(seen2, "the second Gamemaster sees the first one's symbol without a reload")

  await tool(gm2, 'drawSymbol')
  await clickAt(gm2, await at(gm2, 0.6, 0.3))
  const theirs = (await ids(gm2)).find(id => id !== mine)
  const seen1 = await until(gm, (id) => canvas.pczm.objects.some(o => o.id === id), theirs)
  p.check(theirs && seen1, "the first Gamemaster sees the second one's symbol without a reload")

  await tool(gm, 'selectObject')
  await gm.evaluate(() => document.activeElement?.blur?.())
  await gm.keyboard.press('Control+z')
  await gm.waitForTimeout(scaled(1500))
  const after = { gm: await ids(gm), gm2: await ids(gm2), saved: await gm.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).map(o => o.id)) }
  p.check(!after.gm.includes(mine) && after.saved.length === 1 && !after.saved.includes(mine), "the first Gamemaster's undo takes back their own symbol", after)
  p.check(after.gm.includes(theirs) && after.gm2.includes(theirs) && after.saved.includes(theirs), "and leaves the second Gamemaster's symbol", after)
  p.check(!after.gm2.includes(mine), 'the symbol taken back is gone from the second Gamemaster\'s canvas too', after)

  // Both save at once: neither has seen the other's edit when it sends its own.
  const [c, d] = await Promise.all([addSymbol(gm, 0.3, 0.7), addSymbol(gm2, 0.7, 0.7)])
  await gm.waitForTimeout(scaled(2500))
  const both = {
    gm: await ids(gm),
    gm2: await ids(gm2),
    saved: await gm.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).map(o => o.id))
  }
  const has = (list) => list.includes(c) && list.includes(d)
  p.check(has(both.saved), "two symbols saved at the same moment are both in the Scene's flag", { c, d, ...both })
  p.check(has(both.gm) && has(both.gm2), 'and both Gamemasters have both', { c, d, ...both })
  // The second Gamemaster saves while the first is dragging. The drag goes on with the objects it
  // holds, the first canvas takes the save in after the drop, and both edits are saved. The first
  // Gamemaster's undo then takes back only the move.
  const pointOf = (page, id) => page.evaluate((id) => canvas.pczm.objects.find(o => o.id === id)?.serialized?.point?.point ?? null, id)
  const savedPointOf = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point?.point ?? null, id)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  await tool(gm, 'selectObject')
  const c0 = await savedPointOf(gm, c)
  const d0 = await savedPointOf(gm, d)
  const d1 = [d0[0], d0[1] - 300]
  await clickAt(gm, { x: c0[0], y: c0[1] })
  const cs = await screenAt(gm, { x: c0[0], y: c0[1] })
  await gm.mouse.move(cs.x, cs.y)
  await gm.mouse.down()
  await gm.mouse.move(cs.x + 40, cs.y, { steps: 6 })
  await gm.mouse.move(cs.x + 80, cs.y, { steps: 6 })
  await gm2.evaluate(async ({ d, d1 }) => {
    await game.modules.get('point-crawl-and-zone-maps').api.update({ id: d, point: { point: d1, sourceId: null, sourceT: null } })
  }, { d, d1 })
  const arrived = await until(gm, ({ d, d1 }) => JSON.stringify((canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === d)?.point?.point) === JSON.stringify(d1), { d, d1 }, { timeout: 8000 })
  await gm.waitForTimeout(scaled(300))
  const during = { d: await pointOf(gm, d), c: await pointOf(gm, c) }
  p.check(!!arrived && same(during.d, d0) && !same(during.c, c0),
    "while the first Gamemaster drags, the second one's save reaches the Scene but not the first one's canvas, and the drag goes on", { during, c0, d0, d1 })
  await gm.mouse.move(cs.x + 120, cs.y, { steps: 6 })
  await gm.mouse.up()
  const takenIn = await until(gm, ({ d, d1 }) => JSON.stringify(canvas.pczm.objects.find(o => o.id === d)?.serialized?.point?.point) === JSON.stringify(d1), { d, d1 }, { timeout: 8000 })
  await gm.waitForTimeout(scaled(800))
  const dropped = { c: await pointOf(gm, c), cSaved: await savedPointOf(gm, c), dSaved: await savedPointOf(gm, d) }
  p.check(!!takenIn && !!dropped.c && !same(dropped.c, c0) && same(dropped.cSaved, dropped.c) && same(dropped.dSaved, d1),
    "after the drop the first Gamemaster's canvas takes it in, and both edits are saved", { takenIn, dropped, c0, d1 })
  const seen = await until(gm2, ({ c, at }) => JSON.stringify(canvas.pczm.objects.find(o => o.id === c)?.serialized?.point?.point) === JSON.stringify(at), { c, at: dropped.c }, { timeout: 8000 })
  const there = await pointOf(gm2, d)
  p.check(!!seen && same(there, d1), 'and the second Gamemaster has both', { seen, d: there })
  await gm.evaluate(() => document.activeElement?.blur?.())
  await gm.keyboard.press('Control+z')
  const back = await until(gm, ({ c, c0 }) => JSON.stringify((canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === c)?.point?.point) === JSON.stringify(c0), { c, c0 }, { timeout: 8000 })
  const undone = { c: await pointOf(gm, c), d: await pointOf(gm, d), dSaved: await savedPointOf(gm, d) }
  p.check(!!back && same(undone.c, c0) && same(undone.d, d1) && same(undone.dSaved, d1),
    "the first Gamemaster's undo then takes back only the move, and leaves the second one's edit", undone)
} catch (err) {
  await p.threw(err)
}
await p.finish()
