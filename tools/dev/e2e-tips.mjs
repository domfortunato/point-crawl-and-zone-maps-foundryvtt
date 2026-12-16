#!/usr/bin/env node
// dev:tips: the tips in the interface, and that what they say is so.
// - Hovering one of the eight tools, or Keep links, on the left bar shows Foundry's tool card: its name with the
//   key that picks it now (a changed key shows), and its main actions. The floating palette shows the same cards.
//   With Foundry's Show Toolclips off, both show the plain name. A player's select card leaves out R and H.
// - The box a zone is named in says what its right-click menu has and how its name is moved; the menu has them.
// - The right-click menu's tooltips name a key only while the tool in use acts on it: R, H, ] and [ with the
//   select tool, ] and [ with the text tool, none with the symbol tool.
// - Keep links on: moving a symbol takes its line and its label along. Off: a moved symbol leaves its line, a
//   moved label leaves its symbol.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, scaled, sweep, tool, unpaused, until, viewScene } from './lib.mjs'

const p = probe('dev:tips', { watchdogMs: 420000 })
const MODULE_ID = 'point-crawl-and-zone-maps'
const API = `game.modules.get('${MODULE_ID}').api`
const PLAYER = `${PROBE_TAG} Tips Player`
const TEXT = 'textarea.pczm-text-content'
const KEYS = { selectObject: 'V', adjustObject: 'A', drawLine: 'L', drawSymbol: 'S', drawWaypoint: 'W', drawZone: 'Z', drawText: 'T', drawImage: 'G', adjustLinked: 'N' }
const BAR = '#scene-controls-tools', PALETTE = '#pczm-palette'

