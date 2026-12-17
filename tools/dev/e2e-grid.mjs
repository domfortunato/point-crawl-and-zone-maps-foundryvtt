#!/usr/bin/env node
// dev:grid: areas and zones painted on the Scene's grid, cell by cell, on square grids and the four hex
// grids (never on a gridless Scene).
// - Saved as types "gridArea" and "gridZone": the cells as [i, j] offsets (row, column), sorted, the grid
//   they were painted on ({ type, size }), and the outline ("cells": a line around every cell; null: the
//   outer border only), with an area's pattern, opacity and color and a zone's name and tags. No points.
// - The zone tool has a Grid toggle (disabled on a gridless Scene, where it says why on hover
//   and to a screen reader, and shows off though left on elsewhere), an Outline toggle and an Eraser. With Grid on, a drag paints the cells it crosses: into the selected grid
//   zone, or area from before zones took over, or a new zone; Alt or the Eraser erases (Alt as the pointer event
//   has it, not Foundry's key state), and erasing the last cell deletes it. A click on another grid object selects it; a click elsewhere paints one cell.
//   Escape lets the target go, so the next stroke starts a new one. Each stroke is one undo step.
// - The outline: "outer" leaves the edges between painted cells undrawn; "cells" draws them. The bar's
//   toggle changes the selected object (one undo step) and the objects drawn next.
// - A zone's name sits inside its cells (inside an L, in the larger of two parts); a click in a ring's
//   hole does not pick it. The select tool moves it by whole cells (drag, arrow keys, on hex too, the
//   shape kept); it has no scale slider, ] leaves it, the adjust tool shows no corner handles (a named
//   zone's name has its own, dev:zonename). On a solid fill the name keeps its white or black while the
//   zone is dragged. Duplicate and
//   paste land on whole cells. It survives a reload, a player sees it, a hidden one is not drawn for them.
// - The API builds both (cells, or points turned into cells) and refuses bad cells; tags work on a grid
//   zone. A build that does not know the types keeps them byte-for-byte.
// - A Scene resized with autoReposition moves the cells by whole cells; a grid size change leaves them
//   on their own grid with a notice (also when it moves the Scene), and "Fit to the scene's grid" in the
//   menu puts them on the new one. A saved cell far too big for any grid is refused at once, not worked through.
// - A 70 x 70 area redraws within a frame.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:grid', { watchdogMs: 600000 })
const PLAYER = `${PROBE_TAG} Grid Player`
const API = "game.modules.get('point-crawl-and-zone-maps').api"
const SIZE = 100

