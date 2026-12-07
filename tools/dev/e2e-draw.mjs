#!/usr/bin/env node
// dev:draw: each drawing tool, driven with the mouse as a Gamemaster would, makes its object on the
// probe's own Scene: a symbol, a line, a waypoint on that line, a zone (named in its prompt) and a label
// typed through the text dialog. Each is saved to the Scene's flag (flags.point-crawl-and-zone-maps.objects, one key per object) and comes back the same
// after a reload.
import { at, clickAt, countTypes, dragThrough, layerState, probe, probeScene, reload, scaled, sweep, tool, until, viewScene, writeLabel } from './lib.mjs'

const LABEL = 'Hollow Hills of Wending'
/** Finishing a zone asks for its name: type it (empty leaves the zone unnamed), then Enter. */
const nameBox = async (page, name = '') => {
  await page.waitForSelector('textarea.pczm-text-content', { timeout: scaled(10000) })
  await page.fill('textarea.pczm-text-content', name)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(scaled(800))
}
const p = probe('dev:draw', { watchdogMs: 240000 })
try {
  const page = await p.gmPage()
  await sweep(page)
  const sceneId = await probeScene(p, page, 'draw')
  await tool(page, 'selectObject')
  p.check(await page.evaluate(() => canvas.pczm.active && canvas.pczm.objects.length === 0), 'Point Crawl and Zone Maps is the active layer, and the new Scene has no map')

  await tool(page, 'drawSymbol')
  await clickAt(page, await at(page, 0.3, 0.3))
  let s = await layerState(page)
  p.check(countTypes(s.objects).symbol === 1, 'a click with the symbol tool places a symbol', countTypes(s.objects))

  await tool(page, 'drawLine')
  await dragThrough(page, [await at(page, 0.35, 0.65), await at(page, 0.5, 0.65), await at(page, 0.7, 0.65)])
  s = await layerState(page)
  p.check(countTypes(s.objects).line === 1, 'a drag with the line tool draws one line', countTypes(s.objects))

  // A waypoint snaps to a line: click the line's middle.
  const mid = await page.evaluate(() => {
    const line = canvas.pczm.objects.find(o => o.constructor.type === 'line')
    const [x, y] = line.getParametricPoint(0.5, 1)
    return { x: Math.round(x), y: Math.round(y) }
  })
  await tool(page, 'drawWaypoint')
  await clickAt(page, mid)
  s = await layerState(page)
  p.check(countTypes(s.objects).waypoint === 1, 'a click on the line with the waypoint tool places a waypoint', countTypes(s.objects))
  const linked = await page.evaluate(() => {
    const wp = canvas.pczm.objects.find(o => o.constructor.type === 'waypoint')
    return wp?.point?.sourceObject?.constructor?.type ?? null
  })
  p.check(linked === 'line', 'the waypoint is constrained to the line', linked)

  await tool(page, 'drawZone')
  await dragThrough(page, [await at(page, 0.55, 0.15), await at(page, 0.65, 0.25), await at(page, 0.75, 0.4)])
  await nameBox(page, 'Mirewood').catch(() => {})
  s = await layerState(page)
  p.check(countTypes(s.objects).zone === 1, 'a drag with the zone tool draws a zone', countTypes(s.objects))

  await writeLabel(page, await at(page, 0.3, 0.5), LABEL)
  s = await layerState(page)
  p.check(countTypes(s.objects).text === 1, 'the text tool places the label typed in its dialog', countTypes(s.objects))
  const text = await page.evaluate(() => canvas.pczm.objects.find(o => o.constructor.type === 'text')?.text)
  p.check(text === LABEL, 'the label says what was typed', text)
  // B and I, in the text tool, toggle the selected label's bold and italic. Every step between normal,
  // bold, italic and bold italic, each press one edit, saved, and drawn in that weight and style.
  // writeLabel leaves the text tool active with the new label selected, as a Gamemaster has it.
  const labelState = (page) => page.evaluate(() => {
    const L = canvas.pczm
    const o = L.objects.find(o => o.constructor.type === 'text')
    const saved = (L.constructor.readFlag(canvas.scene)?.objects ?? []).find(s => s.id === o?.id)
    return {
      live: o?.style ?? null,
      saved: saved?.style ?? null,
      weight: o?.sprite?.style?.fontWeight ?? null,
      italic: o?.sprite?.style?.fontStyle ?? null,
      records: L.undoHistory.length,
      selected: !!o?.isSelected,
      textTool: L.activeTool === L.tools.drawText
    }
  })
  const savedStyle = () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'text')?.style ?? null
  await page.evaluate(() => document.activeElement?.blur?.())
  await until(page, savedStyle)
  const st0 = await labelState(page)
  p.check(st0.textTool && st0.selected && st0.live === 'normal' && st0.saved === 'normal', 'the label just written is selected in the text tool, its style normal', st0)
  // All eight changes Text.toggleStyle makes, ending bold.
  const steps = [['b', 'bold'], ['b', 'normal'], ['i', 'italic'], ['i', 'normal'], ['b', 'bold'], ['i', 'bolditalic'], ['i', 'bold'],
    ['b', 'normal'], ['i', 'italic'], ['b', 'bolditalic'], ['b', 'italic'], ['i', 'normal'], ['b', 'bold']]
  const drawnAs = (style) => ({
    weight: style === 'bold' || style === 'bolditalic' ? 'bold' : 'normal',
    italic: style === 'italic' || style === 'bolditalic' ? 'italic' : 'normal'
  })
  const walked = []
  for (const [key, want] of steps) {
    const before = (await labelState(page)).records
    await page.keyboard.press(key)
    await until(page, (want) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'text')?.style === want, want, { timeout: 5000 })
    const st = await labelState(page)
    walked.push({ key, want, live: st.live, saved: st.saved, weight: st.weight, italic: st.italic, edits: st.records - before })
  }
  const wrong = walked.filter(w => !(w.live === w.want && w.saved === w.want && w.edits === 1 && w.weight === drawnAs(w.want).weight && w.italic === drawnAs(w.want).italic))
  p.check(wrong.length === 0, 'B and I step the label through bold, italic and bold italic and back, each press one edit, saved and drawn so', wrong)
  await page.keyboard.press('Control+z')
  await until(page, () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'text')?.style === 'normal', null, { timeout: 5000 })
  const undone = await labelState(page)
  p.check(undone.live === 'normal' && undone.saved === 'normal', 'one Ctrl+Z takes back only the last press', undone)
  await page.keyboard.press('b')
  await until(page, () => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.type === 'text')?.style === 'bold', null, { timeout: 5000 })
  // The select tool keeps the label selected, and B and I are not its keys.
  await tool(page, 'selectObject')
  await page.evaluate(() => { const L = canvas.pczm; L.setSelection(L.objects.find(o => o.constructor.type === 'text')) })
  const sel0 = await labelState(page)
  await page.keyboard.press('b')
  await page.keyboard.press('i')
  await page.waitForTimeout(scaled(800))
  const sel1 = await labelState(page)
  p.check(sel1.selected && sel0.saved === 'bold' && sel1.saved === 'bold' && sel1.live === 'bold' && sel1.records === sel0.records,
    'with the select tool B and I leave a selected label as it is', { sel0, sel1 })

  const saved = await until(page, () => {
    const saved = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    return saved.length === canvas.pczm.objects.length ? saved.length : null
  })
  p.check(saved === 5, "all five objects are saved in the Scene's flag", saved)
  const drawn = await page.evaluate(() => canvas.pczm.objects.filter(o => o.constructor.type !== 'line' && o.constructor.type !== 'zone')
    .map(o => [o.constructor.type, Boolean(o.sprite?.parent) && o.sprite.visible !== false]))
  p.check(drawn.every(([, on]) => on), 'the symbol, waypoint and label have sprites on the canvas', drawn)

  const before = JSON.stringify(countTypes(s.objects))
  // A reload brings the canvas back to the active Scene, and the probe's own is only viewed: view it again.
  await reload(page)
  await viewScene(page, sceneId)
  const back = await until(page, () => canvas.pczm.objects.length || null, null, { timeout: 30000 })
  s = await layerState(page)
  p.check(back && JSON.stringify(countTypes(s.objects)) === before, 'after a reload the layer holds the same objects', { before, after: countTypes(s.objects) })
  p.check(await page.evaluate(() => canvas.pczm.objects.find(o => o.constructor.type === 'text')?.text) === LABEL, 'after a reload the label still says what was typed')
  p.check(await page.evaluate(() => canvas.pczm.objects.find(o => o.constructor.type === 'waypoint')?.point?.sourceObject?.constructor?.type) === 'line',
    'after a reload the waypoint is still constrained to the line')
  p.check(await page.evaluate(() => canvas.pczm.objects.find(o => o.constructor.type === 'text')?.style) === 'bold', 'after a reload the label is still bold')

  // B on a label of a style this build does not know leaves it as it is, and records nothing. With two
  // labels selected, B changes both, as one edit.
  const more = await page.evaluate(async () => {
    const api = game.modules.get('point-crawl-and-zone-maps').api
    const [odd, first, second] = await api.add([
      api.label({ text: 'Odd One', x: 2500, y: 300, style: 'underline' }),
      api.label({ text: 'First Ford', x: 2500, y: 500 }),
      api.label({ text: 'Second Ford', x: 2500, y: 700 })
    ])
    return { odd, first, second }
  })
  // The T key picks the text tool (no other probe presses it with the canvas up). A reload comes back on
  // the Tokens layer, and the key works only on this layer, so go to its select tool first.
  await tool(page, 'selectObject')
  const fromSelect = await page.evaluate(() => canvas.pczm.active && canvas.pczm.activeTool === canvas.pczm.tools.selectObject)
  await page.evaluate(() => document.activeElement?.blur?.())
  await page.keyboard.press('t')
  await page.waitForTimeout(scaled(400))
  const byT = await page.evaluate(() => canvas.pczm.activeTool === canvas.pczm.tools.drawText && ui.controls.tool?.name === 'drawText')
  p.check(fromSelect && byT, 'T picks the text tool', { fromSelect, byT })
  const styles = (page) => page.evaluate((m) => {
    const L = canvas.pczm
    const s = L.constructor.readFlag(canvas.scene)?.objects ?? []
    const of = (id) => ({ live: L.objects.find(o => o.id === id)?.style ?? null, saved: s.find(o => o.id === id)?.style ?? null, weight: L.objects.find(o => o.id === id)?.sprite?.style?.fontWeight ?? null })
    return { odd: of(m.odd), first: of(m.first), second: of(m.second), records: L.undoHistory.length }
  }, more)
  await until(page, (id) => !!canvas.pczm.objects.find(o => o.id === id)?.sprite, more.second)
  await page.evaluate((id) => { const L = canvas.pczm; L.setSelection(L.objects.find(o => o.id === id)) }, more.odd)
  const o0 = await styles(page)
  await page.keyboard.press('b')
  await page.keyboard.press('i')
  await page.waitForTimeout(scaled(800))
  const o1 = await styles(page)
  p.check(o1.odd.live === 'underline' && o1.odd.saved === 'underline' && o1.odd.weight === 'normal' && o1.records === o0.records,
    'B and I leave a label of an unknown style as it is, and record no edit', { o0, o1 })
  await page.evaluate((m) => { const L = canvas.pczm; L.setSelection(...[m.second, m.first].map(id => L.objects.find(o => o.id === id))) }, more)
  await page.keyboard.press('b')
  await until(page, (m) => {
    const s = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    return s.find(o => o.id === m.first)?.style === 'bold' && s.find(o => o.id === m.second)?.style === 'bold'
  }, more, { timeout: 5000 })
  await page.waitForTimeout(scaled(400))
  const o2 = await styles(page)
  p.check(o2.first.saved === 'bold' && o2.second.saved === 'bold' && o2.first.live === 'bold' && o2.second.live === 'bold' && o2.records === o1.records + 1,
    'with two plain labels selected, B makes both bold, as one edit', o2)
  // B and I act on every selected label, as one edit: when all of them have the style they take it off
  // all of them, otherwise they give it to those without it. Each case sets the two labels' styles
  // through the API first (an edit of its own), selects both and presses the key once.
  const pressOn = async (setup, key, want) => {
    await page.evaluate(async ({ m, setup }) => {
      await game.modules.get('point-crawl-and-zone-maps').api.update([{ id: m.first, style: setup[0] }, { id: m.second, style: setup[1] }])
      const L = canvas.pczm
      L.setSelection(...[m.second, m.first].map(id => L.objects.find(o => o.id === id)))
    }, { m: more, setup })
    await page.evaluate(() => document.activeElement?.blur?.())
    const before = await styles(page)
    await page.keyboard.press(key)
    await until(page, ({ m, want }) => {
      const s = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
      return s.find(o => o.id === m.first)?.style === want[0] && s.find(o => o.id === m.second)?.style === want[1]
    }, { m: more, want }, { timeout: 5000 })
    await page.waitForTimeout(scaled(400))
    return { before, after: await styles(page) }
  }
  const bothAre = (st, style, weight) => [st.first, st.second].every(l => l.live === style && l.saved === style && (!weight || l.weight === weight))
  const toBold = await pressOn(['bold', 'normal'], 'b', ['bold', 'bold'])
  p.check(bothAre(toBold.after, 'bold', 'bold') && toBold.after.records === toBold.before.records + 1,
    'with a bold label and a plain one selected, B makes both bold, as one edit', toBold)
  const toPlain = await pressOn(['bold', 'bold'], 'b', ['normal', 'normal'])
  p.check(bothAre(toPlain.after, 'normal', 'normal') && toPlain.after.records === toPlain.before.records + 1,
    'with two bold labels selected, B makes both plain, as one edit', toPlain)
  const toItalic = await pressOn(['normal', 'normal'], 'i', ['italic', 'italic'])
  await page.keyboard.press('Control+z')
  await until(page, (m) => {
    const s = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    return s.find(o => o.id === m.first)?.style === 'normal' && s.find(o => o.id === m.second)?.style === 'normal'
  }, more, { timeout: 5000 })
  const unItalic = await styles(page)
  p.check(bothAre(toItalic.after, 'italic') && toItalic.after.records === toItalic.before.records + 1 &&
    bothAre(unItalic, 'normal') && unItalic.records === toItalic.before.records,
    'with two plain labels selected, I makes both italic as one edit, and one Ctrl+Z makes both plain again', { toItalic, unItalic })

} catch (err) {
  await p.threw(err)
}
await p.finish()
