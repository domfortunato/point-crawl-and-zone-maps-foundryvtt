#!/usr/bin/env node
// dev:solid: a solid fill for areas and zones, with a fill opacity. The zone tool's shelf and the
// right-click menu's row of patterns have a "Solid" one, drawn as an even wash in the shape's color; a
// selected one's menu has a fill opacity slider (any pattern), saved as null at the pattern's default.
// - Drawn with the zone tool after picking Solid (from another pattern: zones start solid), left unnamed:
//   saved with pattern "solid", filled at 35% by default.
// - The opacity slider fills it at 80%, saved as 0.8; a double-click puts it back (null, 35%).
// - A red solid area is filled red. A hatched area at 50% draws its hatching half see-through.
// - The outline fades with the fill, by the fill's share of the pattern's own: a solid area at 35% or
//   80% has it opaque, at 15% at 15/35; a hatched area at 50%, and a barrier-pattern one (a 12 px
//   outline, no fill), have it half see-through. It is faded as a whole: where a self-crossing outline
//   crosses itself it is no darker, and the mitred tip of a sharp corner is drawn, not cut off.
// - The menu's row of patterns turns a hatched area solid. One undo takes a change back; a reload keeps it.
import { clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:solid', { watchdogMs: 300000 })

const square = (cx, cy, r) => [[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]
const RED = '#b3261e'
const HATCH = { x: 1800, y: 700 }
const REDAREA = { x: 1800, y: 1400 }
// Squares 200 wide whose outlines are read: solid at its own 35%, at 80%, at 15%, and the barrier pattern.
const SQ = { plain: { x: 2450, y: 300 }, strong: { x: 2450, y: 700 }, faint: { x: 2450, y: 1100 }, barrier: { x: 2450, y: 1550 } }
// A barrier-pattern bowtie whose outline crosses itself at its middle, and a barrier-pattern spike with a
// sharp corner (about 19 degrees) at its left end, both at 50%: a 12 px outline and no fill.
const BOWTIE = { x: 2800, y: 600 }
const SPIKE = [[2950, 1250], [2650, 1300], [2950, 1350]]
/** A band w px wide just outside the left edge of a square r from its middle, along the middle 100 px of that edge. */
const band = (c, r, w) => ({ x: c.x - r - w, y: c.y - 50, w, h: 100 })

const saved = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id), id)
/** The drawn map's pixels in a box (inside an area away from its outline, or a band of the outline alone): the most common alpha and color, and the greatest alpha. */
const fill = (page, box) => page.evaluate((box) => {
  const px = canvas.app.renderer.extract.pixels(canvas.pczm.renderTexture, new PIXI.Rectangle(Math.round(box.x), Math.round(box.y), box.w, box.h))
  const alphas = new Map(), colors = new Map()
  let max = 0
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3]
    max = Math.max(max, a)
    if (a < 8) continue
    const ak = Math.round(a / 8) * 8
    alphas.set(ak, (alphas.get(ak) ?? 0) + 1)
    const ck = '#' + [px[i], px[i + 1], px[i + 2]].map(v => Math.min(255, Math.round(v / 8) * 8).toString(16).padStart(2, '0').slice(-2)).join('')
    colors.set(ck, (colors.get(ck) ?? 0) + 1)
  }
  const top = (m) => { let best = null, n = 0; for (const [k, c] of m) if (c > n) { best = k; n = c } return best }
  return { alpha: top(alphas), color: top(colors), max, covered: [...alphas.values()].reduce((a, b) => a + b, 0) / (box.w * box.h) }
}, box)
const near = (drawn, want, tol = 32) => {
  if (!drawn) return false
  const a = [1, 3, 5].map(i => parseInt(drawn.slice(i, i + 2), 16))
  const b = [1, 3, 5].map(i => parseInt(want.slice(i, i + 2), 16))
  return a.every((v, i) => Math.abs(v - b[i]) <= tol)
}
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const menuAt = async (page, point) => {
  await clickAt(page, point, { button: 'right' })
  await page.waitForTimeout(scaled(300))
}
const closeMenu = async (page) => {
  await page.mouse.move(10, 10)
  await page.waitForTimeout(scaled(600))
}
const slider = (page) => page.locator('.pczm-menu input[type="range"][name="opacity"]')
const savedField = (page, id, field, value) => until(page, ({ id, field, value }) =>
  (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.[field] === value, { id, field, value }, { timeout: 10000 })
/** Finishing a zone asks for its name: type it (empty leaves the zone unnamed), then Enter. */
const nameBox = async (page, name = '') => {
  await page.waitForSelector('textarea.pczm-text-content', { timeout: scaled(10000) })
  await page.fill('textarea.pczm-text-content', name)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(scaled(800))
}

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'solid')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })

  // Drawn with the zone tool, Solid picked on its shelf. Zones start solid, so another pattern is picked
  // first: the zone is solid because Solid was picked. Unnamed: a name would be drawn where the fill is read.
  await tool(gm, 'drawZone')
  const button = gm.locator('#pczm-tool-options [data-area-pattern="solid"]').first()
  await button.waitFor({ timeout: scaled(10000) }).catch(() => {})
  const onShelf = await button.count()
  p.check(onShelf > 0, "the zone tool's shelf has a Solid pattern")
  if (!onShelf) throw new Error('no Solid pattern on the shelf')
  await gm.locator('#pczm-tool-options [data-area-pattern]:not([data-area-pattern="solid"])').first().click().catch(() => {})
  await gm.waitForTimeout(scaled(300))
  await button.click()
  await dragThrough(gm, [{ x: 600, y: 500 }, { x: 900, y: 700 }, { x: 1100, y: 900 }])
  await nameBox(gm).catch(() => {})
  const drawnId = await until(gm, () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'zone')?.id)
  p.check((await saved(gm, drawnId))?.pattern === 'solid', 'a zone drawn after picking Solid is saved with pattern "solid"', await saved(gm, drawnId))
  await tool(gm, 'selectObject')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(400))
  const box = { x: 800, y: 650, w: 100, h: 100 }
  const plain = await fill(gm, box)
  p.check(plain.covered > 0.95 && Math.abs(plain.alpha - 0.35 * 255) <= 16 && near(plain.color, await gm.evaluate(() => canvas.pczm.color)),
    'it is filled evenly in the content color, 35% opaque', plain)

  // The fill opacity slider.
  await select(gm, drawnId)
  await menuAt(gm, { x: 850, y: 700 })
  const has = await slider(gm).count()
  const value = has ? Number(await slider(gm).first().inputValue()) : null
  await p.shot(gm, 'menu')
  p.check(has > 0 && Math.abs(value - 0.35) < 0.01, "a selected zone's right-click menu has a fill opacity slider, at 35%", { has, value })
  if (!has) throw new Error('no fill opacity slider')
  await slider(gm).fill('0.8')
  await closeMenu(gm)
  await savedField(gm, drawnId, 'opacity', 0.8)
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(400))
  const strong = await fill(gm, box)
  p.check((await saved(gm, drawnId))?.opacity === 0.8 && Math.abs(strong.alpha - 0.8 * 255) <= 16, 'at 80% it is filled 80% opaque, saved as 0.8', strong)
  await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.undo() })
  const undone = await savedField(gm, drawnId, 'opacity', null)
  p.check(!!undone, 'one undo takes it back (null: the pattern default)')
  await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.redo() })
  await savedField(gm, drawnId, 'opacity', 0.8)
  await select(gm, drawnId)
  await menuAt(gm, { x: 850, y: 700 })
  await slider(gm).dispatchEvent('dblclick')
  await closeMenu(gm)
  const reset = await savedField(gm, drawnId, 'opacity', null)
  p.check(!!reset, 'a double-click on the slider puts it back to the default, saved as null')

  // Color, and a hatched area at 50%.
  const ids = await gm.evaluate(async ({ hatch, red, RED }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [hatched, redArea] = await api.add([
      api.area({ points: hatch, pattern: 'diagonal1' }),
      api.area({ points: red, pattern: 'solid', color: RED })
    ])
    return { hatched, redArea }
  }, { hatch: square(HATCH.x, HATCH.y, 200), red: square(REDAREA.x, REDAREA.y, 200), RED })
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), ids.redArea)
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(400))
  const red = await fill(gm, { x: REDAREA.x - 50, y: REDAREA.y - 50, w: 100, h: 100 })
  p.check(near(red.color, RED) && red.covered > 0.95, 'a red solid area is filled red', red)
  const hatchBox = { x: HATCH.x - 100, y: HATCH.y - 100, w: 200, h: 200 }
  const hatchFull = await fill(gm, hatchBox)
  await select(gm, ids.hatched)
  await menuAt(gm, HATCH)
  const hatchValue = Number(await slider(gm).first().inputValue().catch(() => NaN))
  await slider(gm).fill('0.5')
  await closeMenu(gm)
  await savedField(gm, ids.hatched, 'opacity', 0.5)
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(400))
  const hatchHalf = await fill(gm, hatchBox)
  p.check(hatchValue === 1 && hatchFull.max >= 240 && hatchHalf.max <= 150 && hatchHalf.max >= 100,
    "a hatched area's slider starts at 100%, and at 50% its hatching is drawn half see-through", { hatchValue, full: hatchFull.max, half: hatchHalf.max })

  // The outline fades with the fill, by the fill's share of the pattern's own. Read on its outer half
  // only: a band just outside an area's left edge, where nothing but the outline is drawn.
  const sq = await gm.evaluate(async ({ plain, strong, faint, barrier, bowtie, spike }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [p1, s1, f1, b1, t1, k1] = await api.add([
      api.area({ points: plain, pattern: 'solid' }),
      api.area({ points: strong, pattern: 'solid', opacity: 0.8 }),
      api.area({ points: faint, pattern: 'solid' }),
      api.area({ points: barrier, pattern: 'barrier' }),
      api.area({ points: bowtie, pattern: 'barrier', opacity: 0.5 }),
      api.area({ points: spike, pattern: 'barrier', opacity: 0.5 })
    ])
    return { plain: p1, strong: s1, faint: f1, barrier: b1, bowtie: t1, spike: k1 }
  }, {
    plain: square(SQ.plain.x, SQ.plain.y, 100), strong: square(SQ.strong.x, SQ.strong.y, 100), faint: square(SQ.faint.x, SQ.faint.y, 100), barrier: square(SQ.barrier.x, SQ.barrier.y, 100),
    bowtie: [[BOWTIE.x - 100, BOWTIE.y - 100], [BOWTIE.x + 100, BOWTIE.y + 100], [BOWTIE.x + 100, BOWTIE.y - 100], [BOWTIE.x - 100, BOWTIE.y + 100]],
    spike: SPIKE
  })
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), sq.barrier)
  await select(gm, sq.faint)
  await menuAt(gm, SQ.faint)
  if (await slider(gm).count()) await slider(gm).fill('0.15')
  await closeMenu(gm)
  await savedField(gm, sq.faint, 'opacity', 0.15)
  await select(gm, sq.barrier)
  await menuAt(gm, SQ.barrier)
  if (await slider(gm).count()) await slider(gm).fill('0.5')
  await closeMenu(gm)
  await savedField(gm, sq.barrier, 'opacity', 0.5)
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(400))
  const outer = {
    plain: (await fill(gm, band(SQ.plain, 100, 2))).max,
    strong: (await fill(gm, band(SQ.strong, 100, 2))).max,
    faint: (await fill(gm, band(SQ.faint, 100, 2))).max,
    hatched: (await fill(gm, band(HATCH, 200, 2))).max,
    // The barrier pattern's outline is 12 px wide: 6 outside the edge.
    barrier: (await fill(gm, band(SQ.barrier, 100, 6))).max,
    // Where the bowtie's outline crosses itself: two strokes over each other.
    crossing: (await fill(gm, { x: BOWTIE.x - 3, y: BOWTIE.y - 3, w: 6, h: 6 })).max,
    // The spike's mitred tip, 14 to 26 px left of its corner: beyond the outline's own bounds there, which
    // reach only half the stroke's width past the corner.
    tip: (await fill(gm, { x: SPIKE[1][0] - 26, y: SPIKE[1][1] - 1, w: 12, h: 2 })).max
  }
  const faintSaved = (await saved(gm, sq.faint))?.opacity
  const barrierSaved = (await saved(gm, sq.barrier))?.opacity
  p.check(outer.plain >= 240, "a solid area at its pattern's own 35% has its outline drawn opaque", outer)
  p.check(outer.strong >= 240, 'and one at 80%', outer)
  p.check(faintSaved === 0.15 && Math.abs(outer.faint - 0.15 / 0.35 * 255) <= 16, 'a solid area set to 15% with the slider has its outline faded to 15/35', { faintSaved, ...outer })
  p.check(Math.abs(outer.hatched - 0.5 * 255) <= 16, 'a hatched area at 50% has its outline drawn half see-through', outer)
  p.check(barrierSaved === 0.5 && Math.abs(outer.barrier - 0.5 * 255) <= 16,
    "a barrier-pattern area set to 50% with the slider has its wide outline drawn half see-through", { barrierSaved, ...outer })
  p.check(outer.crossing >= 100 && outer.crossing <= 0.5 * 255 + 16,
    'a self-crossing outline at 50% is no darker where it crosses itself: faded as a whole, not stroke by stroke', outer)
  p.check(Math.abs(outer.tip - 0.5 * 255) <= 32,
    "a sharp corner's mitred tip is drawn half see-through, not cut off by the fade", outer)

  // The menu's row of patterns turns it solid.
  await select(gm, ids.hatched)
  await menuAt(gm, HATCH)
  const look = gm.locator('.pczm-menu [data-look="solid"]').first()
  const inRow = await look.count()
  if (inRow) await look.click()
  await savedField(gm, ids.hatched, 'pattern', 'solid')
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(400))
  const turned = await fill(gm, hatchBox)
  p.check(inRow > 0 && (await saved(gm, ids.hatched))?.pattern === 'solid' && turned.covered > 0.95 && Math.abs(turned.alpha - 0.5 * 255) <= 16,
    "the menu's row of patterns turns it solid, keeping its 50%", { inRow, turned })

  await gm.evaluate(() => canvas.pan({ x: 1300, y: 1000, scale: 0.45 }))
  await gm.waitForTimeout(scaled(500))
  await p.shot(gm, 'areas')

  await reload(gm)
  await viewScene(gm, sceneId)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), ids.redArea)
  await gm.waitForTimeout(scaled(500))
  const after = await fill(gm, hatchBox)
  p.check(Math.abs(after.alpha - turned.alpha) <= 8 && after.covered > 0.95, 'the fills are the same after a reload', after)

  const api = await gm.evaluate(() => game.modules.get('point-crawl-and-zone-maps').api.area({ points: [[0, 0], [10, 0], [0, 10]], pattern: 'solid', opacity: 0.6 }).opacity)
  p.check(api === 0.6, 'the API area builder takes an opacity', api)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
