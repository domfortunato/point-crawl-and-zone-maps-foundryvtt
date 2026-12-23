#!/usr/bin/env node
// dev:settlement: what a settlement map (a wall, roads, every section inside lined out and named) needs.
// - The line tool's Corners toggle: a click places a corner, with the snap marker; a click on the first
//   corner, with three or more down, closes the line (its last point a copy of its first, and a closed
//   barrier has no end ticks); Enter or a double-click finishes an open line; Escape or a tool change
//   drops it. The first and last corners link to symbols as a drag's ends do; one undo removes the whole
//   line; the adjust tool moves a middle corner; there is no right-click menu while drafting.
// - Zone corners snap: placed in the zone tool, or dragged (zone and adjust tools), a corner within reach
//   of a line's end or body, or of another zone's corner or edge, lands exactly on it, so sections share
//   borders and sit against the wall and the roads. A player snaps to no hidden line.
// - The pattern Outline only (plain): no fill, the outline and the name drawn; in the tool bar, the menu's
//   looks and the API.
// - Make a zone of it, in the right-click menu of a closed line, or of lines joined end to end into a
//   ring: a zone with the wall's corners is laid under it, selected, as one edit; the wall stays. An open
//   line's menu does not offer it, nor does any one line's where the ring forks (a road leaving a corner),
//   whichever line and whichever way it was drawn: then the ring's lines are selected together.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, scaled, screenAt, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:settlement', { watchdogMs: 420000 })
const PLAYER = `${PROBE_TAG} Settlement Player`

const saved = (page) => page.evaluate(() => canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? [])
const lines = async (page) => (await saved(page)).filter(o => o.type === 'line')
const zones = async (page) => (await saved(page)).filter(o => o.type === 'zone')
const round = (pts) => (pts ?? []).map(pt => pt.map(v => Math.round(v)))
const pts = (line) => round(line?.points?.map(pt => pt.point))
const same = (a, b) => JSON.stringify(round(a)) === JSON.stringify(round(b))
const newOf = async (page, type, before) => {
  const got = await until(page, ({ type, n }) => {
    const a = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === type)
    return a.length > n ? a[a.length - 1] : null
  }, { type, n: before }, { timeout: 8000 }).catch(() => null)
  return got || null
}
const clicks = async (page, points) => { for (const pt of points) await clickAt(page, pt) }
const previewCount = (page) => page.evaluate(() => canvas.pczm.preview?.children?.length ?? 0)
/** Whether the preview shows the cyan snap marker. */
const markerShown = (page) => page.evaluate(() => (canvas.pczm.preview?.children ?? []).some(c => c.geometry?.graphicsData?.some(d => d.lineStyle?.color === 0x00ffff)))
const barButton = (page, action) => page.locator(`#pczm-tool-options [data-action="${action}"]`)
const press = async (page, action) => {
  const b = barButton(page, action)
  if (!(await b.count())) return false
  await b.click()
  await page.waitForTimeout(scaled(300))
  return true
}
const barActive = (page, action) => page.evaluate((action) => document.querySelector(`#pczm-tool-options [data-action="${action}"]`)?.classList.contains('active') ?? null, action)
/** A barrier's end ticks: its two-point strokes thinner than its body. */
const ticks = (page, id) => page.evaluate((id) => {
  const g = canvas.pczm.displayCache.get(id)?.sprite
  if (!g) return null
  const strokes = g.geometry.graphicsData.filter(d => !d.fillStyle?.visible && d.shape?.points?.length === 4).map(d => d.lineStyle.width)
  const body = Math.max(...strokes)
  return strokes.filter(w => w < body).length
}, id)
const hover = async (page, point) => {
  const c = await screenAt(page, point)
  await page.mouse.move(c.x - 8, c.y - 8)
  await page.mouse.move(c.x, c.y, { steps: 4 })
  await page.waitForTimeout(scaled(300))
}
const undo = (page) => page.evaluate(async () => { await game.modules.get('point-crawl-and-zone-maps').api.undo() })

