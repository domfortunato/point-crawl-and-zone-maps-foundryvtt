#!/usr/bin/env node
// dev:arrows: arrowheads on lines, and the elevation waypoints drawn as arrowheads.
// - The two elevation waypoints' art is a filled arrowhead pointing along the line (24 x 22 px), in
//   place of the old wedge; their keys and labels are as they were.
// - The right-click menu of a line, or of several lines, has an Arrowheads row: none, at the start, at the
//   end, both. Each pick is saved on the line (`arrows`), drawn as a filled triangle at that end, and
//   is one edit for undo; a mixed selection has no row.
// - A line's end linked to a symbol: the arrowhead's tip stops at the symbol's edge. A barrier has no
//   end tick where it has an arrowhead. The arrowhead grows with the line's size. It survives a reload
//   and comes with a copy. The API builds a line with arrows, and refuses a value it does not know.
import { clickAt, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:arrows', { watchdogMs: 300000 })

const A = { x: 600, y: 800 }
const B = { x: 1800, y: 800 }
const ROAD_AT = { x: 900, y: 800 }
const FREE = { from: [900, 1200], to: [1500, 1200] }
const FREE_AT = { x: 1000, y: 1200 }
const WALL = { from: [900, 1500], to: [1500, 1500] }
const WALL_AT = { x: 1000, y: 1500 }

const saved = (page) => page.evaluate(() => canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? [])
const byId = async (page, id) => (await saved(page)).find(o => o.id === id)
const records = (page) => page.evaluate(() => canvas.pczm.undoHistory.map(e => e.changes.map(c => c.id).sort()))
const undo = (page) => page.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.undo() })
const savedArrows = (page, id) => until(page, ({ id }) => {
  const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
  return o ? { arrows: o.arrows ?? null } : null
}, { id })
/** The filled triangles of a line's graphics, each as its points [[x, y], ...]. */
const triangles = (page, id) => page.evaluate((id) => {
  const g = canvas.pczm.displayCache.get(id)?.sprite
  if (!g) return null
  return g.geometry.graphicsData
    .filter(d => d.fillStyle?.visible && d.shape?.points?.length === 6)
    .map(d => { const pts = d.shape.points; return [[pts[0], pts[1]], [pts[2], pts[3]], [pts[4], pts[5]]] })
}, id)
/** A barrier's end ticks: its two-point strokes thinner than its body. */
const ticks = (page, id) => page.evaluate((id) => {
  const g = canvas.pczm.displayCache.get(id)?.sprite
  if (!g) return null
  const strokes = g.geometry.graphicsData.filter(d => !d.fillStyle?.visible && d.shape?.points?.length === 4).map(d => d.lineStyle.width)
  const body = Math.max(...strokes)
  return strokes.filter(w => w < body).length
}, id)
const near = (a, b, tol = 1.5) => Array.isArray(a) && Array.isArray(b) && Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol
/** The triangle whose tip (the vertex farthest from the other two's middle) is at a point. */
const tipAt = (tris, pt, tol = 1.5) => (tris ?? []).find(t => near(tipOf(t), pt, tol))
/** An arrowhead's tip: the vertex opposite its base, the shortest side of a triangle as long as its base is wide. */
const tipOf = (t) => {
  const side = (i, j) => Math.hypot(t[i][0] - t[j][0], t[i][1] - t[j][1])
  const sides = [side(1, 2), side(0, 2), side(0, 1)] // each opposite vertex 0, 1, 2
  return t[sides.indexOf(Math.min(...sides))]
}
const shiftClick = async (page, point) => {
  await page.keyboard.down('Shift')
  try { await clickAt(page, point) } finally { await page.keyboard.up('Shift') }
}
/** Right-click a selection: the Arrowheads options the menu offers, [key, active] each. */
const arrowsOn = async (page, point) => {
  await clickAt(page, point, { button: 'right' })
  await page.locator('.pczm-menu').first().waitFor({ timeout: scaled(5000) }).catch(() => {})
  await page.waitForTimeout(scaled(300))
  return page.evaluate(() => [...document.querySelectorAll('.pczm-menu [data-arrows]')].map(a => [a.dataset.arrows, a.classList.contains('active')]))
}
const pick = async (page, key) => {
  const option = page.locator(`.pczm-menu [data-arrows="${key}"]`).first()
  if (!(await option.count())) return false
  await option.click()
  await page.waitForTimeout(scaled(500))
  return true
}
const closeMenu = (page) => page.evaluate(() => canvas.pczm.tools.selectObject?.closeMenu())
const pressAt = async (page, point, keys) => {
  await page.evaluate((pt) => canvas.pan({ x: pt.x, y: pt.y, scale: 1 }), point)
  await page.waitForTimeout(scaled(300))
  const s = await page.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), point)
  await page.mouse.move(s.x - 10, s.y - 10)
  await page.mouse.move(s.x, s.y, { steps: 3 })
  await page.waitForTimeout(150)
  await page.keyboard.press(keys)
  await page.waitForTimeout(scaled(600))
}

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'arrows')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })

  // The elevation art.
  const art = await until(gm, () => {
    const T = canvas.pczm.waypointTextures
    const size = (k) => T[k]?.icon?.baseTexture?.valid ? [T[k].icon.width, T[k].icon.height] : null
    const l = size('elevation-left'), r = size('elevation-right')
    return l && r ? { left: l, right: r } : null
  })
  p.check(!!art && near(art.left, [24, 22], 0.5) && near(art.right, [24, 22], 0.5), 'the two elevation waypoints are drawn as 24 x 22 px arrowheads', art)
  const labels = await gm.evaluate(() => ['elevation-left', 'elevation-right'].map(k => [k, CONFIG.pczm.waypoints[k]?.reverse, game.i18n.localize(CONFIG.pczm.waypoints[k]?.label)]))
  p.check(labels[0][1] === 'elevation-right' && labels[1][1] === 'elevation-left' && labels.every(l => /elevation/i.test(l[2])), 'their keys, labels and flip pairing are as they were', labels)

  const ids = await gm.evaluate(async ({ A, B, FREE, WALL }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [a, b] = await api.add([api.symbol({ x: A.x, y: A.y, symbol: 'minor-site' }), api.symbol({ x: B.x, y: B.y, symbol: 'minor-site' })])
    const [road, free, wall] = await api.add([
      api.line({ from: a, to: b, style: 'major' }),
      api.line({ from: FREE.from, to: FREE.to, style: 'minor' }),
      api.line({ from: WALL.from, to: WALL.to, style: 'barrier' })
    ])
    return { a, b, road, free, wall }
  }, { A, B, FREE, WALL })
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id)?.sprite, ids.free)
  const t0 = await triangles(gm, ids.free)
  p.check(Array.isArray(t0) && t0.length === 0, 'a new line has no arrowhead', t0)

  // The row, and each pick.
  await tool(gm, 'selectObject')
  await clickAt(gm, FREE_AT)
  let row = await arrowsOn(gm, FREE_AT)
  await p.shot(gm, 'line-menu')
  p.check(JSON.stringify(row.map(r => r[0])) === JSON.stringify(['none', 'start', 'end', 'both']) && row.find(r => r[0] === 'none')?.[1] === true,
    "a selected line's menu has the Arrowheads row: none, start, end, both, with none marked", row)
  const h0 = (await records(gm)).length
  let picked = await pick(gm, 'end')
  let s = picked && await savedArrows(gm, ids.free)
  let tris = s?.arrows === 'end' ? await triangles(gm, ids.free) : null
  p.check(!!s && s.arrows === 'end' && tris?.length === 1 && !!tipAt(tris, FREE.to), 'picking end saves arrows: end, and draws one filled triangle with its tip at the end', { saved: s, tris })
  const h1 = (await records(gm)).length
  p.check(picked && h1 === h0 + 1, 'as one edit', { before: h0, after: h1 })
  await undo(gm)
  const undone = picked && await until(gm, (id) => ((canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.arrows ?? null) === null, ids.free)
  p.check(!!undone && (await triangles(gm, ids.free))?.length === 0, 'undo takes the arrowhead off again', await byId(gm, ids.free))

  await clickAt(gm, FREE_AT)
  row = await arrowsOn(gm, FREE_AT)
  picked = await pick(gm, 'start')
  s = picked && await savedArrows(gm, ids.free)
  tris = s?.arrows === 'start' ? await triangles(gm, ids.free) : null
  p.check(!!s && s.arrows === 'start' && tris?.length === 1 && !!tipAt(tris, FREE.from), 'start: one triangle, its tip at the start', { saved: s, tris })
  await clickAt(gm, FREE_AT)
  row = await arrowsOn(gm, FREE_AT)
  p.check(row.find(r => r[0] === 'start')?.[1] === true && row.filter(r => r[1]).length === 1, "the row marks the line's own setting", row)
  picked = await pick(gm, 'both')
  s = picked && await savedArrows(gm, ids.free)
  tris = s?.arrows === 'both' ? await triangles(gm, ids.free) : null
  p.check(!!s && s.arrows === 'both' && tris?.length === 2 && !!tipAt(tris, FREE.from) && !!tipAt(tris, FREE.to), 'both: two triangles, one at each end', { saved: s, tris })
  await p.shot(gm, 'both')
  // Where the stroke ends: inside the triangle, so it pokes out of neither tip.
  const strokeEnds = await gm.evaluate((id) => {
    const g = canvas.pczm.displayCache.get(id)?.sprite
    if (!g) return null
    const strokes = g.geometry.graphicsData.filter(d => d.lineStyle?.visible && d.lineStyle.width > 0)
    const xs = strokes.flatMap(d => { const pts = d.shape?.points ?? []; return pts.filter((_, i) => i % 2 === 0) })
    return xs.length ? { min: Math.min(...xs), max: Math.max(...xs) } : null
  }, ids.free)
  p.check(!!strokeEnds && strokeEnds.min > FREE.from[0] + 4 && strokeEnds.max < FREE.to[0] - 4, 'the stroke stops short of each tip, inside the arrowhead', strokeEnds)
  await clickAt(gm, FREE_AT)
  row = await arrowsOn(gm, FREE_AT)
  picked = await pick(gm, 'none')
  s = picked && await savedArrows(gm, ids.free)
  p.check(!!s && s.arrows === null && (await triangles(gm, ids.free))?.length === 0, 'none takes them off, saved as null', { saved: s })

  // A mixed selection offers no row.
  await clickAt(gm, A)
  await shiftClick(gm, FREE_AT)
  row = await arrowsOn(gm, A)
  p.check(row.length === 0, 'a symbol and a line selected together are offered no Arrowheads row', row)
  await closeMenu(gm)

  // Two lines at once, one edit; one undo takes both back.
  await clickAt(gm, FREE_AT)
  await shiftClick(gm, ROAD_AT)
  row = await arrowsOn(gm, ROAD_AT)
  const h2 = (await records(gm)).length
  picked = await pick(gm, 'both')
  const two = picked && await until(gm, ({ free, road }) => {
    const o = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    return [free, road].every(id => o.find(x => x.id === id)?.arrows === 'both')
  }, ids)
  const h3 = (await records(gm)).length
  p.check(!!two && h3 === h2 + 1 && row.length === 4, 'two lines selected both take arrowheads, as one edit', { two: !!two, before: h2, after: h3, row })
  await undo(gm)
  const bothBack = picked && await until(gm, ({ free, road }) => {
    const o = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    return [free, road].every(id => (o.find(x => x.id === id)?.arrows ?? null) === null)
  }, ids)
  p.check(!!bothBack && (await records(gm)).length === h2, 'one undo takes both back', [await byId(gm, ids.free), await byId(gm, ids.road)])

  // A linked end: the tip stops at the symbol's edge.
  await clickAt(gm, ROAD_AT)
  row = await arrowsOn(gm, ROAD_AT)
  picked = await pick(gm, 'end')
  s = picked && await savedArrows(gm, ids.road)
  const edge = await gm.evaluate((id) => { const o = canvas.pczm.objects.find(o => o.id === id); return o?.sprite ? o.sprite.width / 2 : null }, ids.b)
  tris = s?.arrows === 'end' ? await triangles(gm, ids.road) : null
  const roadTip = tris?.length === 1 ? tipOf(tris[0]) : null
  p.check(!!roadTip && edge > 10 && near(roadTip, [B.x - edge, B.y]), "the tip of an arrowhead at an end linked to a symbol stops at the symbol's edge", { tip: roadTip, edge, B })
  await p.shot(gm, 'linked')

  // A barrier's tick goes where its arrowhead is.
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id)?.sprite, ids.wall)
  const ticks0 = await ticks(gm, ids.wall)
  await clickAt(gm, WALL_AT)
  row = await arrowsOn(gm, WALL_AT)
  picked = await pick(gm, 'end')
  s = picked && await savedArrows(gm, ids.wall)
  const ticks1 = s?.arrows === 'end' ? await ticks(gm, ids.wall) : null
  tris = s?.arrows === 'end' ? await triangles(gm, ids.wall) : null
  p.check(ticks0 === 2 && ticks1 === 1 && tris?.length === 1 && !!tipAt(tris, WALL.to), 'a barrier with an arrowhead at its end has its start tick only', { before: ticks0, after: ticks1, tris })
  // Its arrowhead is no wider than a 6 px line's would be: a barrier is 12 px, the arrowhead's width is capped.
  const wallBase = tris?.length === 1 ? Math.max(...tris[0].map(pt => pt[1])) - Math.min(...tris[0].map(pt => pt[1])) : null
  p.check(wallBase !== null && wallBase > 20 && wallBase <= 31, "a barrier's arrowhead is capped at a 6 px line's size", wallBase)

  // The size slider grows it.
  await clickAt(gm, FREE_AT)
  row = await arrowsOn(gm, FREE_AT)
  picked = await pick(gm, 'end')
  s = picked && await savedArrows(gm, ids.free)
  const tri1 = s?.arrows === 'end' ? (await triangles(gm, ids.free))?.[0] : null
  const base = (t) => t ? Math.max(...t.map(pt => pt[1])) - Math.min(...t.map(pt => pt[1])) : null
  await clickAt(gm, FREE_AT, { button: 'right' })
  await gm.locator('.pczm-menu').first().waitFor({ timeout: scaled(5000) }).catch(() => {})
  const slider = gm.locator('.pczm-menu input[type="range"][name="size"]')
  if (await slider.count()) await slider.fill('3')
  await gm.waitForTimeout(scaled(500))
  const big = await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size === 3, ids.free)
  const tri3 = big ? (await triangles(gm, ids.free))?.[0] : null
  p.check(!!tri1 && !!tri3 && Math.abs(base(tri3) / base(tri1) - 3) < 0.1 && base(tri1) > 15, 'at size 3 the arrowhead is three times as big', { size1: base(tri1), size3: base(tri3) })
  await closeMenu(gm)
  await p.shot(gm, 'big')

  // A reload keeps them; a copy carries them.
  await reload(gm)
  await viewScene(gm, sceneId)
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id)?.sprite, ids.free)
  const after = { saved: (await byId(gm, ids.free))?.arrows, drawn: (await triangles(gm, ids.free))?.length, road: (await byId(gm, ids.road))?.arrows }
  p.check(after.saved === 'end' && after.drawn === 1 && after.road === 'end', 'after a reload the arrowheads are still there, saved and drawn', after)
  await tool(gm, 'selectObject')
  await gm.evaluate((id) => { const L = canvas.pczm; L.setSelection(L.objects.find(o => o.id === id)) }, ids.free)
  const before = new Set((await saved(gm)).map(o => o.id))
  await pressAt(gm, FREE_AT, 'Control+c')
  await pressAt(gm, { x: 2200, y: 1600 }, 'Control+v')
  const pasted = await until(gm, (before) => {
    const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => !before.includes(o.id))
    return o.length ? o : null
  }, [...before])
  p.check(Array.isArray(pasted) && pasted.length === 1 && pasted[0].type === 'line' && pasted[0].arrows === 'end' && pasted[0].size === 3, 'a pasted copy of the line keeps its arrowhead', pasted)

  // The API.
  const api = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const built = api.line({ from: [2000, 400], to: [2600, 400], style: 'major', arrows: 'start' })
    const odd = api.line({ from: [2000, 500], to: [2600, 500], arrows: 'sideways' })
    const plain = api.line({ from: [2000, 600], to: [2600, 600] })
    const [id] = await api.add(built)
    const s = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return { built: built.arrows, odd: odd.arrows ?? null, plain: plain.arrows ?? null, saved: s?.arrows ?? null, id, keys: Object.keys(plain) }
  })
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id)?.sprite, api.id)
  p.check(api.built === 'start' && api.saved === 'start' && (await triangles(gm, api.id))?.length === 1, 'api.line({ arrows: "start" }) builds and saves a line with an arrowhead at its start', api)
  p.check(api.odd === null && api.plain === null && api.keys.includes('arrows'), 'a value the API does not know, and none, are null', api)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
