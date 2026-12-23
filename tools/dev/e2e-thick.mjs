#!/usr/bin/env node
// dev:thick: line thickness, through the size slider (and ] and [) like symbols, waypoints and labels.
// - A selected line's right-click menu has the size slider. At size 3 a major line is drawn three
//   times as thick, saved as 3 (null at 1), and is clicked on three times as far from its middle.
// - Every style scales as a whole: a curved rough line's waves, a dotted line's dots, a barrier.
// - The waypoint and the label on a thickened line stay where they were, linked.
// - A label dragged onto a line by its anchor gets the gap from it the text tool gives, halo or not.
// - A straight rough line: the waypoint, line and text tools link to it from a crest of its waves
//   and from its centre line alike, and what is linked to it sits on its waves, as drawn.
// - So does a rough line with corners, or a curved one: what is linked sits on its waves, and the waypoint
//   tool links from a crest. A corner the adjust tool adds to a straight rough line leaves what is linked
//   to it where it was.
// - ] grows a selected line by half a size; one undo takes a change back; it survives a reload.
import { clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene, writeLabel } from './lib.mjs'

const p = probe('dev:thick', { watchdogMs: 300000 })

const saved = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id), id)
/** The size of a line's drawn graphics (from the layer's cache, as the map was last drawn). */
const drawn = (page, id) => page.evaluate((id) => {
  const g = canvas.pczm.displayCache.get(id)?.sprite
  if (!g) return null
  const b = g.getLocalBounds()
  return { w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 }
}, id)
/** How many pixels of the rendered map are drawn in a column across a horizontal line. */
const thickness = (page, x, y) => page.evaluate(({ x, y }) => {
  const L = canvas.pczm
  const px = canvas.app.renderer.extract.pixels(L.renderTexture, new PIXI.Rectangle(x, y - 30, 1, 60))
  let n = 0
  for (let i = 3; i < px.length; i += 4) if (px[i] > 128) n++
  return n
}, { x, y })
/** How far a wavy line's waves reach from its centre line, at most. */
const swing = (page, id) => page.evaluate((id) => {
  const o = canvas.pczm.objects.find(o => o.id === id)
  const c = o.centerline
  const dist = (p) => {
    let best = Infinity
    for (let i = 0; i < c.length - 1; i++) {
      const [a, b] = [c[i], c[i + 1]]
      const d = [b[0] - a[0], b[1] - a[1]]
      const l2 = d[0] * d[0] + d[1] * d[1] || 1
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2))
      best = Math.min(best, Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]))
    }
    return best
  }
  return Math.round(Math.max(...o.path.map(dist)) * 10) / 10
}, id)
const menuOn = async (page, id, point) => {
  await page.evaluate((id) => { const L = canvas.pczm; L.setSelection(L.objects.find(o => o.id === id)) }, id)
  await clickAt(page, point, { button: 'right' })
  await page.waitForTimeout(scaled(300))
}
const closeMenu = async (page) => {
  await page.mouse.move(10, 10)
  await page.waitForTimeout(scaled(600))
}
const sizeSlider = (page) => page.locator('.pczm-menu input[type="range"][name="size"]')

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'thick')
  const ids = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [major, rough, dotted, barrier] = await api.add([
      api.line({ from: [600, 500], to: [1400, 500], style: 'major' }),
      api.line({ from: [600, 900], via: [[900, 800], [1200, 1000]], to: [1500, 900], style: 'rough', smooth: true }),
      api.line({ from: [600, 1300], to: [1400, 1300], style: 'dotted' }),
      api.line({ from: [600, 1700], to: [1400, 1700], style: 'barrier' })
    ])
    const [wp, label] = await api.add([api.waypoint({ line: major, t: 0.25 }), api.label({ text: 'King’s Road', on: major, t: 0.75 })])
    return { major, rough, dotted, barrier, wp, label }
  })
  await tool(gm, 'selectObject')
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id), ids.barrier)

  const placed = (page) => page.evaluate((ids) => {
    const get = (id) => canvas.pczm.objects.find(o => o.id === id)
    return { wp: get(ids.wp)?.point.point.map(Math.round), label: get(ids.label)?.sprite && [Math.round(get(ids.label).sprite.x), Math.round(get(ids.label).sprite.y)] }
  }, ids)
  const before = { major: await thickness(gm, 1000, 500), rough: await swing(gm, ids.rough), dotted: await drawn(gm, ids.dotted), barrier: await drawn(gm, ids.barrier), placed: await placed(gm) }

  // The major line, from the slider.
  await menuOn(gm, ids.major, { x: 1000, y: 500 })
  const has = await sizeSlider(gm).count()
  p.check(has > 0, "a selected line's right-click menu has the size slider")
  if (!has) throw new Error('no size slider for a line')
  await sizeSlider(gm).fill('3')
  await closeMenu(gm)
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size === 3, ids.major)
  const majorAfter = await thickness(gm, 1000, 500)
  p.check((await saved(gm, ids.major))?.size === 3 && majorAfter >= before.major * 2.5 && majorAfter <= before.major * 3.5,
    'at size 3 the major line is drawn three times as thick, saved as 3', { before: before.major, after: majorAfter })
  const placedAfter = await placed(gm)
  p.check(JSON.stringify(placedAfter.wp) === JSON.stringify(before.placed.wp) && JSON.stringify(placedAfter.label) === JSON.stringify(before.placed.label) &&
    (await saved(gm, ids.wp)).point.sourceId === ids.major && (await saved(gm, ids.label)).point.sourceId === ids.major,
    'the waypoint and the label on it stay where they were, linked', { before: before.placed, after: placedAfter })

  // Clicked three times as far from its middle (style tolerance 5 px, so 15 at size 3).
  await gm.evaluate(() => canvas.pczm.setSelection())
  await clickAt(gm, { x: 1000, y: 513 })
  const picked = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  p.check(picked.length === 1 && picked[0] === ids.major, 'a click 13 px from its middle selects the thick line', picked)

  // A curved rough line: its waves scale.
  await menuOn(gm, ids.rough, { x: 900, y: 800 })
  await sizeSlider(gm).fill('2')
  await closeMenu(gm)
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size === 2, ids.rough)
  const roughAfter = await swing(gm, ids.rough)
  p.check(roughAfter >= before.rough * 1.7 && roughAfter <= before.rough * 2.3, "a curved rough line's waves reach twice as far at size 2", { before: before.rough, after: roughAfter })

  // A dotted line: its dots.
  await menuOn(gm, ids.dotted, { x: 1000, y: 1300 })
  await sizeSlider(gm).fill('4')
  await closeMenu(gm)
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size === 4, ids.dotted)
  const dottedAfter = await drawn(gm, ids.dotted)
  p.check(dottedAfter && dottedAfter.h >= before.dotted.h * 3.5, "a dotted line's dots are four times as big at size 4", { before: before.dotted, after: dottedAfter })
  // A straight rough line, and what is linked to it. A line end, a waypoint and a label are all drawn on
  // its waves. Each follows when the rough line moves.
  const R0 = [[1800, 600], [2800, 600]]
  const R1 = [[1800, 600], [2700, 700]]
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const chordAt = (p0, p1, t) => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]
  /**
   * The rough style's wave, d px along a straight line from p0 to p1: a crest every 32 px (times the size),
   * each a cubic from one stop to the next with its control points 8 px (times the size) forward and to one
   * side, the side alternating, the last stretch running to the end. Worked out here, not read from the module.
   */
  const waveAt = (p0, p1, size, d) => {
    const l = dist(p0, p1)
    const u = [(p1[0] - p0[0]) / l, (p1[1] - p0[1]) / l]
    const n = [-u[1], u[0]]
    const step = 32 * size
    const count = Math.max(Math.floor((l - step / 2) / step), 0)
    const k = Math.min(Math.floor(d / step), count)
    const start = k * step
    const len = (k === count ? l : (k + 1) * step) - start
    const a = 8 * size
    const along = (s) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * (len - a) + s ** 3 * len
    let lo = 0
    let hi = 1
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (along(m) < d - start) lo = m; else hi = m }
    const s = (lo + hi) / 2
    const off = (k % 2 ? -1 : 1) * 3 * a * s * (1 - s)
    return [p0[0] + u[0] * d + n[0] * off, p0[1] + u[1] * d + n[1] * off]
  }
  const rough = await gm.evaluate(async (R0) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [id] = await api.add(api.line({ from: R0[0], to: R0[1], style: 'rough' }))
    return id
  }, R0)
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id), rough)
  const roughSaved = await saved(gm, rough)
  p.check(roughSaved?.style === 'rough' && roughSaved.smooth === null && roughSaved.points.length === 2, 'a straight rough line to link to', roughSaved)

  // A line drawn to it, its end let go 3 px beyond a crest (304 px along, where the wave is 6 px up).
  await tool(gm, 'drawLine')
  const majorStyle = gm.locator('#ui-top [data-line-style="major"]').first()
  if (await majorStyle.count()) await majorStyle.click()
  await gm.waitForTimeout(scaled(300))
  await dragThrough(gm, [{ x: 2104, y: 900 }, { x: 2104, y: 745 }, { x: 2104, y: 591 }])
  const end = (page) => page.evaluate((rough) => {
    const L = canvas.pczm
    const line = L.objects.find(o => o.constructor.type === 'line' && o.points.at(-1)?.sourceObject?.id === rough)
    const s = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === line?.id)
    return line ? { id: line.id, drawn: line.points.at(-1).point, saved: s?.points.at(-1) ?? null, start: s?.points[0] ?? null } : null
  }, rough)
  await until(gm, (rough) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.type === 'line' && o.points?.at(-1)?.sourceId === rough), rough)
  const e0 = await end(gm)
  const t0 = e0?.saved?.sourceT
  const wave0 = e0 ? waveAt(...R0, 1, t0 * dist(...R0)) : null
  p.check(!!e0?.saved && e0.saved.sourceId === rough && e0.start?.sourceId === null && Math.abs(t0 - (e0.saved.point[0] - 1800) / 1000) < 1e-9 &&
    dist(e0.saved.point, [2104, 591]) <= 1,
    "a line end let go by a straight rough line's wave links to it; saved is the pointer, its t the pointer's distance along the line", e0)
  p.check(!!e0 && dist(e0.drawn, wave0) < 0.5 && 600 - e0.drawn[1] > 5 && Math.abs(dist(e0.drawn, e0.saved.point) - 3) < 1,
    'and it is drawn on the wave there, 6 px off the centre line, not at the pointer', { drawn: e0?.drawn, wave: wave0, saved: e0?.saved?.point })

  // A waypoint clicked on its centre line, 528 px along (where the wave is 6 px down).
  await tool(gm, 'drawWaypoint')
  await clickAt(gm, { x: 2328, y: 600 })
  const wp = (page) => page.evaluate((rough) => {
    const L = canvas.pczm
    const w = L.objects.find(o => o.constructor.type === 'waypoint' && o.point.sourceObject?.id === rough)
    const s = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === w?.id)
    return w ? { id: w.id, drawn: w.point.point, saved: s?.point ?? null } : null
  }, rough)
  await until(gm, (rough) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.type === 'waypoint' && o.point?.sourceId === rough), rough)
  const w0 = await wp(gm)
  const wt = w0?.saved?.sourceT
  p.check(!!w0?.saved && Math.abs(wt - 0.528) < 0.001 && dist(w0.drawn, waveAt(...R0, 1, wt * dist(...R0))) < 0.5 && dist(w0.saved.point, w0.drawn) < 0.01 &&
    dist(w0.drawn, chordAt(...R0, wt)) > 5,
    'a waypoint clicked on its centre line links to it there, saved and drawn on the wave, as a line end is', { w0, wave: w0 && waveAt(...R0, 1, wt * dist(...R0)) })

  // A label written on a crest, 720 px along (6 px down): saved where it snapped, on the wave, and
  // anchored there, above it.
  await writeLabel(gm, { x: 2520, y: 606 }, 'Ford')
  const lab = (page) => page.evaluate((rough) => {
    const L = canvas.pczm
    const o = L.objects.find(o => o.constructor.type === 'text' && o.point.sourceObject?.id === rough)
    const s = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(x => x.id === o?.id)
    return o ? { id: o.id, anchor: o.point.point, offset: o.offset, sprite: o.sprite ? [o.sprite.x, o.sprite.y] : null, saved: s?.point ?? null } : null
  }, rough)
  await until(gm, (rough) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.type === 'text' && o.point?.sourceId === rough), rough)
  const l0 = await lab(gm)
  const lt = l0?.saved?.sourceT
  // How far above its anchor: the line's textAscent (15 px at size 1) and half the label's height
  // in the scene's label font at 36 px, measured here with core's PreciseText, not the module's helper.
  const lh = await gm.evaluate(() => {
    const t = new foundry.canvas.containers.PreciseText('Ford', { fontFamily: [canvas.pczm.labelFont ?? 'Alegreya', 'serif'], fontSize: 36, align: 'center' })
    const h = t.getLocalBounds().height
    t.destroy(true)
    return h
  })
  p.check(!!l0?.saved && Math.abs(lt - 0.72) < 0.001 && dist(l0.saved.point, waveAt(...R0, 1, lt * dist(...R0))) < 0.5 && dist(l0.anchor, l0.saved.point) < 0.01 &&
    l0.offset[0] === 0 && l0.offset[1] < -15 && Math.abs(l0.offset[1] + 15 + lh / 2) < 0.01 && !!l0.sprite &&
    Math.abs(l0.sprite[1] - (waveAt(...R0, 1, lt * dist(...R0))[1] + l0.offset[1])) < 0.5,
    'a label written on a crest links there, saved and anchored on the wave, 15 px and half its height above it', { ...l0, offsetY: l0 && -(15 + lh / 2) })

  // The same label written free, 200 px above the line, then dragged by its anchor onto the centre line
  // with the adjust tool, while the halo is on: the halo's stroke makes the drawn label taller, but the
  // gap is the one the text tool gives, from the label's height without the halo.
  await writeLabel(gm, { x: 2300, y: 400 }, 'Ford')
  await until(gm, (linked) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.type === 'text' && o.text === 'Ford' && o.id !== linked && !o.point?.sourceId), l0?.id)
  await tool(gm, 'adjustObject')
  await gm.evaluate(async () => { const L = canvas.pczm; L.halo = true; L.redraw(); await L.dataChanged() })
  await until(gm, () => canvas.scene.flags?.['point-crawl-and-zone-maps']?.map?.halo === true)
  const free = await gm.evaluate((linked) => {
    const o = canvas.pczm.objects.find(o => o.constructor.type === 'text' && o.text === 'Ford' && o.id !== linked && !o.point.sourceObject)
    return o ? { id: o.id, anchor: o.point.point, offset: o.offset, drawn: o.sprite?.height ?? null } : null
  }, l0?.id)
  let dragged = null
  if (free) {
    await dragThrough(gm, [{ x: free.anchor[0], y: free.anchor[1] }, { x: 2350, y: 500 }, { x: 2400, y: 600 }])
    await until(gm, ({ id, rough }) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.point?.sourceId === rough, { id: free.id, rough })
    dragged = await gm.evaluate((id) => {
      const o = canvas.pczm.objects.find(o => o.id === id)
      const s = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(x => x.id === id)
      return o ? { source: o.point.sourceObject?.id ?? null, offset: o.offset, saved: s?.offset ?? null } : null
    }, free.id)
  }
  p.check(!!l0 && !!free && free.drawn > lh + 1 && JSON.stringify(free.offset) === '[0,0]' && !!dragged && dragged.source === rough &&
    dragged.offset[0] === 0 && Math.abs(dragged.offset[1] - l0.offset[1]) < 0.01 && JSON.stringify(dragged.saved) === JSON.stringify(dragged.offset),
    'with the halo on, the same label written free and dragged by its anchor onto the line links there with the offset the text tool gave it: 15 px and half its height without the halo above it',
    { free, dragged, textTool: l0?.offset, lh })
  // Taken away again, and the halo off, so what follows finds the map as it was.
  await gm.evaluate(async (id) => {
    const L = canvas.pczm
    L.halo = false
    if (id) L.deleteObjects(...L.objects.filter(o => o.id === id))
    await L.dataChanged()
  }, free?.id ?? null)
  await until(gm, (id) => canvas.scene.flags?.['point-crawl-and-zone-maps']?.map?.halo == null &&
    !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), free?.id ?? null)

  // The rough line's end moved, through the API: the line end, the waypoint and the label go to the new
  // wave at the same t (the line end 5.7 px below the slanted centre line now); their saved points and t
  // stay as they were.
  await gm.evaluate(async ({ rough, R1 }) => {
    await game.modules.get('point-crawl-and-zone-maps').api.update({ id: rough, points: R1.map(point => ({ point, sourceId: null, sourceT: null })) })
  }, { rough, R1 })
  await until(gm, (rough) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === rough)?.points?.[1]?.point?.[1] === 700, rough)
  const e1 = await end(gm)
  const w1 = await wp(gm)
  const l1 = await lab(gm)
  const wave1 = waveAt(...R1, 1, t0 * dist(...R1))
  p.check(!!e1 && dist(e1.drawn, wave1) < 0.5 && dist(e1.drawn, chordAt(...R1, t0)) > 4 && JSON.stringify(e1.saved) === JSON.stringify(e0.saved),
    'moved, the rough line takes the line end to its new wave at the same t; what is saved for the end stays as it was', { drawn: e1?.drawn, wave: wave1, saved: e1?.saved, before: e0?.saved })
  p.check(!!w1 && !!l1 && dist(w1.drawn, waveAt(...R1, 1, wt * dist(...R1))) < 0.5 && dist(l1.anchor, waveAt(...R1, 1, lt * dist(...R1))) < 0.5 &&
    JSON.stringify(w1.saved) === JSON.stringify(w0.saved) && JSON.stringify(l1.saved) === JSON.stringify(l0.saved),
    'and the waypoint and the label to its new wave at the same t, what is saved for them as it was', { w1, l1 })

  // A second straight rough line, for where the tools reach it. A crest is 6 px off its centre line, beyond
  // the 5 px a line's snap reaches, and each tool links from a crest and from the centre line alike.
  const R2 = [[1800, 1100], [2800, 1100]]
  const rough2 = await gm.evaluate(async (R2) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [id] = await api.add(api.line({ from: R2[0], to: R2[1], style: 'rough' }))
    return id
  }, R2)
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id), rough2)
  const known = () => gm.evaluate(() => canvas.pczm.objects.map(o => o.id))
  /** The one object of a type that is not in `before` (ids), once saved: its point (a line's last), drawn and saved. */
  const made = async (type, before) => {
    await until(gm, ({ type, before }) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.type === type && !before.includes(o.id)), { type, before })
    return gm.evaluate(({ type, before }) => {
      const L = canvas.pczm
      const o = L.objects.find(o => o.constructor.type === type && !before.includes(o.id))
      const s = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(x => x.id === o?.id)
      if (!o) return null
      return type === 'line' ? { drawn: o.points.at(-1).point, saved: s?.points?.at(-1) ?? null } : { drawn: o.point.point, saved: s?.point ?? null }
    }, { type, before })
  }

  // A waypoint and a label linked to it through the API, at crests 208 and 272 px along (both 6 px down).
  const viaApi = await gm.evaluate(async (rough2) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [wp, label] = await api.add([api.waypoint({ line: rough2, t: 0.208 }), api.label({ text: 'Weir', on: rough2, t: 0.272 })])
    const get = (id) => canvas.pczm.objects.find(o => o.id === id)
    return { wp: get(wp)?.point.point ?? null, label: get(label)?.point.point ?? null }
  }, rough2)
  p.check(!!viaApi.wp && !!viaApi.label && dist(viaApi.wp, waveAt(...R2, 1, 208)) < 0.5 && dist(viaApi.label, waveAt(...R2, 1, 272)) < 0.5,
    'a waypoint and a label linked to a straight rough line through the API sit on its wave, as a line end does', { ...viaApi, waves: [waveAt(...R2, 1, 208), waveAt(...R2, 1, 272)] })

  // The waypoint tool, clicked on a drawn crest: 400 px along, where the wave is 6 px down.
  let before2 = await known()
  await tool(gm, 'drawWaypoint')
  await clickAt(gm, { x: 2200, y: 1106 })
  const cw = await made('waypoint', before2)
  const cwt = cw?.saved?.sourceT
  p.check(!!cw?.saved && cw.saved.sourceId === rough2 && Math.abs(cwt - 0.4) < 0.001 && dist(cw.drawn, waveAt(...R2, 1, cwt * dist(...R2))) < 0.5 &&
    dist(cw.saved.point, cw.drawn) < 0.01,
    "a waypoint clicked on a straight rough line's drawn crest, 6 px off its centre line, links to it, saved and drawn on the wave", cw)

  // The line tool, let go on its centre line at a crest: 592 px along, where the wave is 6 px down.
  before2 = await known()
  await tool(gm, 'drawLine')
  await dragThrough(gm, [{ x: 2392, y: 1400 }, { x: 2392, y: 1250 }, { x: 2392, y: 1100 }])
  const ce = await made('line', before2)
  const cet = ce?.saved?.sourceT
  p.check(!!ce?.saved && ce.saved.sourceId === rough2 && Math.abs(cet - 0.592) < 0.001 && dist(ce.drawn, waveAt(...R2, 1, cet * dist(...R2))) < 0.5 &&
    ce.drawn[1] - 1100 > 5,
    "a line end let go on a straight rough line's centre line at a crest links to it, drawn on the wave there", ce)

  // The text tool, clicked on its centre line at a crest: 784 px along, where the wave is 6 px down.
  before2 = await known()
  await writeLabel(gm, { x: 2584, y: 1100 }, 'Ferry')
  const cl = await made('text', before2)
  const clt = cl?.saved?.sourceT
  p.check(!!cl?.saved && cl.saved.sourceId === rough2 && Math.abs(clt - 0.784) < 0.001 && dist(cl.drawn, waveAt(...R2, 1, clt * dist(...R2))) < 0.5 &&
    dist(cl.saved.point, cl.drawn) < 0.01,
    "a label written on a straight rough line's centre line at a crest links to it, saved and anchored on the wave there", cl)
  await tool(gm, 'selectObject')

  // A rough line with a corner. On its first stretch its waves are those of a straight line from its start
  // to the corner, so waveAt gives them while the stretch lasts.
  const C0 = [1800, 1500], C1 = [2300, 1600]
  const R3 = await gm.evaluate(async ({ C0, C1 }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [id] = await api.add(api.line({ from: C0, via: [C1], to: [2800, 1500], style: 'rough', smooth: false }))
    return id
  }, { C0, C1 })
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id), R3)
  const L3 = 2 * dist(C0, C1)
  // A waypoint through the API, 176 px along (the middle of a wave, 6 px off its centre line).
  const w3 = await gm.evaluate(async ({ R3, t }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [id] = await api.add(api.waypoint({ line: R3, t }))
    return canvas.pczm.objects.find(o => o.id === id)?.point.point ?? null
  }, { R3, t: 176 / L3 })
  p.check(!!w3 && dist(w3, waveAt(C0, C1, 1, 176)) < 0.5 && dist(w3, chordAt(C0, C1, 176 / dist(C0, C1))) > 5,
    'a waypoint on a rough line with corners sits on its wave, 6 px off its centre line, not on the centre line', { w3, wave: waveAt(C0, C1, 1, 176) })
  // The waypoint tool, clicked on a crest of it, 240 px along: beyond the 5 px a line's centre line catches.
  const crest3 = waveAt(C0, C1, 1, 240)
  const before3 = await known()
  await tool(gm, 'drawWaypoint')
  await clickAt(gm, { x: crest3[0], y: crest3[1] })
  const cw3 = await made('waypoint', before3).catch(() => null)
  p.check(!!cw3?.saved && cw3.saved.sourceId === R3 && Math.abs(cw3.saved.sourceT - 240 / L3) < 0.002 && dist(cw3.drawn, crest3) < 0.5,
    'a waypoint clicked on a crest of a rough line with corners links to it, drawn on the wave', { cw3, crest3 })
  await tool(gm, 'selectObject')

  // A curved rough line: a waypoint the middle of a wave along (240 px of its length) sits on its waves as drawn.
  const R4 = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [id] = await api.add(api.line({ from: [1800, 1800], via: [[2300, 1900]], to: [2800, 1800], style: 'rough', smooth: true }))
    return id
  })
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id), R4)
  const w4 = await gm.evaluate(async (R4) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const line = canvas.pczm.objects.find(o => o.id === R4)
    const c = line.centerline
    let len = 0
    for (let i = 0; i < c.length - 1; i++) len += Math.hypot(c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1])
    const [id] = await api.add(api.waypoint({ line: R4, t: 240 / len }))
    const at = canvas.pczm.objects.find(o => o.id === id)?.point.point
    const near = (path) => {
      let best = Infinity
      for (let i = 0; i < path.length - 1; i++) {
        const [a, b] = [path[i], path[i + 1]]
        const d = [b[0] - a[0], b[1] - a[1]]
        const l2 = d[0] * d[0] + d[1] * d[1] || 1
        const s = Math.max(0, Math.min(1, ((at[0] - a[0]) * d[0] + (at[1] - a[1]) * d[1]) / l2))
        best = Math.min(best, Math.hypot(at[0] - a[0] - s * d[0], at[1] - a[1] - s * d[1]))
      }
      return Math.round(best * 100) / 100
    }
    return at ? { at, toWaves: near(line.path), toCentre: near(c) } : null
  }, R4)
  p.check(!!w4 && w4.toWaves <= 1 && w4.toCentre > 4, 'a waypoint on a curved rough line sits on its waves as drawn, off its centre line', w4)

  // A straight rough line, a waypoint on its wave, and a corner added with the adjust tool: the waypoint stays.
  const S0 = [300, 1900], S1 = [1300, 1900]
  const s5 = await gm.evaluate(async ({ S0, S1 }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [line] = await api.add(api.line({ from: S0, to: S1, style: 'rough' }))
    const [wp] = await api.add(api.waypoint({ line, t: 0.176 }))
    return { line, wp }
  }, { S0, S1 })
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id), s5.line)
  const wpAt = () => gm.evaluate((id) => canvas.pczm.objects.find(o => o.id === id)?.point.point ?? null, s5.wp)
  const a5 = await wpAt()
  await tool(gm, 'adjustObject')
  await clickAt(gm, { x: 800, y: 1900 }, { clicks: 2 })
  const b5 = await wpAt()
  const corners5 = await gm.evaluate((id) => canvas.pczm.objects.find(o => o.id === id)?.points.length, s5.line)
  p.check(corners5 === 3 && !!a5 && dist(a5, waveAt(S0, S1, 1, 176)) < 0.5 && !!b5 && dist(b5, a5) < 1,
    'a corner the adjust tool adds to a straight rough line leaves a waypoint on its wave where it was', { corners5, a5, b5 })
  await tool(gm, 'selectObject')

  // ] grows a barrier by half a size.
  await gm.evaluate((id) => { const L = canvas.pczm; L.setSelection(L.objects.find(o => o.id === id)) }, ids.barrier)
  await gm.mouse.move(800, 400)
  await gm.keyboard.press('BracketRight')
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size === 1.5, ids.barrier)
  const barrierAfter = await drawn(gm, ids.barrier)
  p.check((await saved(gm, ids.barrier))?.size === 1.5 && barrierAfter.h >= before.barrier.h * 1.4, '] grows a selected barrier by half a size, ticks and all', { before: before.barrier, after: barrierAfter })

  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await gm.evaluate(() => { canvas.pczm.setSelection(); canvas.pan({ x: 1050, y: 1100, scale: 0.7 }) })
  await gm.waitForTimeout(scaled(500))
  await p.shot(gm, 'lines')
  await gm.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.undo() })
  await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.size === null, ids.barrier)
  p.check((await saved(gm, ids.barrier))?.size === null, 'one undo takes it back (saved as null at 1)')

  await reload(gm)
  await viewScene(gm, sceneId)
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id), ids.major)
  const reloaded = await thickness(gm, 1000, 500)
  p.check(Math.abs(reloaded - majorAfter) <= 1, 'the thick line is the same after a reload', { reloaded, majorAfter })
  const e2 = await end(gm)
  p.check(!!e2?.saved && JSON.stringify(e2.saved) === JSON.stringify(e0.saved) && dist(e2.drawn, waveAt(...R1, 1, e2.saved.sourceT * dist(...R1))) < 0.5,
    "after a reload the line end is on the rough line's wave still, linked at the same t", e2)

  const api = await gm.evaluate(() => game.modules.get('point-crawl-and-zone-maps').api.line({ from: [0, 0], to: [10, 0], size: 2 }).size)
  p.check(api === 2, 'the API line builder takes a size', api)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
