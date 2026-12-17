#!/usr/bin/env node
// dev:textbox: the box a label is written in, with the text's look; a new zone opens none.
// - The text tool's box has the font (a dropdown), the size (0.5 to 12), bold and italic, plain the first
//   time. The text being written is shown in them. Enter makes the label with them, as one undo step;
//   Shift+Enter is a new line. A line under them says that a right-click on the text has more, and names what
//   the menu has; it wraps in the box's own width.
// - The next new label starts with the last one's look, until the page is reloaded; a closed box changes
//   nothing. A label written on a symbol sits clear of it at its own font and size.
// - A double-click on a label opens the box with that label's look; changing text and look is one undo step
//   (none when nothing changed), and does not change what the next new label starts with.
// - A new zone goes straight on the map with no box to answer, however it is drawn (a drag, corner by corner,
//   an ellipse, cells of the grid): one, unnamed and plain, selected, one undo step, the zone tool still
//   picked. A right-click names it, tags it and sets its font and name size there; the next zone is plain again.
import { clickAt, dragThrough, moduleWarnings, probe, probeScene, reload, scaled, sweep, tool, until, viewScene } from './lib.mjs'

const p = probe('dev:textbox', { watchdogMs: 480000 })
const API = "game.modules.get('point-crawl-and-zone-maps').api"
const TEXT = 'textarea.pczm-text-content'
const TOWN = { x: 1500, y: 500 }