/** Hover a tool's button and read the tooltip it brings: a card's heading and items, or plain text. */
const hover = async (page, where, name) => {
  await page.mouse.move(800, 500)
  await page.waitForTimeout(scaled(250))
  const button = `${where} [data-tool="${name}"]`
  await page.locator(button).first().hover({ timeout: 8000 })
  await until(page, (button) => !!game.tooltip.element && game.tooltip.element === document.querySelector(button) && !!game.tooltip.tooltip.textContent.trim(), button, { timeout: 4000 }).catch(() => {})
  return page.evaluate((button) => {
    const tip = game.tooltip.element === document.querySelector(button) ? game.tooltip.tooltip : null
    const card = tip?.querySelector('.toolclip')
    const r = tip?.getBoundingClientRect()
    return {
      heading: card?.querySelector('h4')?.textContent.trim() ?? null,
      items: card ? [...card.querySelectorAll('p:not(.faint)')].map(el => el.textContent.replace(/\s+/g, ' ').trim()) : [],
      text: tip?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      onScreen: !!r && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth
    }
  }, button)
}
const raw = (s) => /pczm\.|[{}]|undefined|<span/.test(s ?? '')
const isCard = (c, key) => !!c?.heading?.endsWith(`(${key})`) && c.items.length >= 2 && c.items.length <= 7 && c.onScreen && !raw(c.text)
const bad = (cards) => Object.fromEntries(Object.entries(cards).filter(([name, c]) => !isCard(c, KEYS[name])))
const savedObj = (page, id) => page.evaluate((id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, id)
/** The open right-click menu's tooltips (as shown, localised), by what they are on. */
const menuTips = async (page, point) => {
  await clickAt(page, point, { button: 'right' })
  await page.waitForSelector('.pczm-menu', { timeout: scaled(6000) }).catch(() => {})
  await page.waitForTimeout(scaled(300))
  const tips = await page.evaluate(() => {
    const m = document.querySelector('.pczm-menu')
    if (!m) return null
    const tip = (el) => el ? game.i18n.localize(el.closest('[data-tooltip]').dataset.tooltip) : null
    return {
      hide: tip(m.querySelector('[data-option="left"]')), reveal: tip(m.querySelector('[data-option="right"]')),
      size: tip(m.querySelector('input[name="size"]')), scale: tip(m.querySelector('input[name="scale"]')),
      tags: !!m.querySelector('input[name="zoneTag"]'), color: m.querySelectorAll('[data-action="selectColor"]').length, pattern: m.querySelectorAll('[data-action="selectLook"]').length
    }
  })
  if (tips) { await page.keyboard.press('Escape'); await page.waitForTimeout(scaled(400)) }
  return tips
}

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'tips')
  p.cleanup(() => gm.evaluate(async (id) => {
    await game.settings.set(id, 'floatingPalette', false)
    await game.settings.set(id, 'palettePosition', {})
    await game.settings.set('core', 'showToolclips', true)
    await game.settings.set(id, 'editors', [])
    await game.keybindings.set(id, 'drawTextTool', [{ key: 'KeyT' }])
    if (canvas.pczm) ui.controls.activate({ toggles: { adjustLinked: true } })
  }, MODULE_ID).catch(() => {}))
  await tool(gm, 'selectObject')

  // I1: the cards on the left bar.
  const cards = {}
  for (const name of Object.keys(KEYS)) cards[name] = await hover(gm, BAR, name)
  await p.shot(gm, 'card-links')
  await hover(gm, BAR, 'drawText')
  await p.shot(gm, 'card-text')
  await hover(gm, BAR, 'selectObject')
  await p.shot(gm, 'card-select')
  p.check(Object.keys(bad(cards)).length === 0, 'each of the eight tools, and Keep links, has a card on the left bar: its name with its key, and its main actions', { wrong: bad(cards) })
  for (const [name, c] of Object.entries(cards)) console.log(`  note  ${c.heading ?? name}: ${c.items.join(' | ')}`)

  // I2: a changed key, and none.
  await gm.evaluate(async (id) => { await game.keybindings.set(id, 'drawTextTool', [{ key: 'KeyX' }]) }, MODULE_ID)
  await gm.waitForTimeout(scaled(500))
  const changed = await hover(gm, BAR, 'drawText')
  await gm.evaluate(async (id) => { await game.keybindings.set(id, 'drawTextTool', []) }, MODULE_ID)
  await gm.waitForTimeout(scaled(500))
  const none = await hover(gm, BAR, 'drawText')
  await gm.evaluate(async (id) => { await game.keybindings.set(id, 'drawTextTool', [{ key: 'KeyT' }]) }, MODULE_ID)
  await gm.waitForTimeout(scaled(500))
  p.check(changed.heading?.endsWith('(X)') && !!none.heading && !none.heading.includes('(') && !raw(none.text), "a tool's card shows the key it has now, and no brackets when it has none", { changed: changed.heading, none: none.heading })

  // I3: the palette, and Foundry's setting off.
  await gm.evaluate(async (id) => { await game.settings.set(id, 'floatingPalette', true) }, MODULE_ID)
  await until(gm, () => !!document.querySelector('#pczm-palette'))
  await gm.waitForTimeout(scaled(400))
  const inPalette = {}
  for (const name of Object.keys(KEYS)) inPalette[name] = await hover(gm, PALETTE, name)
  await p.shot(gm, 'card-palette')
  const same = Object.keys(KEYS).every(name => inPalette[name].text === cards[name].text)
  p.check(Object.keys(bad(inPalette)).length === 0 && same, 'the floating palette shows the same cards', { wrong: bad(inPalette), same })
  await gm.evaluate(async () => { await game.settings.set('core', 'showToolclips', false); await ui.controls.render() })
  await gm.waitForTimeout(scaled(600))
  const plainPalette = await hover(gm, PALETTE, 'drawText')
  await gm.evaluate(async (id) => { await game.settings.set(id, 'floatingPalette', false) }, MODULE_ID)
  await gm.waitForTimeout(scaled(500))
  const plainBar = await hover(gm, BAR, 'drawText')
  await gm.evaluate(async () => { await game.settings.set('core', 'showToolclips', true); await ui.controls.render() })
  await gm.waitForTimeout(scaled(500))
  const name = await gm.evaluate(() => game.i18n.localize('pczm.tools.drawText'))
  p.check(plainPalette.heading === null && plainPalette.text === name && plainBar.heading === null && plainBar.text === name, "with Foundry's Show Toolclips off, both show the tool's plain name", { palette: plainPalette.text, bar: plainBar.text })

  // I4: the zone's box, and the menu it tells of.
  await tool(gm, 'drawZone')
  await dragThrough(gm, [{ x: 1400, y: 300 }, { x: 1700, y: 500 }, { x: 2000, y: 700 }])
  await gm.waitForSelector(TEXT, { timeout: scaled(10000) })
  await gm.waitForTimeout(scaled(300))
  const line = await gm.evaluate((TEXT) => {
    const form = document.querySelector(TEXT).closest('form'), hint = form.querySelector('.hint'), app = form.closest('.application')
    if (!hint) return null
    const width = app.offsetWidth
    hint.style.display = 'none'
    const without = app.offsetWidth
    hint.style.display = ''
    return { text: hint.textContent.trim(), width, without }
  }, TEXT)
  await gm.fill(TEXT, 'Yard')
  await p.shot(gm, 'zone-box')
  await gm.keyboard.press('Enter')
  await gm.waitForTimeout(scaled(900))
  await tool(gm, 'selectObject')
  const zoneMenu = await menuTips(gm, { x: 1500, y: 400 })
  p.check(['right-click', 'tags', 'color', 'pattern', '(A)'].every(w => line?.text.toLowerCase().includes(w.toLowerCase())) && !raw(line.text) && Math.abs(line.width - line.without) <= 1 && zoneMenu?.tags && zoneMenu.color > 1 && zoneMenu.pattern > 1,
    "a zone's box says its right-click menu has tags, color and pattern, which it has, and that the adjust tool moves its name, in the box's own width", { line, zoneMenu })
  p.check(zoneMenu?.scale?.includes(']') && zoneMenu.scale.includes('[') && zoneMenu.hide?.endsWith('(H)') && zoneMenu.reveal?.endsWith('(R)'), "a zone's menu names the keys for its size, hiding and revealing", zoneMenu)

  // I5: the menu's keys, tool by tool.
  const ids = await gm.evaluate(async (api) => {
    const a = eval(api)
    return a.add([
      a.symbol({ id: 'tipsSymbolA', x: 500, y: 400, symbol: 'major-site' }), a.symbol({ id: 'tipsSymbolB', x: 900, y: 400, symbol: 'minor-site' }),
      a.line({ id: 'tipsLine', from: 'tipsSymbolA', to: 'tipsSymbolB', style: 'major' }), a.label({ id: 'tipsLabel', on: 'tipsSymbolA', text: 'Harbour', offset: [0, -130] })
    ])
  }, API)
  const [A, , L, T] = ids
  await until(gm, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, T)
  const tips = {}
  for (const t of ['selectObject', 'drawText', 'drawSymbol']) {
    await tool(gm, t)
    tips[t] = await menuTips(gm, { x: 500, y: 270 })
  }
  const s = tips.selectObject, t = tips.drawText, d = tips.drawSymbol
  const sized = (m) => !!m?.size?.includes(']') && m.size.includes('[')
  const keyed = (m) => !!m?.hide?.includes('(H)') && m.reveal.includes('(R)')
  p.check(sized(s) && keyed(s) && sized(t) && !keyed(t) && !!d?.size && !sized(d) && !keyed(d) && Object.values(tips).every(m => !raw(`${m.hide}${m.reveal}${m.size}`)),
    'the right-click menu names a key only while the tool in use acts on it', tips)
  // And there they act: ] makes the label bigger with the text tool.
  await tool(gm, 'drawText')
  await clickAt(gm, { x: 500, y: 270 })
  const size0 = (await savedObj(gm, T)).size ?? 1
  await gm.keyboard.press(']')
  await gm.waitForTimeout(scaled(700))
  const size1 = (await savedObj(gm, T)).size ?? 1
  p.check(size1 > size0, 'and ] makes a label bigger with the text tool', { size0, size1 })

  // I6: what the Keep links card says.
  const links = cards.adjustLinked
  const move = async (from, to) => { await tool(gm, 'selectObject'); await gm.evaluate(() => canvas.pczm.setSelection()); await clickAt(gm, from); await dragThrough(gm, [from, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, to]); await gm.waitForTimeout(scaled(800)) }
  const places = () => gm.evaluate(({ A, L, T }) => {
    const of = (id) => canvas.pczm.objects.find(o => o.id === id)
    return { symbol: of(A).point.point.map(Math.round), line: of(L).points[0].point.map(Math.round), label: of(T).point.point.map(Math.round), lineLinked: !!of(L).points[0].sourceObject, labelLinked: !!of(T).point.sourceObject }
  }, { A, L, T })
  await move({ x: 500, y: 400 }, { x: 500, y: 600 })
  const on = await places()
  await gm.evaluate(() => ui.controls.activate({ toggles: { adjustLinked: false } }))
  await gm.waitForTimeout(scaled(400))
  await move({ x: 500, y: 600 }, { x: 500, y: 900 })
  const off = await places()
  const at = await gm.evaluate((T) => { const s = canvas.pczm.objects.find(o => o.id === T).sprite; return { x: s.x, y: s.y } }, T)
  await move(at, { x: at.x + 300, y: at.y })
  const loose = await places()
  await gm.evaluate(() => ui.controls.activate({ toggles: { adjustLinked: true } }))
  p.check(on.symbol[1] > 550 && on.line[1] === on.symbol[1] && on.label[1] === on.symbol[1] && on.lineLinked && on.labelLinked &&
    off.symbol[1] > 850 && off.line[1] === on.symbol[1] && !off.lineLinked && !loose.labelLinked && links.items.some(i => /^On:/.test(i)) && links.items.some(i => /^Off:/.test(i)),
    'Keep links does what its card says: on, a moved symbol takes its line and label along; off, it leaves its line, and a moved label leaves its symbol', { on, off, loose, card: links.items })

  // I7: a player picked to draw.
  const playerId = await gm.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 1 })).id, PLAYER)
  p.cleanup(() => gm.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  await unpaused(p, gm)
  await gm.evaluate(async ({ id, ids }) => { await game.settings.set(id, 'editors', ids) }, { id: MODULE_ID, ids: [playerId] })
  const pl = await p.pageAs(PLAYER)
  await pl.addStyleTag({ content: '#pause { display: none !important; }' })
  await viewScene(pl, sceneId)
  await until(pl, () => !!ui.controls.controls?.pczm, null, { timeout: 15000 }).catch(() => {})
  await tool(pl, 'selectObject')
  const theirs = await hover(pl, BAR, 'selectObject')
  p.check(isCard(theirs, 'V') && !/reveal/i.test(theirs.text) && /reveal/i.test(cards.selectObject.text), "a player's select card leaves out revealing and hiding", { player: theirs.items, gamemaster: cards.selectObject.items })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module in the whole probe', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
