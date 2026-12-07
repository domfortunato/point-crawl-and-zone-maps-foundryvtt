#!/usr/bin/env node
// dev:hidden: what a player is shown. The Gamemaster draws a symbol, a label and a zone revealed,
// then turns "new objects revealed" off with its button and draws the same three hidden. A player,
// on the same Scene, has the revealed three drawn and none of the hidden ones, the Gamemaster still
// sees all six, and an object the Gamemaster reveals-draws while the player watches reaches the
// player without a reload. The player has no Point Crawl and Zone Maps control.
//
// It checks only what is drawn. The hidden objects' data is still in the Scene's flag, which every
// client can read: whether it must not be is an open design question, not asserted here.
import { PROBE_TAG, at, clickAt, dragThrough, probe, probeScene, scaled, sweep, tool, until, viewScene, writeLabel } from './lib.mjs'

const PLAYER = `${PROBE_TAG} Player`
const p = probe('dev:hidden', { watchdogMs: 300000 })
/**
 * Finishing a zone asks for its name: type it (empty leaves the zone unnamed), then Enter. Answered at
 * once: the zone is made, revealed or not, only when the box is.
 */
const nameBox = async (page, name = '') => {
  await page.waitForSelector('textarea.pczm-text-content', { timeout: scaled(10000) })
  await page.fill('textarea.pczm-text-content', name)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(scaled(800))
}

/** On a page: per type, how many objects there are and how many are drawn. */
const shown = (page) => page.evaluate(() => {
  const L = canvas.pczm
  const out = {}
  for (const o of L.objects) {
    const t = o.constructor.type
    out[t] ??= { all: 0, revealed: 0, drawn: 0 }
    out[t].all++
    if (o.isRevealed) out[t].revealed++
    if (t !== 'zone' && t !== 'line' && o.sprite?.parent && o.sprite.visible !== false) out[t].drawn++
  }
  // Zones, as areas, have no sprite. Each drawn one adds exactly one outline (a PIXI.Graphics) to the first
  // container a redraw makes, and a pattern mesh beside it when the pattern has a texture: count the outlines.
  if (out.zone) out.zone.drawn = (L.drawn?.[0]?.children ?? []).filter(c => c instanceof PIXI.Graphics).length
  return out
})

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'hidden')
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))

  await tool(gm, 'selectObject')
  p.check(await gm.evaluate(() => canvas.pczm.revealNewObjects === true), 'new objects start revealed')
  await tool(gm, 'drawSymbol')
  await clickAt(gm, await at(gm, 0.25, 0.25))
  await writeLabel(gm, await at(gm, 0.25, 0.45), 'Shown Label')
  await tool(gm, 'drawZone')
  await dragThrough(gm, [await at(gm, 0.15, 0.6), await at(gm, 0.25, 0.7), await at(gm, 0.35, 0.85)])
  await nameBox(gm).catch(() => {})

  await gm.locator('#scene-controls [data-tool="newObjectsRevealed"]').first().click()
  await gm.waitForTimeout(400)
  const toggled = await gm.evaluate(() => ({ value: canvas.pczm.revealNewObjects, button: ui.controls.tools?.newObjectsRevealed?.active }))
  p.check(toggled.value === false && toggled.button === false, 'the "new objects revealed" button turns revealing off, and shows it off', toggled)
  await tool(gm, 'drawSymbol')
  await clickAt(gm, await at(gm, 0.65, 0.25))
  await writeLabel(gm, await at(gm, 0.65, 0.45), 'Secret Label')
  await tool(gm, 'drawZone')
  await dragThrough(gm, [await at(gm, 0.55, 0.6), await at(gm, 0.65, 0.7), await at(gm, 0.75, 0.85)])
  await nameBox(gm).catch(() => {})
  await gm.locator('#scene-controls [data-tool="newObjectsRevealed"]').first().click()
  await gm.waitForTimeout(400)

  const saved = await until(gm, () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects?.length ?? 0) === 6)
  p.check(saved, "the six objects are saved in the Scene's flag")
  const g = await shown(gm)
  p.check(['symbol', 'text', 'zone'].every(t => g[t]?.all === 2 && g[t]?.revealed === 1), 'the Gamemaster has one revealed and one hidden symbol, label and zone', g)
  p.check(g.symbol?.drawn === 2 && g.text?.drawn === 2 && g.zone?.drawn === 2, 'the Gamemaster sees all six drawn', g)

  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, sceneId)
  await until(pl, () => canvas.pczm?.objects?.length === 6, null, { timeout: 20000 })
  const v = await shown(pl)
  p.check(v.symbol?.all === 2 && v.text?.all === 2 && v.zone?.all === 2, "the player's layer read all six from the Scene", v)
  p.check(v.symbol?.drawn === 1, 'the player is shown the revealed symbol and not the hidden one', v.symbol)
  p.check(v.text?.drawn === 1, 'the player is shown the revealed label and not the hidden one', v.text)
  p.check(v.zone?.drawn === 1, 'the player is shown the revealed zone and not the hidden one', v.zone)
  const labels = await pl.evaluate(() => canvas.pczm.objects.filter(o => o.constructor.type === 'text' && o.sprite?.parent).map(o => o.text))
  p.check(JSON.stringify(labels) === JSON.stringify(['Shown Label']), 'the one label drawn for the player is the revealed one', labels)
  p.check(await pl.evaluate(() => !ui.controls.controls?.pczm), 'the player has no Point Crawl and Zone Maps control')

  // Drawn live, while the player watches: their client redraws from the Scene update.
  await tool(gm, 'drawSymbol')
  await clickAt(gm, await at(gm, 0.45, 0.15))
  const live = await until(pl, () => {
    const n = canvas.pczm.objects.filter(o => o.constructor.type === 'symbol' && o.sprite?.parent).length
    return n === 2 ? n : null
  }, null, { timeout: 15000 })
  p.check(live === 2, "a revealed symbol drawn while the player watches reaches the player's canvas", live)
} catch (err) {
  await p.threw(err)
}
await p.finish()