/** The saved grid objects on the viewed Scene. */
const gridObjs = (page) => page.evaluate(() => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'gridZone' || o.type === 'gridArea'))
const savedObj = async (page, id) => (await gridObjs(page)).find(o => o.id === id) ?? null
const newest = (page, type, before) => until(page, ({ type, before }) => {
  const list = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === type)
  return list.length > before ? list.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).at(-1) : null
}, { type, before }, { timeout: 10000 }).catch(() => null)
const count = async (page, type) => (await gridObjs(page)).filter(o => o.type === type).length
/** A cell's centre on a square grid of SIZE. */
const c = (i, j) => ({ x: j * SIZE + SIZE / 2, y: i * SIZE + SIZE / 2 })
const key = (cells) => JSON.stringify(cells ?? null)
const optionsButton = (page, action) => page.locator(`#pczm-tool-options [data-action="${action}"]`).first()
const buttonState = (page, action) => page.evaluate((action) => {
  const el = document.querySelector(`#pczm-tool-options [data-action="${action}"]`)
  return el
    ? {
        disabled: el.classList.contains('disabled') || el.getAttribute('aria-disabled') === 'true',
        active: el.classList.contains('active'),
        pressed: el.getAttribute('aria-pressed'),
        label: el.getAttribute('aria-label'),
        pointer: getComputedStyle(el).pointerEvents
      }
    : null
}, action)
const select = (page, ...ids) => page.evaluate((ids) => { const L = canvas.pczm; L.setSelection(...L.objects.filter(o => ids.includes(o.id))) }, ids)
const selection = (page) => page.evaluate(() => canvas.pczm.selection.map(o => o.id))
/** Turn the active area or zone tool's Grid toggle on (or off). */
const gridMode = async (page, on = true) => {
  const state = await buttonState(page, 'toggle-grid')
  if (state && state.active !== on && !state.disabled) await optionsButton(page, 'toggle-grid').click()
  await page.waitForTimeout(scaled(300))
}
/** The drawn map's pixels in a box: the greatest alpha. */
const maxAlpha = (page, box) => page.evaluate((box) => {
  const px = canvas.app.renderer.extract.pixels(canvas.pczm.renderTexture, new PIXI.Rectangle(Math.round(box.x), Math.round(box.y), box.w, box.h))
  let max = 0
  for (let i = 3; i < px.length; i += 4) max = Math.max(max, px[i])
  return max
}, box)
/** A grid object's shape, the same wherever it is: its cells as cube (hex) or offset (square) steps from the first. */
const shapeOf = (page, cells) => page.evaluate((cells) => {
  const g = canvas.grid
  const cube = (o) => g.isHexagonal ? g.offsetToCube(o) : { q: o.j, r: o.i }
  const list = cells.map(([i, j]) => cube({ i, j }))
  // From the lowest q and r, which a move cannot change (the first cell in [i, j] order can change on a hex grid).
  const q0 = Math.min(...list.map(c => c.q)), r0 = Math.min(...list.map(c => c.r))
  return JSON.stringify(list.map(c => [c.q - q0, c.r - r0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]))
}, cells)
const drawnOn = (page, id) => page.evaluate((id) => {
  const o = canvas.pczm.objects.find(o => o.id === id)
  return !!o?.border && !o.border.destroyed && !!o.border.parent
}, id)
const menuOption = (page, option) => page.locator(`.pczm-menu [data-action="selectOption"][data-option="${option}"]`).first()
const openMenu = async (page, pt) => {
  await tool(page, 'selectObject')
  await clickAt(page, pt)
  await clickAt(page, pt, { button: 'right' })
  await page.waitForTimeout(scaled(400))
}
const closeMenu = async (page) => {
  await page.evaluate(async () => { await foundry.applications.instances.get('pczm-context-menu')?.close({ animate: false }) })
  await page.waitForTimeout(scaled(200))
}

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })

  // G2a: no grid, no Grid toggle to turn on.
  const gridlessId = await probeScene(p, gm, 'grid gridless')
  await tool(gm, 'drawZone')
  const gridless = await buttonState(gm, 'toggle-grid')
  p.check(gridless?.disabled === true, "on a gridless Scene the zone tool's Grid toggle is there and disabled", gridless)

  // G2d: the greyed toggle says why, to the pointer and to a screen reader.
  await optionsButton(gm, 'toggle-grid').hover({ force: true }).catch(() => {})
  await gm.waitForTimeout(scaled(1200))
  const why = await gm.evaluate(() => {
    const el = document.querySelector('#pczm-tool-options [data-action="toggle-grid"]')
    const text = game.i18n.localize('pczm.ui.gridModeNone')
    return { text, tooltip: game.tooltip.element === el ? game.tooltip.tooltip?.textContent?.trim() ?? null : null, label: el?.getAttribute('aria-label') ?? null }
  })
  await gm.mouse.move(700, 500)
  p.check(gridless?.pointer !== 'none' && why.tooltip === why.text && why.label === why.text,
    'the greyed Grid toggle says why on hover, and its accessible name says the same', { pointer: gridless?.pointer, ...why })

  const hexId = await probeScene(p, gm, 'grid hex', { grid: { type: 5, size: SIZE } })
  const sceneId = await probeScene(p, gm, 'grid', { grid: { type: 1, size: SIZE } })

  // G1: the cells' outline, worked out off the canvas, on every grid type.
  const geometry = await gm.evaluate(({ SIZE }) => {
    const Z = CONFIG.pczm.objectTypes.gridZone
    if (!Z?.geometry) return { missing: true }
    const out = {}
    for (const type of [1, 2, 3, 4, 5]) {
      const g = type === 1
        ? new foundry.grid.SquareGrid({ size: SIZE, diagonals: CONST.GRID_DIAGONALS.ILLEGAL })
        : new foundry.grid.HexagonalGrid({ size: SIZE, columns: type >= 4, even: type === 3 || type === 5 })
      const centre = { i: 6, j: 6 }
      const cells = [centre, ...g.getAdjacentOffsets(centre)].map(o => [o.i, o.j])
      const geo = Z.geometry(cells, { type, size: SIZE })
      out[type] = { rings: geo.rings.length, boundary: geo.boundaryEdges, interior: geo.interiorEdges }
    }
    const ring = Z.geometry([[0, 0], [0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1], [2, 2]], { type: 1, size: SIZE })
    const row = Z.geometry([[0, 0], [0, 1], [0, 2]], { type: 1, size: SIZE })
    const onCanvas = (snap) => {
      const geo = Z.geometry([[3, 4]], snap)
      const mine = geo.rings[0].map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).sort()
      const core = canvas.grid.getVertices({ i: 3, j: 4 }).map(v => `${Math.round(v.x)},${Math.round(v.y)}`).sort()
      return JSON.stringify(mine) === JSON.stringify(core)
    }
    return { out, ringRings: ring.rings.map(r => r.length), row: row.rings[0]?.length, square: onCanvas({ type: 1, size: SIZE }) }
  }, { SIZE })
  const flowers = geometry.out && Object.entries(geometry.out).every(([type, g]) => g.rings === 1 &&
    (type === '1' ? g.boundary === 12 && g.interior === 4 : g.boundary === 18 && g.interior === 12))
  p.check(!geometry.missing && flowers, 'a cell and its neighbours make one ring: 12 outer and 4 inner edges on a square grid, 18 and 12 on each hex grid', geometry)
  p.check(!geometry.missing && key(geometry.ringRings) === '[4,4]' && geometry.row === 4 && geometry.square === true,
    'a ring of cells has an outer ring and a hole, straight runs keep only their corners, and a cell lies where the canvas grid has it', geometry)

  await tool(gm, 'drawZone')
  const squareBar = await buttonState(gm, 'toggle-grid')
  p.check(squareBar?.disabled === false && !!(await buttonState(gm, 'toggle-outline')) && !!(await buttonState(gm, 'toggle-eraser')),
    'on a square-grid Scene the Grid toggle can be turned on, beside the Outline and Eraser toggles', { squareBar })

  // G2b: the Outline and Eraser toggles act on cells: off and greyed out while Grid is off.
  const offBar = { outline: await buttonState(gm, 'toggle-outline'), eraser: await buttonState(gm, 'toggle-eraser') }
  await optionsButton(gm, 'toggle-eraser').click().catch(() => {})
  const clickedOff = await buttonState(gm, 'toggle-eraser')
  await gridMode(gm, true)
  const onBar = { outline: await buttonState(gm, 'toggle-outline'), eraser: await buttonState(gm, 'toggle-eraser') }
  await optionsButton(gm, 'toggle-eraser').click().catch(() => {})
  const erasing = await buttonState(gm, 'toggle-eraser')
  await gridMode(gm, false)
  const gridOff = await buttonState(gm, 'toggle-eraser')
  await gridMode(gm, true)
  const gridBack = await buttonState(gm, 'toggle-eraser')
  await gridMode(gm, false)
  p.check(offBar.outline?.disabled === true && offBar.eraser?.disabled === true && clickedOff?.active === false &&
    onBar.outline?.disabled === false && onBar.eraser?.disabled === false && erasing?.active === true &&
    gridOff?.active === false && gridOff?.disabled === true && gridBack?.active === false,
    'the Outline and Eraser toggles are greyed out while Grid is off, and turning Grid off turns the Eraser off', { offBar, clickedOff, onBar, erasing, gridOff, gridBack })

  // G2c: Grid and the Eraser left on in a Scene with a grid are shown off, greyed out, in one without.
  await gridMode(gm, true)
  await optionsButton(gm, 'toggle-eraser').click().catch(() => {})
  const leftOn = { grid: await buttonState(gm, 'toggle-grid'), eraser: await buttonState(gm, 'toggle-eraser') }
  await viewScene(gm, gridlessId)
  await tool(gm, 'drawZone')
  const elsewhere = { grid: await buttonState(gm, 'toggle-grid'), eraser: await buttonState(gm, 'toggle-eraser') }
  await viewScene(gm, sceneId)
  await tool(gm, 'drawZone')
  if ((await buttonState(gm, 'toggle-eraser'))?.active) await optionsButton(gm, 'toggle-eraser').click()
  await gridMode(gm, false)
  p.check(leftOn.grid?.active === true && leftOn.eraser?.active === true &&
    [elsewhere.grid, elsewhere.eraser].every(b => b?.active === false && b?.pressed === 'false' && b?.disabled === true),
    'Grid and the Eraser left on are shown off, and greyed out, on a Scene with no grid', { leftOn, elsewhere })

  // G3: painting a zone.
  await gridMode(gm, true)
  const before = await count(gm, 'gridZone')
  await dragThrough(gm, [c(2, 2), c(2, 3), c(2, 4), c(2, 5)])
  const hall = await newest(gm, 'gridZone', before)
  p.check(hall && key(hall.cells) === key([[2, 2], [2, 3], [2, 4], [2, 5]]) && hall.grid?.type === 1 && hall.grid?.size === SIZE &&
    hall.outline === null && !('points' in hall),
    'a drag with Grid on paints a zone of exactly the cells it crossed, with its grid and no points', hall)
  const hallId = hall?.id
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(500))
  const undone = await savedObj(gm, hallId)
  await gm.evaluate(async () => { await canvas.pczm.redo() })
  await gm.waitForTimeout(scaled(500))
  const redone = await savedObj(gm, hallId)
  p.check(hallId && !undone && key(redone?.cells) === key(hall?.cells), 'one undo takes the painted zone back, and redo paints it again', { undone: !!undone, redone: redone?.cells })
  await gm.evaluate(async ({ api, id }) => { await eval(api).update({ id, name: 'Hall' }) }, { api: API, id: hallId }).catch(() => {})

  await tool(gm, 'drawZone')
  await gridMode(gm, true)
  await clickAt(gm, c(2, 3))
  const picked = await selection(gm)
  await dragThrough(gm, [c(3, 2), c(3, 3)])
  const grown = await savedObj(gm, hallId)
  await clickAt(gm, c(6, 7))
  const clicked = await savedObj(gm, hallId)
  p.check(key(picked) === key([hallId]) && grown?.cells?.length === 6 && clicked?.cells?.some(([i, j]) => i === 6 && j === 7) && clicked.cells.length === 7 &&
    (await count(gm, 'gridZone')) === before + 1,
    'a click picks the zone; a drag then paints into it, and a click paints one cell, still one zone', { picked, grown: grown?.cells, clicked: clicked?.cells })
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(500))
  p.check((await savedObj(gm, hallId))?.cells?.length === 6, 'each stroke into the zone is its own undo step')

  await gm.keyboard.press('Escape')
  await gm.waitForTimeout(scaled(300))
  const afterEscape = await selection(gm)
  const zonesNow = await count(gm, 'gridZone')
  await dragThrough(gm, [c(10, 10), c(10, 11), c(10, 12)])
  const yard = await newest(gm, 'gridZone', zonesNow)
  p.check(afterEscape.length === 0 && yard?.cells?.length === 3, 'Escape lets the zone go, and the next stroke paints a new one', { afterEscape, yard })

  // G5: erasing.
  await select(gm, hallId)
  await gm.keyboard.down('Alt')
  await dragThrough(gm, [c(2, 5), c(2, 4)])
  await gm.keyboard.up('Alt')
  const altErased = await savedObj(gm, hallId)
  await optionsButton(gm, 'toggle-eraser').click().catch(() => {})
  await gm.waitForTimeout(scaled(300))
  await select(gm, hallId)
  await clickAt(gm, c(3, 3))
  const clickErased = await savedObj(gm, hallId)
  await select(gm, yard?.id)
  await dragThrough(gm, [c(10, 10), c(10, 11), c(10, 12)])
  const yardGone = !(await savedObj(gm, yard?.id))
  await optionsButton(gm, 'toggle-eraser').click().catch(() => {})
  await gm.waitForTimeout(scaled(300))
  p.check(altErased && !altErased.cells.some(([i, j]) => i === 2 && j >= 4) && clickErased && !clickErased.cells.some(([i, j]) => i === 3 && j === 3) && yardGone,
    'Alt and the Eraser erase cells, and erasing the last cell deletes the zone', { altErased: altErased?.cells, clickErased: clickErased?.cells, yardGone })

  // G5c: Alt still down in Foundry's key state (as after Alt+Tab away and back) does not make a click erase.
  await select(gm, hallId)
  await gm.evaluate(() => game.keyboard.downKeys.add('AltLeft'))
  await clickAt(gm, c(2, 4)).finally(() => gm.evaluate(() => game.keyboard.downKeys.delete('AltLeft')))
  const staleAlt = await savedObj(gm, hallId)
  const paintedStale = !!staleAlt?.cells?.some(([i, j]) => i === 2 && j === 4)
  if (paintedStale) {
    await gm.evaluate(async () => { await canvas.pczm.undo() })
    await gm.waitForTimeout(scaled(500))
  }
  p.check(paintedStale, 'a click paints though Foundry still has Alt down: the click itself says whether to erase', { cells: staleAlt?.cells })

  // G4: the outline.
  await tool(gm, 'drawZone')
  await gridMode(gm, true)
  await gm.evaluate(() => { canvas.pczm.tools.drawZone.activePattern = 'barrier'; canvas.pczm.setSelection() })
  const wallsBefore = await count(gm, 'gridZone')
  await dragThrough(gm, [c(2, 20), c(2, 21)])
  const wall = await newest(gm, 'gridZone', wallsBefore)
  const mid = { x: 21 * SIZE - 3, y: 2 * SIZE + 30, w: 6, h: 40 }
  const outer = { x: 20 * SIZE - 3, y: 2 * SIZE + 30, w: 6, h: 40 }
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(300))
  const outerMid = await maxAlpha(gm, mid)
  const outerEdge = await maxAlpha(gm, outer)
  await select(gm, wall?.id)
  await optionsButton(gm, 'toggle-outline').click().catch(() => {})
  await gm.waitForTimeout(scaled(600))
  const switched = await savedObj(gm, wall?.id)
  await gm.evaluate(() => canvas.pczm.setSelection())
  await gm.waitForTimeout(scaled(300))
  const cellsMid = await maxAlpha(gm, mid)
  p.check(wall && wall.outline === null && outerMid < 40 && outerEdge > 128 && switched?.outline === 'cells' && cellsMid > 128,
    'the outer border leaves the edge between two painted cells undrawn; the Outline toggle draws it, on the selected zone', { wall: wall?.cells, outerMid, outerEdge, outline: switched?.outline, cellsMid })
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(500))
  const unswitched = (await savedObj(gm, wall?.id))?.outline
  await gm.evaluate(() => canvas.pczm.setSelection())
  const wallsNow = await count(gm, 'gridZone')
  await dragThrough(gm, [c(5, 20), c(5, 21)])
  const second = await newest(gm, 'gridZone', wallsNow)
  p.check(unswitched === null && second?.outline === 'cells', 'the outline change is one undo step, and the toggle sets the outline of zones painted next', { unswitched, second: second?.outline })

  // G5b: Shift paints a box.
  await tool(gm, 'drawZone')
  await gridMode(gm, true)
  await gm.evaluate(() => canvas.pczm.setSelection())
  const boxBefore = await count(gm, 'gridZone')
  await gm.keyboard.down('Shift')
  await dragThrough(gm, [c(5, 24), c(6, 26), c(7, 27)])
  await gm.keyboard.up('Shift')
  const box = await newest(gm, 'gridZone', boxBefore)
  const boxCells = []
  for (let i = 5; i <= 7; i++) for (let j = 24; j <= 27; j++) boxCells.push([i, j])
  p.check(key(box?.cells) === key(boxCells), 'a drag with Shift paints a box of cells, corner to corner', { cells: box?.cells })

  // G6: picking and the name's place.
  const shapes = await gm.evaluate(async (api) => {
    const a = eval(api)
    const ring = []
    for (let i = 10; i <= 12; i++) for (let j = 2; j <= 4; j++) if (!(i === 11 && j === 3)) ring.push([i, j])
    const ell = [[14, 2], [15, 2], [16, 2], [17, 2], [17, 3], [17, 4], [17, 5]]
    const parts = [[14, 10], [14, 11], [14, 12], [15, 10], [15, 11], [15, 12], [16, 10], [16, 11], [16, 12], [14, 18]]
    const [r, e, pp] = await a.add([a.gridZone({ cells: ring, name: 'Ring' }), a.gridZone({ cells: ell, name: 'Ell' }), a.gridZone({ cells: parts, name: 'Parts' })])
    return { ring: r, ell: e, parts: pp }
  }, API).catch(err => ({ error: String(err?.message ?? err) }))
  await gm.waitForTimeout(scaled(600))
  await tool(gm, 'selectObject')
  await clickAt(gm, c(11, 3))
  const inHole = await selection(gm)
  await clickAt(gm, c(10, 2))
  const onRing = await selection(gm)
  const names = await gm.evaluate(({ ell, parts }) => {
    const at = (id) => {
      const z = canvas.pczm.objects.find(o => o.id === id)
      const s = z?.nameSprite
      if (!s || s.destroyed) return null
      const o = canvas.grid.getOffset({ x: s.x, y: s.y })
      return [o.i, o.j]
    }
    return { ell: at(ell), parts: at(parts) }
  }, shapes)
  const inEll = names.ell && [[14, 2], [15, 2], [16, 2], [17, 2], [17, 3], [17, 4], [17, 5]].some(([i, j]) => i === names.ell[0] && j === names.ell[1])
  const inBlock = names.parts && names.parts[0] >= 14 && names.parts[0] <= 16 && names.parts[1] >= 10 && names.parts[1] <= 12
  p.check(!shapes.error && inHole.length === 0 && key(onRing) === key([shapes.ring]), "a click in a ring zone's hole picks nothing; a click on its cells picks it", { shapes, inHole, onRing })
  p.check(!!inEll && !!inBlock, "a zone's name sits on one of its cells: inside an L, and in the larger of two parts", names)

  // G7: moves by whole cells.
  const hallBefore = await savedObj(gm, hallId)
  await tool(gm, 'selectObject')
  await clickAt(gm, c(2, 2))
  await dragThrough(gm, [c(2, 2), { x: c(2, 2).x + 60, y: c(2, 2).y }, { x: c(2, 2).x + SIZE + 8, y: c(2, 2).y + 4 }])
  const dragged = await savedObj(gm, hallId)
  const shifted = hallBefore?.cells?.map(([i, j]) => [i, j + 1])
  p.check(hallBefore?.cells?.length > 0 && key(dragged?.cells) === key(shifted), 'a drag with the select tool moves the zone by whole cells', { before: hallBefore?.cells, after: dragged?.cells })
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(500))
  p.check(hallBefore?.cells?.length > 0 && key((await savedObj(gm, hallId))?.cells) === key(hallBefore?.cells), 'one undo puts the dragged zone back')
  await select(gm, hallId)
  await gm.mouse.move(800, 500)
  await gm.keyboard.press('ArrowDown')
  await gm.waitForTimeout(scaled(900))
  const nudged = await savedObj(gm, hallId)
  p.check(nudged?.cells?.length > 0 && key(nudged?.cells) === key(hallBefore?.cells?.map(([i, j]) => [i + 1, j])), 'the down arrow moves the selected zone one cell down', nudged?.cells)
  await select(gm, hallId)
  await clickAt(gm, c(3, 2), { button: 'right' })
  await gm.waitForTimeout(scaled(400))
  const scaleSlider = await gm.locator('.pczm-menu .pczm-menu-scale').count()
  const outlineOption = await menuOption(gm, 'outlineCells').count()
  await closeMenu(gm)
  await select(gm, hallId)
  await gm.mouse.move(800, 500)
  await gm.keyboard.press(']')
  await gm.waitForTimeout(scaled(700))
  const afterGrow = await savedObj(gm, hallId)
  await tool(gm, 'adjustObject')
  await select(gm, hallId)
  await gm.evaluate(() => canvas.pczm.tools.adjustObject?.updateIndicators?.())
  await gm.waitForTimeout(scaled(300))
  // Every handle the adjust tool shows on a grid object is a zone's name (index -1): none is a corner.
  const handles = await gm.evaluate(() => {
    const pts = (canvas.pczm.tools.adjustObject?.adjustmentPoints ?? []).filter(pt => pt.object?.isGrid)
    return { corners: pts.filter(pt => pt.index !== -1).length, names: pts.filter(pt => pt.index === -1).length }
  })
  p.check(scaleSlider === 0 && outlineOption === 1 && key(afterGrow?.cells) === key(nudged?.cells) && handles.corners === 0,
    "a grid zone's menu has the outline choice and no scale slider; ] leaves its cells; the adjust tool shows no corner handles", { scaleSlider, outlineOption, afterGrow: afterGrow?.cells?.length, handles })

  // G8: duplicate and paste land on whole cells.
  const dupBefore = await count(gm, 'gridZone')
  await openMenu(gm, c(3, 2))
  await menuOption(gm, 'duplicate').click().catch(() => {})
  await gm.waitForTimeout(scaled(800))
  const dup = await newest(gm, 'gridZone', dupBefore)
  await closeMenu(gm)
  await select(gm, hallId)
  await gm.mouse.move(800, 500)
  await gm.keyboard.press('Control+c')
  await gm.evaluate(() => canvas.pan({ x: 1234, y: 777, scale: 1 }))
  await gm.waitForTimeout(scaled(300))
  const pasteAt = await gm.evaluate(() => canvas.clientCoordinatesFromCanvas({ x: 1234, y: 777 }))
  await gm.mouse.move(pasteAt.x, pasteAt.y, { steps: 4 })
  const pasteBefore = await count(gm, 'gridZone')
  await gm.keyboard.press('Control+v')
  await gm.waitForTimeout(scaled(800))
  const pasted = await newest(gm, 'gridZone', pasteBefore)
  const hallShape = await shapeOf(gm, nudged?.cells ?? [[0, 0]])
  const whole = (o) => !!o?.cells?.length && o.cells.every(([i, j]) => Number.isInteger(i) && Number.isInteger(j))
  p.check(whole(dup) && whole(pasted) && (await shapeOf(gm, dup.cells)) === hallShape && (await shapeOf(gm, pasted.cells)) === hallShape,
    'Duplicate and paste put the copy on whole cells, the same shape', { dup: dup?.cells, pasted: pasted?.cells })

  // G9: reload.
  await gm.evaluate(async ({ api, id }) => { await eval(api).update({ id, outline: 'cells' }) }, { api: API, id: hallId }).catch(() => {})
  await reload(gm)
  await viewScene(gm, sceneId)
  const reloaded = await gm.evaluate((id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    return o ? { type: o.constructor.type, cells: o.cells, outline: o.outline } : null
  }, hallId)
  p.check(reloaded?.type === 'gridZone' && key(reloaded.cells) === key(nudged?.cells) && reloaded.outline === 'cells' && (await drawnOn(gm, hallId)),
    'a grid zone is drawn again after a reload, with its cells and outline', reloaded)

  // G10: a player sees it; a hidden one is not drawn for them.
  await gm.evaluate(async (name) => { await foundry.documents.User.create({ name, role: 1 }) }, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  const pl = await p.pageAs(PLAYER)
  await viewScene(pl, sceneId)
  await until(pl, (id) => !!canvas.pczm?.objects?.find(o => o.id === id), hallId, { timeout: 20000 })
  const seen = await drawnOn(pl, hallId)
  await gm.evaluate(async ({ api, id }) => { await eval(api).hide(id) }, { api: API, id: hallId }).catch(() => {})
  await pl.waitForTimeout(scaled(1500))
  const hiddenForPlayer = await drawnOn(pl, hallId)
  const hiddenForGm = await gm.evaluate((id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    return o?.border && !o.border.destroyed ? o.border.alpha : null
  }, hallId)
  await gm.evaluate(async ({ api, id }) => { await eval(api).reveal(id) }, { api: API, id: hallId }).catch(() => {})
  p.check(seen && !hiddenForPlayer && hiddenForGm !== null && hiddenForGm < 0.5, 'a player sees a grid zone; hidden, it is not drawn for them and is dimmed for the GM', { seen, hiddenForPlayer, hiddenForGm })
  await pl.close().catch(() => {})

  // G11: the API.
  const api = await gm.evaluate(async ({ api, hexId }) => {
    const a = eval(api)
    const out = {}
    const [z] = await a.add(a.gridZone({ cells: [[20, 1], [20, 2]], name: 'Api', tags: ['x'] }))
    out.zone = a.get(z)
    out.tag = await a.addTag(z, 'wet')
    out.tags = a.get(z)?.tags
    const [ar] = await a.add(a.gridArea({ points: [[150, 1950], [250, 1950]], pattern: 'dots' }))
    out.area = a.get(ar)
    const refuse = async (data) => { try { await a.add(data); return 'saved' } catch (err) { return 'refused' } }
    const big = []
    for (let i = 0; i < 101; i++) for (let j = 0; j < 100; j++) big.push([i, j])
    out.empty = await refuse({ ...a.gridArea({ cells: [[1, 1]] }), cells: [] })
    out.fraction = await refuse({ ...a.gridArea({ cells: [[1, 1]] }), cells: [[1.5, 2]] })
    out.outline = await refuse({ ...a.gridArea({ cells: [[1, 1]] }), outline: 'every' })
    out.tooMany = await refuse({ ...a.gridArea({ cells: [[1, 1]] }), cells: big })
    out.gridless = await (async () => { try { a.gridArea({ cells: [[1, 1]], scene: game.scenes.find(s => s.name.endsWith('grid gridless')) }); return 'built' } catch (err) { return 'refused' } })()
    out.hex = a.gridArea({ cells: [[1, 1]], scene: game.scenes.get(hexId) })?.grid
    return out
  }, { api: API, hexId }).catch(err => ({ error: String(err?.message ?? err) }))
  p.check(!api.error && api.zone?.type === 'gridZone' && key(api.zone.cells) === key([[20, 1], [20, 2]]) && api.tag === true && key(api.tags) === key(['x', 'wet']) &&
    api.area?.type === 'gridArea' && key(api.area.cells) === key([[19, 1], [19, 2]]) && api.hex?.type === 5,
    'the API builds grid zones and areas (from cells, or points turned into cells, on the Scene asked for), and tags work on a grid zone', api)
  p.check(!api.error && api.empty === 'refused' && api.fraction === 'refused' && api.outline === 'refused' && api.tooMany === 'refused' && api.gridless === 'refused',
    'the API refuses no cells, more than 10000, a fractional cell, an unknown outline, and a gridless Scene', api)

  // G15: a grid area, which no tool makes any more: the zone tool still picks it, paints into it and erases it.
  const old = await gm.evaluate(async (api) => { const a = eval(api); return (await a.add(a.gridArea({ cells: [[11, 20], [11, 21]], pattern: 'dots' })))[0] }, API)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id), old)
  await tool(gm, 'drawZone')
  await gridMode(gm, true)
  await gm.evaluate(() => canvas.pczm.setSelection())
  const zonesThen = await count(gm, 'gridZone')
  await clickAt(gm, c(11, 20))
  const oldPicked = await selection(gm)
  await dragThrough(gm, [c(12, 20), c(12, 21)])
  const oldPainted = (await savedObj(gm, old))?.cells
  await gm.keyboard.down('Alt')
  await dragThrough(gm, [c(11, 20), c(11, 21)])
  await gm.keyboard.up('Alt')
  const oldErased = (await savedObj(gm, old))?.cells
  const zonesMade = await count(gm, 'gridZone') - zonesThen
  await gridMode(gm, false)
  p.check(key(oldPicked) === key([old]) && key(oldPainted) === key([[11, 20], [11, 21], [12, 20], [12, 21]]) && key(oldErased) === key([[12, 20], [12, 21]]) && zonesMade === 0,
    'the zone tool picks a grid area, paints into it and erases its cells, and makes no zone over it', { oldPicked, oldPainted, oldErased, zonesMade })

  // G16: a solid grid zone's name, dragged well off the cells it came from.
  const keep = await gm.evaluate(async (api) => { const a = eval(api); return (await a.add(a.gridZone({ cells: [[15, 20], [15, 21]], name: 'Keep', pattern: 'solid', opacity: 1 })))[0] }, API)
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.nameSprite, keep)
  await tool(gm, 'selectObject')
  await clickAt(gm, c(15, 20))
  const nameFill = () => gm.evaluate((id) => { const z = canvas.pczm.objects.find(o => o.id === id); return { fill: String(z?.nameSprite?.style?.fill), offset: z?._dragOffset ? Math.round(z._dragOffset[0]) : 0 } }, keep)
  const still = await nameFill()
  const spot = await gm.evaluate((pt) => canvas.clientCoordinatesFromCanvas(pt), c(15, 20))
  await gm.mouse.move(spot.x, spot.y)
  await gm.mouse.down()
  await gm.mouse.move(spot.x - 200, spot.y, { steps: 12 })
  await gm.mouse.move(spot.x - 420, spot.y, { steps: 12 })
  await gm.waitForTimeout(scaled(300))
  const midDrag = await nameFill()
  await p.shot(gm, 'solid-dragged')
  await gm.mouse.up()
  await gm.waitForTimeout(scaled(600))
  const dropped = await nameFill()
  p.check(Math.abs(midDrag.offset) > 250 && midDrag.fill === still.fill && dropped.fill === still.fill,
    "a solid grid zone's name keeps its white or black while the zone is dragged", { still, midDrag, dropped })

  // G12 (guard): a build that does not know the types keeps them as they were.
  const kept = await gm.evaluate(() => {
    const raw = { id: 'oldGridZone1', type: 'gridZone', isRevealed: true, sort: 99999, cells: [[30, 1], [30, 2]], grid: { type: 1, size: 100 }, outline: null, pattern: 'solid', opacity: null, over: null, color: null, name: 'Old', tags: [], link: null, futureKey: 7 }
    const types = CONFIG.pczm.objectTypes
    const saveA = types.gridArea, saveZ = types.gridZone
    delete types.gridArea; delete types.gridZone
    try {
      const [o] = canvas.pczm.constructor.buildObjects([raw])
      return JSON.stringify(o.serialized) === JSON.stringify(raw)
    } finally {
      if (saveA) types.gridArea = saveA
      if (saveZ) types.gridZone = saveZ
    }
  }).catch(err => String(err?.message ?? err))
  p.check(kept === true, 'a build that does not know grid zones keeps one byte-for-byte when it saves the map', kept)

  // G7b: arrows on a hex grid keep the shape.
  await viewScene(gm, hexId)
  await tool(gm, 'drawZone')
  await gridMode(gm, true)
  await gm.evaluate(() => canvas.pczm.setSelection())
  const hexStart = await gm.evaluate(() => { const g = canvas.grid; return [g.getCenterPoint({ i: 4, j: 4 }), g.getCenterPoint({ i: 4, j: 7 }), g.getCenterPoint({ i: 6, j: 9 })] })
  await dragThrough(gm, hexStart)
  const hexArea = await newest(gm, 'gridZone', 0)
  const connected = await gm.evaluate((cells) => {
    if (!cells?.length) return false
    const Z = CONFIG.pczm.objectTypes.gridArea
    return Z?.geometry ? Z.geometry(cells, { type: canvas.grid.type, size: canvas.grid.size }).rings.length >= 1 &&
      cells.every(([i, j]) => cells.some(([k, l]) => (k !== i || l !== j) && canvas.grid.testAdjacency({ i, j }, { i: k, j: l }))) : false
  }, hexArea?.cells)
  const hexShape = hexArea && await shapeOf(gm, hexArea.cells)
  await select(gm, hexArea?.id)
  await tool(gm, 'selectObject')
  await select(gm, hexArea?.id)
  await gm.mouse.move(800, 500)
  await gm.keyboard.press('ArrowRight')
  await gm.waitForTimeout(scaled(900))
  const hexMoved = await savedObj(gm, hexArea?.id)
  p.check(hexArea?.cells?.length >= 4 && connected && hexMoved && key(hexMoved.cells) !== key(hexArea.cells) && (await shapeOf(gm, hexMoved.cells)) === hexShape,
    'on a hex grid a drag paints touching cells, and the right arrow moves the zone a cell, the shape kept', { cells: hexArea?.cells, moved: hexMoved?.cells })
  const hexCanvas = await gm.evaluate((SIZE) => {
    const Z = CONFIG.pczm.objectTypes.gridZone
    if (!Z?.geometry) return false
    const mine = Z.geometry([[3, 4]], { type: canvas.grid.type, size: SIZE }).rings[0].map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).sort()
    const core = canvas.grid.getVertices({ i: 3, j: 4 }).map(v => `${Math.round(v.x)},${Math.round(v.y)}`).sort()
    return JSON.stringify(mine) === JSON.stringify(core)
  }, SIZE)
  p.check(hexCanvas, 'on a hex grid a cell lies where the canvas grid has it')
  await viewScene(gm, sceneId)

  // G13: Scene changes.
  const resize = await gm.evaluate(async ({ id }) => {
    const before = canvas.pczm.constructor.readFlag(canvas.scene).objects.find(o => o.id === id)
    const d0 = canvas.scene.dimensions
    await canvas.scene.update({ padding: 0.1 }, { autoReposition: true })
    await new Promise(r => setTimeout(r, 1500))
    const d1 = game.scenes.get(canvas.scene.id).dimensions
    const after = canvas.pczm.constructor.readFlag(game.scenes.get(canvas.scene.id)).objects.find(o => o.id === id)
    return { before: before?.cells, after: after?.cells, grid: after?.grid, di: (d1.sceneY - d0.sceneY) / 100, dj: (d1.sceneX - d0.sceneX) / 100 }
  }, { id: shapes.ell }).catch(err => ({ error: String(err?.message ?? err) }))
  await until(gm, (id) => canvas.ready && !!canvas.pczm?.objects?.find(o => o.id === id), shapes.ell, { timeout: 30000 })
  const expected = resize.before?.map(([i, j]) => [i + resize.di, j + resize.dj])
  p.check(!resize.error && (resize.di || resize.dj) && key(resize.after) === key(expected) && resize.grid?.size === SIZE,
    "a Scene resized with autoReposition moves a grid zone's cells by whole cells, on the same grid", resize)

  const notices = await gm.evaluate(async () => {
    const seen = []
    const warn = ui.notifications.warn.bind(ui.notifications), info = ui.notifications.info.bind(ui.notifications)
    ui.notifications.warn = (...args) => { seen.push(String(args[0])); return warn(...args) }
    ui.notifications.info = (...args) => { seen.push(String(args[0])); return info(...args) }
    try {
      await canvas.scene.update({ 'grid.size': 50 })
      await new Promise(r => setTimeout(r, 3000))
    } finally {
      ui.notifications.warn = warn
      ui.notifications.info = info
    }
    return seen
  })
  await until(gm, (id) => canvas.ready && canvas.grid.size === 50 && !!canvas.pczm?.objects?.find(o => o.id === id), shapes.ell, { timeout: 30000 })
  const stayed = await savedObj(gm, shapes.ell)
  p.check(stayed?.grid?.size === SIZE && key(stayed.cells) === key(expected) && notices.some(n => /grid/i.test(n)),
    "a grid size change leaves the grid zones on their own grid, and tells the Gamemaster", { grid: stayed?.grid, notices })
  const ellCentre = await gm.evaluate((cells) => ({ x: cells[0][1] * 100 + 50, y: cells[0][0] * 100 + 50 }), stayed?.cells ?? [[0, 0]])
  await openMenu(gm, ellCentre)
  const fit = menuOption(gm, 'fitGrid')
  const hasFit = (await fit.count()) > 0
  if (hasFit) await fit.click()
  await gm.waitForTimeout(scaled(800))
  await closeMenu(gm)
  const fitted = await savedObj(gm, shapes.ell)
  const bounds = (cells, size) => cells && [Math.min(...cells.map(c => c[0])) * size, Math.min(...cells.map(c => c[1])) * size, (Math.max(...cells.map(c => c[0])) + 1) * size, (Math.max(...cells.map(c => c[1])) + 1) * size]
  p.check(hasFit && fitted?.grid?.size === 50 && fitted.cells.length === (stayed?.cells?.length ?? 0) * 4 && key(bounds(fitted.cells, 50)) === key(bounds(stayed?.cells, SIZE)),
    "\"Fit to the scene's grid\" puts the zone on the new grid, covering the same ground", { hasFit, grid: fitted?.grid, cells: fitted?.cells?.length })

  // G13b: a shape too big for the new grid, the notice's limits, far-apart cells.
  const far = await gm.evaluate(() => {
    const Z = CONFIG.pczm.objectTypes.gridArea
    const t0 = performance.now()
    const out = Z.resampleData({ type: 'gridArea', cells: [[0, 0], [2000, 2000]], grid: { type: 1, size: 100 } }, { type: 1, size: 50 })
    return { ms: Math.round(performance.now() - t0), cells: out?.cells?.length ?? null }
  })
  p.check(far.ms <= 250 && far.cells === 8, 'two far-apart cells are put on a new grid in a quarter second', far)

  const huge = await gm.evaluate(() => {
    const Z = CONFIG.pczm.objectTypes.gridArea
    const t0 = performance.now()
    let out
    try {
      out = Z.resampleData({ type: 'gridArea', cells: [[0, 0]], grid: { type: 2, size: 1e7 } }, { type: 1, size: 100 }) === null ? 'refused' : 'resampled'
    } catch (err) { out = String(err?.message ?? err) }
    return { ms: Math.round(performance.now() - t0), out }
  })
  p.check(huge.ms <= 1000 && huge.out === 'refused', 'a grid area saved with a hex cell far too big for any grid is refused as too big within a second', huge)

  const big = await gm.evaluate(async (api) => {
    const a = eval(api)
    const cells = []
    for (let i = 0; i < 60; i++) for (let j = 0; j < 50; j++) cells.push([i, j])
    const [id] = await a.add({ ...a.gridArea({ cells }), grid: { type: 1, size: 100 } })
    await new Promise(r => setTimeout(r, 1000))
    return id
  }, API)
  const quiet = await gm.evaluate(async () => {
    const seen = []
    const warn = ui.notifications.warn.bind(ui.notifications)
    ui.notifications.warn = (...args) => { seen.push(String(args[0])); return warn(...args) }
    const ours = () => seen.filter(n => /pczm|grid/i.test(n)).length
    try {
      await canvas.scene.update({ 'grid.color': '#ff0000', 'grid.alpha': 0.5 })
      await new Promise(r => setTimeout(r, 2000))
      const look = ours()
      await canvas.scene.update({ 'grid.type': 0 })
      await new Promise(r => setTimeout(r, 3000))
      return { look, gridless: ours() - look, seen }
    } finally {
      ui.notifications.warn = warn
    }
  })
  await until(gm, () => canvas.ready && canvas.grid.type === 0, null, { timeout: 30000 })
  p.check(quiet.look === 0 && quiet.gridless === 0, "the grid notice is not shown for a change of the grid's look, nor when the scene loses its grid", quiet)
  await gm.evaluate(async () => { await canvas.scene.update({ 'grid.type': 1, 'grid.size': 50 }) })
  await until(gm, (id) => canvas.ready && canvas.grid.type === 1 && canvas.grid.size === 50 && !!canvas.pczm?.objects?.find(o => o.id === id), big, { timeout: 30000 })

  await gm.evaluate(() => {
    window.__pczmSeen = []
    const warn = ui.notifications.warn.bind(ui.notifications)
    window.__pczmRestore = () => { ui.notifications.warn = warn }
    ui.notifications.warn = (...args) => { window.__pczmSeen.push(String(args[0])); return warn(...args) }
  })
  await openMenu(gm, { x: 2450, y: 1850 })
  const bigFit = menuOption(gm, 'fitGrid')
  const bigHasFit = (await bigFit.count()) > 0
  if (bigHasFit) await bigFit.click()
  await gm.waitForTimeout(scaled(800))
  await closeMenu(gm)
  const bigSeen = await gm.evaluate(() => { window.__pczmRestore?.(); return window.__pczmSeen ?? [] })
  const bigAfter = await savedObj(gm, big)
  p.check(bigHasFit && bigAfter?.grid?.size === 100 && bigAfter.cells.length === 3000 && bigSeen.some(n => /tooMany|at most/i.test(n)),
    'Fit refuses a grid area that would need more than 10000 cells of the new grid, says so, and leaves it whole',
    { bigHasFit, grid: bigAfter?.grid, cells: bigAfter?.cells?.length, seen: bigSeen })

  const bigMoved = await gm.evaluate(async (id) => {
    await canvas.scene.update({ padding: 0.2 }, { autoReposition: true })
    await new Promise(r => setTimeout(r, 1500))
    const o = canvas.pczm.constructor.readFlag(game.scenes.get(canvas.scene.id)).objects.find(o => o.id === id)
    return { grid: o?.grid, cells: o?.cells?.length }
  }, big).catch(err => ({ error: String(err?.message ?? err) }))
  await until(gm, (id) => canvas.ready && !!canvas.pczm?.objects?.find(o => o.id === id), big, { timeout: 30000 })
  p.check(!bigMoved.error && bigMoved.grid?.size === 100 && bigMoved.cells === 3000,
    'a Scene resize that would put a grid area on more than 10000 cells of the new grid leaves it on its own grid, whole', bigMoved)
  await gm.evaluate(async ({ api, id }) => { await eval(api).delete(id) }, { api: API, id: big })

  // G13c: a grid size change that also moves the Scene (its padding is whole cells) leaves the grid areas on their own grid.
  const resized = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [id] = await a.add(a.gridArea({ cells: [[3, 3], [3, 4], [4, 3]] }))
    await new Promise(r => setTimeout(r, 1000))
    const d0 = canvas.scene.dimensions
    await canvas.scene.update({ 'grid.size': 70 }, { autoReposition: true })
    await new Promise(r => setTimeout(r, 1500))
    const scene = game.scenes.get(canvas.scene.id)
    const o = canvas.pczm.constructor.readFlag(scene).objects.find(o => o.id === id)
    return { id, moved: [scene.dimensions.sceneX - d0.sceneX, scene.dimensions.sceneY - d0.sceneY], grid: o?.grid, cells: o?.cells?.length }
  }, API).catch(err => ({ error: String(err?.message ?? err) }))
  await until(gm, () => canvas.ready && canvas.grid.size === 70, null, { timeout: 30000 }).catch(() => {})
  p.check(!resized.error && !!(resized.moved?.[0] || resized.moved?.[1]) && resized.grid?.size === 50 && resized.cells === 3,
    'a grid size change that also moves the Scene leaves a grid area on its own grid, whole', resized)
  await gm.evaluate(async ({ api, id }) => {
    if (id) await eval(api).delete(id)
    await canvas.scene.update({ 'grid.size': 50 })
  }, { api: API, id: resized.id ?? null })
  await until(gm, () => canvas.ready && canvas.grid.size === 50, null, { timeout: 30000 }).catch(() => {})

  // G14: a large area redraws within a frame.
  const perf = await gm.evaluate(async (api) => {
    const a = eval(api)
    const cells = []
    for (let i = 0; i < 70; i++) for (let j = 1; j < 71; j++) cells.push([i, j])
    const Z = CONFIG.pczm.objectTypes.gridArea
    const t0 = performance.now()
    Z.geometry(cells, { type: canvas.grid.type, size: canvas.grid.size }).rings
    const geometryMs = performance.now() - t0
    await a.add(a.gridArea({ cells, pattern: 'dots' }))
    await new Promise(r => setTimeout(r, 1000))
    canvas.pczm.redraw(false)
    const times = []
    for (let k = 0; k < 12; k++) {
      const s = performance.now()
      canvas.pczm.redraw(false)
      times.push(performance.now() - s)
    }
    times.sort((x, y) => x - y)
    return { geometryMs: Math.round(geometryMs), redrawMs: Math.round(times[6] * 10) / 10 }
  }, API).catch(err => ({ error: String(err?.message ?? err) }))
  console.log(`  note  70 x 70 grid area: geometry ${perf.geometryMs} ms, quick redraw ${perf.redrawMs} ms`)
  p.check(!perf.error && perf.geometryMs <= 250 && perf.redrawMs <= 16, 'a 70 x 70 grid area is worked out in a quarter second and redraws within a frame', perf)

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
