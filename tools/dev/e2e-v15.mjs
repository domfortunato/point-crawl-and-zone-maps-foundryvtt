#!/usr/bin/env node
// dev:v15: nothing in this module that a later Foundry (15) may drop.
// - The module's code, as the server serves it (module.json's esmodules and every file they import),
//   uses no jQuery: Foundry's own code has left it ("in the process of deprecating jQuery", 13.341),
//   and calling it raises no warning, so only reading the code finds it.
// - Every probe page logs this module's compatibility warnings as errors (lib.mjs armCompatibility),
//   so a deprecated API reached by any probe fails it. Here: the guard is armed, a deprecation from the
//   module's folder is caught, and one from elsewhere is not.
// - Every tool, window and the right-click menu is opened once with the guard armed.
import { MODULE_ID, PROBE_TAG, clickAt, dismissChrome, probe, probeScene, scaled, sweep, tool, until } from './lib.mjs'

const p = probe('dev:v15', { watchdogMs: 300000 })

try {
  const gm = await p.gmPage()
  await sweep(gm)

  // The served code.
  const scan = await gm.evaluate(async (id) => {
    const base = `${location.origin}/modules/${id}/`
    const manifest = await (await fetch(`${base}module.json`)).json()
    const queue = (manifest.esmodules ?? []).map(f => new URL(f, base).href)
    const seen = new Set()
    const jquery = []
    const missing = []
    const importRe = /(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|(?:^|[\s;}])import\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)|(?:^|[\s;}])import\s*['"](\.{1,2}\/[^'"]+)['"]/gm
    while (queue.length) {
      const url = queue.shift()
      if (seen.has(url)) continue
      seen.add(url)
      const r = await fetch(url)
      if (!r.ok) { missing.push(url.replace(base, '')); continue }
      const src = await r.text()
      for (const m of src.matchAll(importRe)) queue.push(new URL(m[1] ?? m[2] ?? m[3], url).href)
      src.split('\n').forEach((line, i) => {
        // A comment that names jQuery is not a call: `//` to the line's end, and a block comment's lines.
        if (/^\s*(\/\*|\*)/.test(line)) return
        const code = line.replace(/\/\/.*$/, '')
        if (/(^|[^\w$.])\$\s*\(/.test(code) || /(^|[^\w$.])jQuery\b/.test(code)) jquery.push(`${url.replace(base, '')}:${i + 1}: ${line.trim().slice(0, 100)}`)
      })
    }
    return { files: seen.size, jquery, missing }
  }, MODULE_ID)
  p.check(scan.files >= 30 && scan.missing.length === 0, "the module's code is read from the server, every imported file found", { files: scan.files, missing: scan.missing })
  p.check(scan.jquery.length === 0, 'the module calls no jQuery', scan.jquery)

  // The guard.
  const armed = await gm.evaluate((id) => ({
    mode: CONFIG.compatibility.mode === CONST.COMPATIBILITY_MODES.ERROR,
    pattern: CONFIG.compatibility.includePatterns.some(r => r.test(`/modules/${id}/module/main.js`))
  }), MODULE_ID)
  p.check(armed.mode && armed.pattern, "this page logs the module's compatibility warnings as errors", armed)
  const before = p.errors.length
  await gm.evaluate((id) => {
    // Named as a file of the module's, so the stack carries its folder; and one from anywhere else.
    (0, eval)(`foundry.utils.logCompatibilityWarning("${'pczm-probe canary'}", { since: 14, until: 15 })\n//# sourceURL=${location.origin}/modules/${id}/canary.js`)
    foundry.utils.logCompatibilityWarning('pczm-probe outsider', { since: 14, until: 15 })
  }, MODULE_ID)
  await gm.waitForTimeout(scaled(300))
  const raised = p.errors.slice(before)
  p.check(raised.some(e => e.includes('pczm-probe canary')) && !raised.some(e => e.includes('pczm-probe outsider')),
    "a deprecated call from the module's folder is a console error, one from elsewhere is not", raised)
  // The canary was the point: it is not a failure of the module.
  for (let i = p.errors.length - 1; i >= before; i--) if (p.errors[i].includes('pczm-probe canary')) p.errors.splice(i, 1)

  // Every tool, window and the menu, with the guard armed.
  await probeScene(p, gm, 'v15')
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const S = { x: 1500, y: 1000 }
  await gm.evaluate(async ({ x, y }) => {
    const api = game.modules.get('point-crawls-and-zone-maps').api
    await api.add([api.symbol({ x, y }), api.line({ from: [x - 600, y + 300], to: [x + 600, y + 300] }), api.area({ points: [[200, 200], [700, 200], [700, 600]] }), api.label({ text: `${'Probe'}`, x: x, y: y - 300 })])
  }, S)
  const tools = await gm.evaluate(() => Object.values(ui.controls.controls.pczm.tools).filter(t => !t.button && !t.toggle).map(t => t.name))
  const bars = {}
  for (const t of tools) {
    if (t === 'drawImage') continue // its click opens the file picker, which dev:images covers
    await tool(gm, t)
    bars[t] = await gm.evaluate(() => document.querySelectorAll('#ui-top .pczm-tool-ui').length)
  }
  p.check(['drawLine', 'drawSymbol', 'drawWaypoint', 'drawArea'].every(t => bars[t] === 1), 'every drawing tool opens its options bar once', bars)
  await tool(gm, 'selectObject')
  const opened = {}
  for (const [button, selector] of [['pczmLayers', '#pczm-layers'], ['pczmExport', '#pczm-export'], ['pczmSettings', '#pczm-scene-properties']]) {
    await gm.evaluate((b) => ui.controls.controls.pczm.tools[b].onChange(new PointerEvent('click'), true), button)
    opened[button] = !!(await until(gm, (s) => !!document.querySelector(s), selector, { timeout: 8000 }))
    await dismissChrome(gm)
  }
  await gm.evaluate(async () => { await game.settings.set('point-crawls-and-zone-maps', 'floatingPalette', true) })
  opened.palette = !!(await until(gm, () => !!document.querySelector('#pczm-palette'), null, { timeout: 8000 }))
  await gm.evaluate(async () => { await game.settings.set('point-crawls-and-zone-maps', 'floatingPalette', false) })
  await clickAt(gm, S)
  await clickAt(gm, S, { button: 'right' })
  opened.menu = !!(await until(gm, () => !!document.querySelector('.pczm-menu'), null, { timeout: 8000 }))
  await gm.keyboard.press('Escape')
  p.check(Object.values(opened).every(Boolean), 'the Layers, Export and Settings windows, the palette and the right-click menu open', opened)
  p.check(!p.errors.length, `no compatibility error from the module across every tool and window (${PROBE_TAG})`, p.errors.slice(0, 5))
} catch (err) {
  await p.threw(err)
}
await p.finish()