try {
  const gm = await p.gmPage()
  await sweep(gm)
  const sceneId = await probeScene(p, gm, 'settlement')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))

  // ---- Lines corner by corner.
  const P = { x: 400, y: 300 }, Q = { x: 1200, y: 300 }
  const sym = await gm.evaluate(async ({ P, Q }) => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [a, b] = await api.add([api.symbol({ x: P.x, y: P.y, symbol: 'minor-site' }), api.symbol({ x: Q.x, y: Q.y, symbol: 'minor-site' })])
    return { a, b }
  }, { P, Q })
  await tool(gm, 'drawLine')
  await gm.waitForTimeout(scaled(600))
  const hasCorners = await press(gm, 'toggle-corners')
  p.check(hasCorners && (await barActive(gm, 'toggle-corners')) === true, "the line tool's options bar has a Corners toggle, on when pressed", await barActive(gm, 'toggle-corners'))
  await gm.evaluate(() => document.querySelector('#pczm-tool-options [data-line-style="barrier"]')?.click())
  await gm.waitForTimeout(scaled(300))

  // A wall: five corners and a click on the first closes it.
  const wall = [[1600, 300], [2400, 300], [2600, 600], [2400, 900], [1600, 900]]
  let n = (await lines(gm)).length
  await clicks(gm, wall.map(([x, y]) => ({ x, y })))
  await hover(gm, { x: 1603, y: 303 })
  const closingShown = await previewCount(gm)
  await p.shot(gm, 'closing')
  await clickAt(gm, { x: 1602, y: 302 })
  const closed = await newOf(gm, 'line', n)
  p.check(!!closed && same(closed.points.map(pt => pt.point), [...wall, wall[0]]) && closed.style === 'barrier' && !closed.smooth,
    'five clicks and a click on the first corner draw one straight barrier of six points, the last a copy of the first', closed && { points: pts(closed), style: closed.style, smooth: closed.smooth })
  p.check(closingShown > 0, 'while drawing, a preview is shown', closingShown)
  await until(gm, (id) => !!canvas.pczm.displayCache.get(id)?.sprite, closed?.id)
  p.check(closed && (await ticks(gm, closed.id)) === 0, 'a closed barrier has no end ticks', closed && await ticks(gm, closed.id))

  // Make a zone of it: the wall's menu lays a zone with its corners under it, selected; the wall stays.
  const zBefore = (await zones(gm)).length
  const firstPattern = await gm.evaluate(() => Object.keys(CONFIG.pczm.patterns)[0])
  await clickAt(gm, { x: 2000, y: 300 }, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const offered = await gm.locator('.pczm-menu [data-option="makeZone"]').count()
  if (offered) await gm.locator('.pczm-menu [data-option="makeZone"]').first().click()
  // Without the action, the menu is left open: moving away closes it, so the next clicks reach the map.
  else await gm.mouse.move(5, 5, { steps: 4 })
  const made = await newOf(gm, 'zone', zBefore)
  const wallKept = (await lines(gm)).some(l => l.id === closed?.id)
  const selected = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  p.check(offered === 1 && !!made && same(made.points, wall) && made.pattern === firstPattern && !made.over && wallKept && selected.join() === made.id,
    "Make a zone of it, in a closed wall's menu, lays a zone with the wall's five corners under it, selected, and the wall stays", { offered, points: made && round(made.points), pattern: made?.pattern, firstPattern, wallKept, selected })
  if (made) await undo(gm)
  await gm.waitForTimeout(scaled(600))
  p.check((await zones(gm)).length === zBefore && (await lines(gm)).some(l => l.id === closed?.id), 'one undo takes the zone away and leaves the wall', (await zones(gm)).length - zBefore)
  await gm.evaluate(() => canvas.pczm.setSelection())

  // Enter finishes an open line.
  await gm.evaluate(() => document.querySelector('#pczm-tool-options [data-line-style="major"]')?.click())
  await gm.waitForTimeout(scaled(300))
  const bent = [[400, 600], [800, 700], [1200, 600]]
  n = (await lines(gm)).length
  await clicks(gm, bent.map(([x, y]) => ({ x, y })))
  await gm.keyboard.press('Enter')
  const entered = await newOf(gm, 'line', n)
  p.check(!!entered && same(entered.points.map(pt => pt.point), bent) && entered.style === 'major', 'three clicks and Enter draw a line of three corners', entered && pts(entered))
  // An open line's menu does not offer to make a zone of it.
  await clickAt(gm, { x: 800, y: 700 }, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const openMenu = { shown: (await gm.locator('.pczm-menu').count()) > 0, offered: await gm.locator('.pczm-menu [data-option="makeZone"]').count() }
  await gm.mouse.move(5, 5, { steps: 4 })
  await gm.waitForTimeout(scaled(400))
  await gm.evaluate(() => canvas.pczm.setSelection())
  p.check(openMenu.shown && openMenu.offered === 0, "an open line's menu does not offer to make a zone of it", openMenu)

  // A double-click finishes: its first click is the last corner.
  n = (await lines(gm)).length
  await clicks(gm, [{ x: 400, y: 900 }, { x: 800, y: 1000 }])
  await clickAt(gm, { x: 1200, y: 900 }, { clicks: 2 })
  const doubled = await newOf(gm, 'line', n)
  p.check(!!doubled && same(doubled.points.map(pt => pt.point), [[400, 900], [800, 1000], [1200, 900]]), 'two clicks and a double-click draw a line of three corners', doubled && pts(doubled))

  // Escape drops one; so does a change of tool.
  n = (await lines(gm)).length
  await clicks(gm, [{ x: 400, y: 1200 }, { x: 800, y: 1200 }])
  const drafting = await gm.evaluate(() => canvas.pczm.tools.drawLine.drafting === true)
  await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(500))
  p.check(drafting && (await lines(gm)).length === n && (await previewCount(gm)) === 0, 'Escape drops the line being drawn: no line, no preview', { drafting, lines: (await lines(gm)).length - n })
  await clicks(gm, [{ x: 400, y: 1300 }, { x: 800, y: 1300 }])
  await tool(gm, 'drawSymbol')
  await gm.waitForTimeout(scaled(300))
  await tool(gm, 'drawLine')
  await gm.waitForTimeout(scaled(500))
  p.check((await lines(gm)).length === n && (await barActive(gm, 'toggle-corners')) === true, 'a change of tool drops it too, and Corners stays on for next time', { lines: (await lines(gm)).length - n, corners: await barActive(gm, 'toggle-corners') })

  // The first and last corners link to symbols; a middle one is a plain point.
  n = (await lines(gm)).length
  await clicks(gm, [P, { x: 800, y: 200 }, Q])
  await gm.keyboard.press('Enter')
  const linked = await newOf(gm, 'line', n)
  p.check(!!linked && linked.points.length === 3 && linked.points[0].sourceId === sym.a && linked.points[2].sourceId === sym.b && !linked.points[1].sourceId,
    'the first and last corners placed on symbols link to them, the middle one is a plain point', linked?.points)
  await undo(gm)
  const gone = await until(gm, (id) => !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), linked?.id)
  p.check(!!gone, 'one undo takes the whole line back', gone)

  // The adjust tool moves a middle corner.
  await tool(gm, 'adjustObject')
  await dragThrough(gm, [{ x: 800, y: 700 }, { x: 800, y: 740 }, { x: 800, y: 780 }])
  const moved = await until(gm, (id) => {
    const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return o && Math.abs(o.points[1].point[1] - 780) < 2 ? o : null
  }, entered?.id)
  p.check(!!moved && same([moved.points[0].point, moved.points[2].point], [bent[0], bent[2]]), 'the adjust tool moves a middle corner, the ends staying', moved && pts(moved))

  // No right-click menu while drafting.
  await tool(gm, 'drawLine')
  await gm.waitForTimeout(scaled(300))
  await clickAt(gm, { x: 2000, y: 1200 })
  await clickAt(gm, { x: 2200, y: 1200 }, { button: 'right' })
  await gm.waitForTimeout(scaled(400))
  const menus = await gm.locator('.pczm-menu').count()
  await gm.keyboard.press('Escape')
  p.check(menus === 0, 'the right-click menu stays shut while a line is drawn corner by corner', menus)
  await press(gm, 'toggle-corners')

  // ---- Zone corners snap.
  const L = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [id] = await api.add(api.line({ from: [600, 1400], to: [1400, 1400], style: 'major' }))
    return id
  })
  await tool(gm, 'drawZone')
  await gm.waitForTimeout(scaled(600))
  await gm.evaluate(() => canvas.pczm.setSelection())
  n = (await zones(gm)).length
  await clickAt(gm, { x: 606, y: 1404 })
  await hover(gm, { x: 1000, y: 1396 })
  const marker = await markerShown(gm)
  await p.shot(gm, 'marker')
  await clicks(gm, [{ x: 1000, y: 1396 }, { x: 1000, y: 1700 }, { x: 600, y: 1700 }])
  await gm.keyboard.press('Enter')
  const z1 = await newOf(gm, 'zone', n)
  p.check(!!z1 && same(z1.points, [[600, 1400], [1000, 1400], [1000, 1700], [600, 1700]]), "a zone's corners placed a few pixels off a line's end and its body land exactly on them", z1 && round(z1.points))
  p.check(marker, 'with the snap marker shown', marker)

  // The second section starts on the line's other end and shares an edge with the first, exactly.
  await gm.evaluate(() => canvas.pczm.setSelection())
  n = (await zones(gm)).length
  await clicks(gm, [{ x: 1396, y: 1404 }, { x: 1400, y: 1700 }, { x: 1006, y: 1696 }, { x: 1004, y: 1404 }])
  await gm.keyboard.press('Enter')
  const z2 = await newOf(gm, 'zone', n)
  p.check(!!z2 && same(z2.points, [[1400, 1400], [1400, 1700], [1000, 1700], [1000, 1400]]), "corners placed near another zone's corners land on them: two sections share an edge exactly", z2 && round(z2.points))

  // A corner on another zone's edge.
  await gm.evaluate(() => canvas.pczm.setSelection())
  n = (await zones(gm)).length
  await clicks(gm, [{ x: 1300, y: 1850 }, { x: 1000, y: 1850 }, { x: 1004, y: 1550 }])
  await gm.keyboard.press('Enter')
  const z3 = await newOf(gm, 'zone', n)
  p.check(!!z3 && same(z3.points, [[1300, 1850], [1000, 1850], [1000, 1550]]), "a corner placed near another zone's edge lands on the edge", z3 && round(z3.points))

  // A dragged corner snaps too: in the zone tool, and in the adjust tool.
  await clickAt(gm, { x: 1150, y: 1850 })
  const picked = await gm.evaluate(() => canvas.pczm.selection.map(o => o.id))
  await dragThrough(gm, [{ x: 1300, y: 1850 }, { x: 1350, y: 1780 }, { x: 1396, y: 1704 }])
  const z3b = await until(gm, (id) => {
    const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return o && Math.round(o.points[0][0]) === 1400 && Math.round(o.points[0][1]) === 1700 ? o : null
  }, z3?.id)
  p.check(picked[0] === z3?.id && !!z3b, "in the zone tool a dragged corner snaps to another zone's corner", { picked, points: z3b ? round(z3b.points) : await gm.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)?.points, z3?.id) })
  await tool(gm, 'adjustObject')
  await dragThrough(gm, [{ x: 1000, y: 1850 }, { x: 800, y: 1780 }, { x: 604, y: 1704 }])
  const z3c = await until(gm, (id) => {
    const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return o && Math.round(o.points[1][0]) === 600 && Math.round(o.points[1][1]) === 1700 ? o : null
  }, z3?.id)
  p.check(!!z3c, "in the adjust tool a dragged zone corner snaps to another zone's corner too", z3c ? round(z3c.points) : null)

  // A player snaps to revealed objects only.
  const hid = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [h, r] = await api.add([api.line({ from: [2000, 1500], to: [2600, 1500], revealed: false }), api.line({ from: [2000, 1700], to: [2600, 1700] })])
    return { h, r }
  })
  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, sceneId)
  await until(pl, (id) => canvas.pczm.objects.some(o => o.id === id), hid.r)
  const snaps = await pl.evaluate(({ h, r }) => {
    const L = canvas.pczm
    const at = (pt) => L.getSnapPoint(pt, ['line-end', 'line-contour'])?.object?.id ?? null
    return { hidden: at([2003, 1503]), revealed: at([2003, 1703]), h, r }
  }, hid)
  p.check(snaps.hidden === null && snaps.revealed === hid.r, 'a player snaps to a revealed line and not to a hidden one', snaps)
  const gmSnaps = await gm.evaluate(({ h }) => canvas.pczm.getSnapPoint([2003, 1503], ['line-end'])?.object?.id === h, hid)
  p.check(gmSnaps, 'the Gamemaster snaps to the hidden one', gmSnaps)

  // ---- Outline only.
  const plain = await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const areas = () => canvas.pczm.renderer.drawn[0]?.children ?? []
    const before = { meshes: areas().filter(c => c instanceof PIXI.Mesh).length, graphics: areas().filter(c => c instanceof PIXI.Graphics).length }
    const [id] = await api.add(api.zone({ points: [[2000, 400], [2600, 400], [2600, 800], [2000, 800]], pattern: 'plain', name: 'Market' }))
    await new Promise(r => setTimeout(r, 800))
    const after = { meshes: areas().filter(c => c instanceof PIXI.Mesh).length, graphics: areas().filter(c => c instanceof PIXI.Graphics).length }
    const zone = canvas.pczm.objects.find(o => o.id === id)
    const s = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return { id, before, after, name: !!zone?.nameSprite, saved: s?.pattern, label: CONFIG.pczm.patterns.plain ? game.i18n.localize(CONFIG.pczm.patterns.plain.label) : null, keys: Object.keys(CONFIG.pczm.patterns) }
  })
  p.check(plain.label === 'Outline only' && plain.keys.indexOf('plain') === plain.keys.indexOf('solid') + 1, 'the pattern Outline only (plain) is listed after Solid', plain)
  p.check(plain.saved === 'plain' && plain.after.meshes === plain.before.meshes && plain.after.graphics === plain.before.graphics + 1 && plain.name,
    'a zone with it is saved so, drawn with no fill, its outline and its name', plain)
  await tool(gm, 'drawZone')
  await gm.waitForTimeout(scaled(500))
  const inBar = await gm.locator('#pczm-tool-options [data-area-pattern="plain"]').count()
  await tool(gm, 'selectObject')
  await clickAt(gm, { x: 2300, y: 600 })
  await clickAt(gm, { x: 2300, y: 600 }, { button: 'right' })
  await gm.locator('.pczm-menu').first().waitFor({ timeout: scaled(5000) }).catch(() => {})
  await gm.waitForTimeout(scaled(300))
  const inMenu = await gm.evaluate(() => [...document.querySelectorAll('.pczm-menu [data-look]')].map(a => [a.dataset.look, a.classList.contains('active')]))
  await gm.evaluate(() => canvas.pczm.tools.selectObject?.closeMenu())
  p.check(inBar === 1 && inMenu.some(([k, active]) => k === 'plain' && active), "it is in the zone tool's bar and in the menu's looks, marked on the zone", { inBar, inMenu })

  // ---- A ring of joined lines is a wall too.
  // Three dragged lines joined end to end: right-click one and the menu offers to make a zone of them.
  await tool(gm, 'drawLine')
  await gm.waitForTimeout(scaled(400))
  if ((await barActive(gm, 'toggle-corners')) === true) await press(gm, 'toggle-corners')
  await gm.evaluate(() => document.querySelector('#pczm-tool-options [data-line-style="minor"]')?.click())
  await gm.waitForTimeout(scaled(300))
  const A = { x: 2400, y: 1400 }, B = { x: 2800, y: 1400 }, C = { x: 2600, y: 1750 }
  n = (await lines(gm)).length
  for (const [from, to] of [[A, B], [B, C], [C, A]]) await dragThrough(gm, [from, to])
  const ringIds = (await lines(gm)).slice(n).map(l => l.id)
  const corners = (list) => JSON.stringify(round(list).sort((a, b) => a[0] - b[0] || a[1] - b[1]))
  const triangle = corners([[A.x, A.y], [B.x, B.y], [C.x, C.y]])
  await tool(gm, 'selectObject')
  const zRing = (await zones(gm)).length
  await clickAt(gm, { x: 2600, y: 1400 }, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const ringOffered = await gm.locator('.pczm-menu [data-option="makeZone"]').count()
  if (ringOffered) await gm.locator('.pczm-menu [data-option="makeZone"]').first().click()
  else await gm.mouse.move(5, 5, { steps: 4 })
  const ofRing = await newOf(gm, 'zone', zRing)
  const ringKept = ringIds.length === 3 && (await lines(gm)).filter(l => ringIds.includes(l.id)).length === 3
  p.check(ringIds.length === 3 && ringOffered === 1 && !!ofRing && corners(ofRing.points) === triangle && ringKept,
    "three dragged lines joined end to end: one line's menu offers Make a zone of it, the zone has their three corners, and the lines stay", { drawn: ringIds.length, offered: ringOffered, points: ofRing && round(ofRing.points), ringKept })
  if (ofRing) await undo(gm)
  await gm.waitForTimeout(scaled(600))
  await gm.evaluate(() => canvas.pczm.setSelection())
  // A road leaving a corner: the ring forks there, so one line's menu offers nothing...
  await tool(gm, 'drawLine')
  await gm.waitForTimeout(scaled(400))
  await dragThrough(gm, [C, { x: 2600, y: 1950 }])
  await tool(gm, 'selectObject')
  await clickAt(gm, { x: 2600, y: 1400 }, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const forked = { shown: (await gm.locator('.pczm-menu').count()) > 0, offered: await gm.locator('.pczm-menu [data-option="makeZone"]').count() }
  await gm.mouse.move(5, 5, { steps: 4 })
  await gm.waitForTimeout(scaled(400))
  p.check(forked.shown && forked.offered === 0, "with a road leaving one of its corners, one line's menu does not offer it", forked)
  // Nor do the other two lines' menus, C to A's included, which starts at the road's corner.
  const forkedEach = []
  for (const mid of [{ x: 2700, y: 1575 }, { x: 2500, y: 1575 }]) {
    await gm.evaluate(() => canvas.pczm.setSelection())
    await clickAt(gm, mid, { button: 'right' })
    await gm.waitForTimeout(scaled(500))
    forkedEach.push({ mid, shown: (await gm.locator('.pczm-menu').count()) > 0, offered: await gm.locator('.pczm-menu [data-option="makeZone"]').count() })
    await gm.mouse.move(5, 5, { steps: 4 })
    await gm.waitForTimeout(scaled(400))
  }
  p.check(forkedEach.every(f => f.shown && f.offered === 0), "nor does either other line's menu, the one that starts at the road's corner included", forkedEach)
  // ...and the three lines selected together do.
  await gm.evaluate((ids) => canvas.pczm.setSelection(...canvas.pczm.objects.filter(o => ids.includes(o.id))), ringIds)
  await clickAt(gm, { x: 2600, y: 1400 }, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const allOffered = await gm.locator('.pczm-menu [data-option="makeZone"]').count()
  if (allOffered) await gm.locator('.pczm-menu [data-option="makeZone"]').first().click()
  else await gm.mouse.move(5, 5, { steps: 4 })
  const ofAll = await newOf(gm, 'zone', zRing)
  p.check(allOffered === 1 && !!ofAll && corners(ofAll.points) === triangle, 'the three lines selected together: the menu offers it, and the zone has their corners', { offered: allOffered, points: ofAll && round(ofAll.points) })
  if (ofAll) await undo(gm)
  await gm.waitForTimeout(scaled(600))
  await gm.evaluate(() => canvas.pczm.setSelection())
  // Two joined lines that close nothing.
  await tool(gm, 'drawLine')
  await gm.waitForTimeout(scaled(400))
  n = (await lines(gm)).length
  await dragThrough(gm, [{ x: 2300, y: 1850 }, { x: 2450, y: 1950 }])
  await dragThrough(gm, [{ x: 2450, y: 1950 }, { x: 2300, y: 1950 }])
  await tool(gm, 'selectObject')
  await clickAt(gm, { x: 2375, y: 1900 }, { button: 'right' })
  await gm.waitForTimeout(scaled(500))
  const openChain = { drawn: (await lines(gm)).length - n, shown: (await gm.locator('.pczm-menu').count()) > 0, offered: await gm.locator('.pczm-menu [data-option="makeZone"]').count() }
  await gm.mouse.move(5, 5, { steps: 4 })
  await gm.waitForTimeout(scaled(400))
  await gm.evaluate(() => canvas.pczm.setSelection())
  p.check(openChain.drawn === 2 && openChain.shown && openChain.offered === 0, 'two joined lines that close nothing: the menu does not offer it', openChain)

  // ---- A whole settlement, for the eye.
  await gm.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const api2 = api
    const ox = 1500, oy = 1000, s = 1
    const P = (x, y) => [ox + x * s, oy + y * s]
    const ring = [P(-420, -300), P(-100, -400), P(300, -380), P(480, -120), P(440, 220), P(120, 380), P(-300, 340), P(-480, 60)]
    const [wall] = await api2.add(api2.line({ from: ring[0], to: ring[0], via: ring.slice(1), smooth: false, style: 'barrier' }))
    const [keep, temple, gate] = await api2.add([
      api2.symbol({ x: ox + 200, y: oy - 200, symbol: 'major-site' }),
      api2.symbol({ x: ox - 250, y: oy + 150, symbol: 'minor-site' }),
      api2.symbol({ x: ox - 470, y: oy - 20, symbol: 'minor-settlement' })
    ])
    await api2.add([
      api2.line({ from: gate, to: [ox + 40, oy - 20], style: 'major' }),
      api2.line({ from: [ox + 40, oy - 20], to: keep, style: 'major' }),
      api2.line({ from: [ox + 40, oy - 20], to: [ox + 60, oy + 360], style: 'minor' }),
      api2.line({ from: [ox - 80, oy - 390], to: [ox + 40, oy - 20], style: 'minor' }),
      api2.zone({ points: [P(-420, -300), P(-100, -400), P(-80, -390), P(40, -20), P(-470, -20)], pattern: 'plain', name: 'Weavers' }),
      api2.zone({ points: [P(-470, -20), P(40, -20), P(60, 360), P(-300, 340), P(-480, 60)], pattern: 'plain', name: 'Low Town' }),
      api2.zone({ points: [P(40, -20), P(300, -380), P(480, -120), P(440, 220), P(120, 380), P(60, 360)], pattern: 'plain', name: 'THE KEEP' }),
      api2.label({ text: 'Stonebridge', x: ox, y: oy - 470, size: 2 })
    ])
    return wall
  })
  await gm.waitForTimeout(scaled(1200))
  await gm.evaluate(() => canvas.pan({ x: 1500, y: 1000, scale: 0.9 }))
  await gm.waitForTimeout(scaled(500))
  await p.shot(gm, 'settlement')

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