const all = (page) => page.evaluate(() => canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? [])
const savedObj = async (page, id) => (await all(page)).find(o => o.id === id) ?? null
const edits = (page) => page.evaluate(() => canvas.pczm.undoHistory.length)
/** What the open box shows, or null when there is none. */
const box = (page) => page.evaluate((TEXT) => {
  const t = document.querySelector(TEXT), form = t?.closest('form')
  if (!form) return null
  const font = form.querySelector('select[name="font"]'), size = form.querySelector('[name="size"]')
  const check = (name) => form.querySelector(`input[name="${name}"]`)?.checked ?? null
  const css = getComputedStyle(t)
  return {
    text: t.value,
    font: font ? font.value : null,
    fonts: font ? [...font.options].map(o => o.value) : null,
    size: size ? Number(size.value) : null,
    range: size ? [Number(size.getAttribute('min')), Number(size.getAttribute('max'))] : null,
    bold: check('bold'),
    italic: check('italic'),
    labels: [...form.querySelectorAll('label')].map(l => l.textContent.trim()).filter(s => s),
    shown: { face: css.fontFamily.replaceAll('"', '').split(',')[0].trim(), weight: Number(css.fontWeight), style: css.fontStyle }
  }
}, TEXT)
/** The open box's line about the right-click menu, and the box's width with and without it. */
const hintOf = (page) => page.evaluate((TEXT) => {
  const form = document.querySelector(TEXT)?.closest('form'), hint = form?.querySelector('.hint')
  if (!hint) return null
  const app = form.closest('.application'), seen = hint.getBoundingClientRect(), width = app.offsetWidth
  hint.style.display = 'none'
  const without = app.offsetWidth
  hint.style.display = ''
  return { text: hint.textContent.trim(), height: seen.height, width, without }
}, TEXT)
const waitBox = (page) => page.waitForSelector(TEXT, { timeout: scaled(10000) }).then(() => page.waitForTimeout(scaled(300)))
/** Set what is given of the open box's fields, as a user does (those that are not there are left). */
const setLook = async (page, { text, font, size, bold, italic }) => {
  if (text !== undefined) await page.fill(TEXT, text)
  const list = page.locator(`form:has(${TEXT}) select[name="font"]`)
  if (font !== undefined && await list.count()) await list.selectOption(font)
  const number = page.locator(`form:has(${TEXT}) [name="size"] input[type="number"]`)
  if (size !== undefined && await number.count()) { await number.fill(String(size)); await number.press('Tab') }
  for (const [name, on] of [['bold', bold], ['italic', italic]]) {
    const field = page.locator(`form:has(${TEXT}) input[name="${name}"]`)
    if (on !== undefined && await field.count()) await field.setChecked(on, { force: true })
  }
  await page.waitForTimeout(scaled(150))
}
const enter = async (page) => { await page.focus(TEXT); await page.keyboard.press('Enter'); await page.waitForTimeout(scaled(900)) }
const escape = async (page) => { await page.focus(TEXT).catch(() => {}); await page.keyboard.press('Escape'); await page.waitForTimeout(scaled(700)) }
/** Open the text tool's box at a point; the newest object afterwards. */
const openAt = async (page, point) => { await tool(page, 'drawText'); await page.evaluate(() => canvas.pczm.setSelection()); await clickAt(page, point); await waitBox(page) }
const fresh = async (page, known) => (await all(page)).filter(o => !known.includes(o.id))
const idsOf = async (page) => (await all(page)).map(o => o.id)
const is = (b, font, size, bold, italic) => !!b && b.font === font && b.size === size && b.bold === bold && b.italic === italic
const styleOf = (page, id) => page.evaluate((id) => {
  const s = canvas.pczm.objects.find(o => o.id === id)?.sprite?.style
  return s ? { font: [].concat(s.fontFamily)[0].replaceAll('"', ''), px: s.fontSize, weight: s.fontWeight, style: s.fontStyle } : null
}, id)

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'textbox', { grid: { type: 1, size: 100 } })
  const fonts = await gm.evaluate(() => [...CONFIG.pczm.labelFonts])
  const [town] = await gm.evaluate(async ({ api, TOWN }) => { const a = eval(api); return a.add(a.symbol({ x: TOWN.x, y: TOWN.y, symbol: 'minor-site' })) }, { api: API, TOWN })

  // T1: the box, plain, and the text shown as it will be.
  await openAt(gm, { x: 500, y: 300 })
  const b0 = await box(gm)
  await setLook(gm, { text: 'Greyhaven', font: 'Orbitron', size: 3, bold: true })
  const b1 = await box(gm)
  await p.shot(gm, 'label-box')
  p.check(is(b0, '', 1, false, false) && JSON.stringify(b0.fonts) === JSON.stringify(['', ...fonts]) && JSON.stringify(b0.range) === '[0.5,12]' && b0.labels.length >= 4 && !b0.labels.some(l => l.includes('pczm.')),
    "the text tool's box has the font, the size from 0.5 to 12, bold and italic, all plain the first time", b0)
  const hint = await hintOf(gm)
  p.check(/right-click/i.test(hint?.text ?? '') && hint.height > 0 && Math.abs(hint.width - hint.without) <= 1,
    'the box says that a right-click on the text has more options, in its own width', hint)
  p.check(b1?.shown.face === 'Orbitron' && b1.shown.weight >= 600 && b1.shown.style === 'normal', 'the text being written is shown in the font and style picked', b1?.shown)

  // T2: Enter makes the label, one undo step.
  let known = await idsOf(gm)
  const e0 = await edits(gm)
  await enter(gm)
  const [first] = await fresh(gm, known)
  const e1 = await edits(gm), s1 = first && await styleOf(gm, first.id)
  p.check(first?.text === 'Greyhaven' && first.font === 'Orbitron' && first.size === 3 && first.style === 'bold' && s1?.font === 'Orbitron' && s1.px === 108 && s1.weight === 'bold' && e1 === e0 + 1,
    'Enter makes the label in the font, size and style picked, as one undo step', { saved: first && [first.text, first.font, first.size, first.style], drawn: s1, edits: e1 - e0 })

  // What the line names is in the label's menu, with the text tool still picked.
  await clickAt(gm, { x: 500, y: 300 }, { button: 'right' })
  await gm.waitForSelector('.pczm-menu', { timeout: scaled(5000) }).catch(() => {})
  const menu = await gm.evaluate(() => {
    const m = document.querySelector('.pczm-menu')
    return m ? { color: m.querySelectorAll('[data-action="selectColor"]').length > 1, opacity: !!m.querySelector('[name="objectOpacity"]'), rotation: !!m.querySelector('[name="rotation"]') } : null
  })
  if (menu) { await gm.keyboard.press('Escape'); await gm.waitForTimeout(scaled(400)) }
  p.check(!!menu && Object.entries(menu).every(([name, there]) => there && (hint?.text ?? '').includes(name)),
    "the options the box's line names are in the label's right-click menu", { menu, line: hint?.text })

  // T3: the next one starts with that look; a closed box changes nothing; Shift+Enter is a new line.
  await openAt(gm, { x: 500, y: 700 })
  const b2 = await box(gm)
  await setLook(gm, { text: 'Not this', font: 'VT323', size: 5, italic: true })
  known = await idsOf(gm)
  await escape(gm)
  const none = (await fresh(gm, known)).length
  await openAt(gm, { x: 500, y: 700 })
  const b3 = await box(gm)
  await gm.focus(TEXT)
  await gm.keyboard.type('Far')
  await gm.keyboard.press('Shift+Enter')
  await gm.keyboard.type('Mill')
  await enter(gm)
  const [second] = await fresh(gm, known)
  p.check(is(b2, 'Orbitron', 3, true, false) && none === 0 && is(b3, 'Orbitron', 3, true, false) && second?.font === 'Orbitron' && second.size === 3 && second.style === 'bold' && second.text === 'Far\nMill',
    'the next new label starts with the last look, a box closed without one changes nothing, and Shift+Enter makes a new line', { b2, none, b3, second: second && [second.text, second.font, second.size, second.style] })

  // T4: on a symbol, clear of it at its own font and size.
  known = await idsOf(gm)
  await openAt(gm, TOWN)
  await setLook(gm, { text: 'Town', font: 'VT323', size: 4, bold: false })
  await enter(gm)
  const [named] = await fresh(gm, known)
  const gap = named && await gm.evaluate(({ id, town }) => {
    const o = canvas.pczm.objects.find(o => o.id === id), t = canvas.pczm.objects.find(o => o.id === town)
    const s = new foundry.canvas.containers.PreciseText(o.text, { fontFamily: ['VT323', 'serif'], fontSize: 36, align: 'center' })
    const h = s.getLocalBounds().height
    s.destroy(true)
    return { offset: o.offset[1], want: -(t.textAscent + h * 4 / 2), plain: -(t.textAscent + h / 2) }
  }, { id: named.id, town })
  p.check(named?.point.sourceId === town && named.size === 4 && Math.abs(gap.offset - gap.want) < 0.6, 'a label written on a symbol sits clear of it at its own font and size', { named: named && [named.point.sourceId, named.font, named.size], gap })

  // T5: a double-click opens the label's own look, and a change is one edit.
  const firstAt = { x: 500, y: 300 }
  await tool(gm, 'selectObject')
  await clickAt(gm, firstAt, { clicks: 2 })
  await waitBox(gm)
  const b4 = await box(gm)
  const e2 = await edits(gm)
  await setLook(gm, { text: 'Greyhaven II', font: '', size: 2, bold: false, italic: true })
  await enter(gm)
  const e3 = await edits(gm), changed = first && await savedObj(gm, first.id)
  await gm.evaluate(async () => { await canvas.pczm.undo() })
  await gm.waitForTimeout(scaled(600))
  const back = first && await savedObj(gm, first.id)
  p.check(b4?.text === 'Greyhaven' && is(b4, 'Orbitron', 3, true, false) && changed?.text === 'Greyhaven II' && changed.font === null && changed.size === 2 && changed.style === 'italic' && e3 === e2 + 1 &&
    back?.text === 'Greyhaven' && back.font === 'Orbitron' && back.size === 3 && back.style === 'bold',
  "a double-click on a label opens the box with its own look; its text and look change as one edit, and one undo puts both back",
  { box: b4, changed: changed && [changed.text, changed.font, changed.size, changed.style], back: back && [back.text, back.font, back.size, back.style], edits: e3 - e2 })
  await clickAt(gm, firstAt, { clicks: 2 })
  await waitBox(gm)
  const e4 = await edits(gm)
  await enter(gm)
  const e5 = await edits(gm)
  await openAt(gm, { x: 2500, y: 300 })
  const b5 = await box(gm)
  await escape(gm)
  p.check(e5 === e4 && is(b5, 'VT323', 4, false, false), 'Enter with nothing changed is no edit, and editing a label leaves the next new one starting as the last new one', { edits: e5 - e4, next: b5 })

  // T6: a new zone goes straight on the map, however it is drawn.
  const option = (name) => gm.locator(`#pczm-tool-options [data-action="${name}"]`).first().click()
  /** What drawing a zone comes to: whether a box opened (closed here), and what it put on the map. */
  const drawn = async (draw) => {
    known = await idsOf(gm)
    await gm.evaluate(() => canvas.pczm.setSelection())
    const was = await edits(gm)
    await draw()
    await gm.waitForTimeout(scaled(900))
    const opened = await box(gm) !== null
    const shown = await gm.evaluate(() => ({ selection: canvas.pczm.selection.map(o => o.id), tool: game.activeTool }))
    if (opened) await escape(gm)
    const made = await fresh(gm, known), z = made[0]
    return { opened, made: made.length, type: z?.type, look: z && [z.name, z.tags?.length ?? 0, z.font, z.nameSize], edits: await edits(gm) - was, selected: !!z && shown.selection.join() === z.id, tool: shown.tool, id: z?.id }
  }
  const straight = (d, type) => !d.opened && d.made === 1 && d.type === type && JSON.stringify(d.look) === '["",0,null,null]' && d.edits === 1 && d.selected && d.tool === 'drawZone'
  await tool(gm, 'drawZone')
  const rectangle = await drawn(() => dragThrough(gm, [{ x: 300, y: 1000 }, { x: 600, y: 1200 }, { x: 900, y: 1400 }]))
  await p.shot(gm, 'new-zone')
  const corners = await drawn(async () => {
    for (const pt of [{ x: 1000, y: 1000 }, { x: 1400, y: 1000 }, { x: 1200, y: 1400 }]) await clickAt(gm, pt)
    await gm.keyboard.press('Enter')
  })
  await option('toggle-ellipse')
  const ellipse = await drawn(() => dragThrough(gm, [{ x: 1500, y: 1000 }, { x: 1700, y: 1200 }, { x: 1900, y: 1400 }]))
  await option('toggle-ellipse')
  await option('toggle-grid')
  const cells = await drawn(() => dragThrough(gm, [{ x: 2150, y: 1050 }, { x: 2250, y: 1050 }, { x: 2350, y: 1050 }]))
  await option('toggle-grid')
  p.check(straight(rectangle, 'zone') && straight(corners, 'zone') && straight(ellipse, 'zone') && straight(cells, 'gridZone'),
    'a zone goes straight on the map, with no box to answer, as a rectangle, corner by corner, an ellipse or cells: one, unnamed and plain, selected, one undo step, the zone tool still picked',
    { rectangle, corners, ellipse, cells })

  // T7: named and tagged from its right-click menu, in the zone tool; the next one is plain again.
  const e6 = await edits(gm)
  await clickAt(gm, { x: 600, y: 1300 }, { button: 'right' })
  const field = (name) => gm.locator(`.pczm-menu [name="${name}"]`).first()
  await field('zoneName').waitFor({ timeout: scaled(8000) })
  for (const [name, text] of [['zoneName', 'Hall'], ['zoneTag', 'dark']]) {
    await field(name).fill(text)
    await field(name).press('Enter')
    await gm.waitForTimeout(scaled(700))
  }
  await field('font').selectOption('IM Fell English')
  await gm.waitForTimeout(scaled(700))
  await p.shot(gm, 'named-zone')
  await gm.mouse.move(5, 5, { steps: 4 })
  await gm.waitForTimeout(scaled(400))
  const hall = rectangle.id && await savedObj(gm, rectangle.id), e7 = await edits(gm)
  const still = await gm.evaluate(() => ({ tool: game.activeTool, menu: !!document.querySelector('.pczm-menu') }))
  const next = await drawn(() => dragThrough(gm, [{ x: 300, y: 1500 }, { x: 600, y: 1600 }, { x: 900, y: 1800 }]))
  p.check(hall?.name === 'Hall' && hall.tags.join() === 'dark' && hall.font === 'IM Fell English' && e7 === e6 + 3 && still.tool === 'drawZone' && !still.menu && straight(next, 'zone'),
    'a right-click on the new zone names it, tags it and sets its font, each one undo step, with the zone tool still picked; the next zone is plain again',
    { hall: hall && [hall.name, hall.tags, hall.font], edits: e7 - e6, still, next })

  // T8: plain again after a reload; the labels keep theirs.
  await reload(gm)
  await viewScene(gm, sceneId)
  await openAt(gm, { x: 2500, y: 300 })
  const b6 = await box(gm)
  await escape(gm)
  const kept = named && await savedObj(gm, named.id)
  p.check(is(b6, '', 1, false, false) && kept?.font === 'VT323' && kept.size === 4, 'after a reload a new label starts plain again, and the labels written keep their look', { box: b6, kept: kept && [kept.font, kept.size] })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
