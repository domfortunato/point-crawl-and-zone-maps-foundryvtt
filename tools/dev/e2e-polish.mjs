#!/usr/bin/env node
// dev:polish: the smaller findings of review #2.
// - Players the Gamemaster picks may draw (dev:players), so every Point Crawl and Zone Maps key is open to players
//   (not restricted) except R and H, which reveal and hide, a Gamemaster's alone.
// - Every key (its id, name, keys, order and how core treats it) and every tool of the control (its order,
//   name, title, icon and kind) is as it is registered today. The retired Area tool has neither (no
//   button, no drawAreaTool action, nothing bound to P).
// - A tool key or hotkey held down on this layer keeps its repeats from core: A, S, W and D are core's
//   movement keys, and a held one went on to core after its first keydown.
// - Delete is core's key (rebindable as core's): there is no second Delete binding of this module,
//   which never ran, since core's took the key first; the layer tells core whether it handled it.
// - The Point Crawl and Zone Maps control's title is translatable, and the "delete all" confirmation has a title.
// - Each choice in a tool's options bar has a name, for a tooltip and a screen reader.
// - A Scene with no map allocates no map-sized render targets (every battlemap paid for three).
// - The map waits for its symbol art before it is first drawn: on a slow connection the symbols
//   were missing until a Gamemaster edited the map.
// - Loading the module fetches no art it never uses (the init hook read every icon into a field
//   nothing read).
import { MODULE_ID, at, clickAt, probe, probeScene, scaled, sweep, tool, until, viewScene, waitReady } from './lib.mjs'

const p = probe('dev:polish', { watchdogMs: 300000 })

try {
  const gm = await p.gmPage()
  await sweep(gm)

  // Keys.
  // Foundry names an action <namespace>.<action>, and the namespace is the module id.
  const keys = await gm.evaluate((id) => [...game.keybindings.actions.entries()]
    .filter(([k]) => k.startsWith(`${id}.`)).map(([k, a]) => ({ k, restricted: !!a.restricted })), MODULE_ID)
  const gmKeys = [`${MODULE_ID}.revealObjects`, `${MODULE_ID}.hideObjects`]
  p.check(keys.length >= 15 && keys.every(k => k.restricted === gmKeys.includes(k.k)), "every Point Crawl and Zone Maps key is open to players except R and H, restricted to Gamemasters",
    { count: keys.length, wrong: keys.filter(k => k.restricted !== gmKeys.includes(k.k)).map(k => k.k) })

  // An empty Scene.
  const emptyId = await probeScene(p, gm, 'polish empty')
  const empty = await gm.evaluate(() => ({ render: !!canvas.pczm.renderTexture, line: !!canvas.pczm.lineTexture, mask: !!canvas.pczm.maskTexture }))
  p.check(!empty.render && !empty.line && !empty.mask, 'a Scene with no map allocates no render targets for it', empty)
  const S = await at(gm, 0.3, 0.3)
  await tool(gm, 'drawSymbol')
  await clickAt(gm, S)
  const drawn = await gm.evaluate(() => !!canvas.pczm.renderTexture && canvas.pczm.objects.length === 1)
  p.check(drawn, 'and the first symbol drawn there gets them', drawn)

  // Delete: core's binding, answered by the layer synchronously.
  await tool(gm, 'selectObject')
  const del = await gm.evaluate((id) => (canvas.pczm.setSelection(), {
    binding: game.keybindings.actions.has(`${id}.deleteSelected`),
    answer: typeof canvas.pczm._onDeleteKey(new KeyboardEvent('keydown', { key: 'Delete' }))
  }), MODULE_ID)
  p.check(!del.binding && del.answer === 'boolean', "Delete is core's binding alone, and the layer answers it with whether it handled it", del)

  // Names.
  const title = await gm.evaluate(() => ({ title: ui.controls.controls.pczm?.title, has: game.i18n.has(ui.controls.controls.pczm?.title ?? '') }))
  p.check(title.has, "the Point Crawl and Zone Maps control's title is a translatable key", title)
  // Every key and every tool, as they are registered today, in order: the refactor may build them
  // another way, but each must come out the same.
  const plain = (key) => ({ editable: [{ key, modifiers: [] }], uneditable: [], repeat: false })
  // A tool key or a hotkey takes its repeats as well, so that they never go on to core (its movement).
  const held = (key) => ({ ...plain(key), repeat: true })
  const nudge = (key) => ({ editable: [{ key, modifiers: [] }, { key, modifiers: ['Shift'] }], uneditable: [], repeat: true })
  const KEYS = [
    ['selectTool', held('KeyV')], ['adjustTool', held('KeyA')], ['drawLineTool', held('KeyL')], ['drawSymbolTool', held('KeyS')],
    ['drawWaypointTool', held('KeyW')], ['drawZoneTool', held('KeyZ')], ['drawTextTool', held('KeyT')],
    ['drawImageTool', held('KeyG')], ['revealObjects', held('KeyR')], ['hideObjects', held('KeyH')], ['reverseWaypointDirection', held('KeyD')],
    ['boldText', held('KeyB')], ['italicText', held('KeyI')], ['finishArea', plain('Enter')], ['growObjects', held('BracketRight')],
    ['shrinkObjects', held('BracketLeft')], ['toggleLinked', plain('KeyN')],
    ['undo', { name: 'KEYBINDINGS.Undo', editable: [], uneditable: [{ key: 'KeyZ', modifiers: ['Control'] }], repeat: false }],
    ['nudgeUp', nudge('ArrowUp')], ['nudgeDown', nudge('ArrowDown')], ['nudgeLeft', nudge('ArrowLeft')], ['nudgeRight', nudge('ArrowRight')],
    ['redo', { editable: [], uneditable: [{ key: 'KeyY', modifiers: ['Control'] }, { key: 'KeyZ', modifiers: ['Control', 'Shift'] }], repeat: false }]
  ].map(([id, b]) => ({ id: `${MODULE_ID}.${id}`, name: b.name ?? `pczm.keybindings.${id}`, editable: b.editable, uneditable: b.uneditable, repeat: b.repeat }))
  const registered = await gm.evaluate((id) => {
    const mine = [...game.keybindings.actions.entries()].filter(([k]) => k.startsWith(`${id}.`))
    const bindings = (list) => list.map(b => ({ key: b.key, modifiers: [...(b.modifiers ?? [])] }))
    return {
      list: mine.map(([k, a]) => ({ id: k, name: a.name, editable: bindings(a.editable), uneditable: bindings(a.uneditable), repeat: a.repeat })),
      how: mine.map(([k, a]) => ({
        id: k, namespace: a.namespace, restricted: a.restricted, priority: a.precedence === CONST.KEYBINDING_PRECEDENCE.PRIORITY,
        reserved: a.reservedModifiers.length, onDown: typeof a.onDown, onUp: typeof a.onUp, named: game.i18n.has(a.name), order: a.order
      }))
    }
  }, MODULE_ID)
  p.check(JSON.stringify(registered.list) === JSON.stringify(KEYS), 'the 23 keys are registered in order, each with its id, name and keys',
    registered.list.map((k, i) => JSON.stringify(k) === JSON.stringify(KEYS[i]) ? k.id : { got: k, want: KEYS[i] ?? null }))
  const oddKeys = registered.how.filter((k, i) => !(k.namespace === MODULE_ID && k.restricted === [`${MODULE_ID}.revealObjects`, `${MODULE_ID}.hideObjects`].includes(k.id) && k.priority && k.reserved === 0 &&
    k.onDown === 'function' && k.onUp === 'undefined' && k.named && k.order === registered.how[0].order + i))
  p.check(registered.how.length === 23 && oddKeys.length === 0,
    "each is at priority (R and H a Gamemaster's), with an onDown and no onUp, a translated name, registered one after another", oddKeys)
  // Held keys. A key held down repeats its keydown (KeyboardEvent.repeat set), and Playwright sends every
  // keyboard.down after the first, before the up, as such a repeat. On this layer a held tool key or
  // hotkey acts on its first keydown, and its repeats stay with this module: core's movement (A, S, W
  // and D) never sees them, so its move keys stay empty while the key is down. A picks the adjust tool,
  // S the symbol tool, W the waypoint tool, and D (a hotkey) leaves the waypoint tool on.
  await tool(gm, 'selectObject')
  const heldKeys = {}
  for (const key of ['a', 's', 'w', 'd']) {
    await gm.evaluate(() => {
      document.activeElement?.blur?.()
      game.keyboard.moveKeys.clear()
      const seen = window.__pczmHeld = []
      window.__pczmHeldSpy = (e) => { if (/^Key[ASWD]$/.test(e.code)) seen.push(e.repeat) }
      window.addEventListener('keydown', window.__pczmHeldSpy, { capture: true })
    })
    for (let i = 0; i < 3; i++) await gm.keyboard.down(key)
    await gm.waitForTimeout(scaled(300))
    heldKeys[key] = await gm.evaluate(() => ({ repeats: [...window.__pczmHeld], moveKeys: [...game.keyboard.moveKeys], tool: game.activeTool }))
    await gm.keyboard.up(key)
    await gm.evaluate(() => window.removeEventListener('keydown', window.__pczmHeldSpy, { capture: true }))
  }
  await tool(gm, 'selectObject')
  const heldTool = { a: 'adjustObject', s: 'drawSymbol', w: 'drawWaypoint', d: 'drawWaypoint' }
  p.check(Object.entries(heldKeys).every(([k, h]) => JSON.stringify(h.repeats) === '[false,true,true]' && h.moveKeys.length === 0 && h.tool === heldTool[k]),
    "A, S, W and D held down on this layer: A, S and W pick their tools, and no repeat of any reaches core's movement (its move keys stay empty)", heldKeys)
  const TOOLS = [
    ['selectObject', 'pczm.tools.selectObject', 'fas fa-arrow-pointer', 'tool'], ['adjustObject', 'pczm.tools.adjustObject', 'fas fa-up-down-left-right', 'tool'],
    ['drawLine', 'pczm.tools.drawLine', 'fas fa-slash', 'tool'], ['drawSymbol', 'pczm.tools.drawSymbol', 'fas fa-shapes', 'tool'],
    ['drawWaypoint', 'pczm.tools.drawWaypoint', 'fas fa-circle-nodes', 'tool'], ['drawZone', 'pczm.tools.drawZone', 'fas fa-vector-square', 'tool'],
    ['drawText', 'pczm.tools.drawText', 'fas fa-text', 'tool'],
    ['drawImage', 'pczm.tools.drawImage', 'fas fa-image', 'tool'], ['clearObjects', 'pczm.tools.trash', 'fas fa-trash', 'button'],
    ['newObjectsRevealed', 'pczm.tools.newObjectsRevealed', 'fas fa-eye', 'toggle'], ['adjustLinked', 'pczm.tools.adjustLinked', 'fas fa-arrows-left-right', 'toggle'],
    ['pczmLayers', 'pczm.tools.layers', 'fas fa-layer-group', 'button'], ['pczmExport', 'pczm.tools.export', 'fas fa-file-export', 'button'],
    ['pczmLegend', 'pczm.tools.legend', 'fas fa-key', 'toggle'],
    ['pczmSettings', 'pczm.tools.settings', 'fas fa-cog', 'button'], ['pczmGuide', 'pczm.tools.guide', 'fas fa-circle-question', 'button']
  ].map(([name, title, icon, kind], i) => ({ key: name, name, order: i + 1, title, icon, kind, visible: kind === 'toggle' ? null : true, named: true }))
  const control = await gm.evaluate(() => {
    const c = ui.controls.controls.pczm
    return {
      control: c && { name: c.name, order: c.order, title: c.title, layer: c.layer, icon: c.icon, activeTool: c.activeTool, visible: c.visible },
      tools: Object.entries(c?.tools ?? {}).map(([key, t]) => ({
        key, name: t.name, order: t.order, title: t.title, icon: t.icon, kind: t.toggle ? 'toggle' : t.button ? 'button' : 'tool',
        visible: t.visible ?? null, named: game.i18n.has(t.title ?? '')
      }))
    }
  })
  p.check(JSON.stringify(control.control) === JSON.stringify({ name: 'pczm', order: 9, title: 'pczm.tools.control', layer: 'pczm', icon: 'fas fa-route', activeTool: 'selectObject', visible: true }),
    'the control is named, placed and titled as before, with the select tool first', control.control)
  p.check(JSON.stringify(control.tools) === JSON.stringify(TOOLS), 'its 15 tools come in order 1 to 15, each with its name, title, icon and kind (the Guide button last)',
    control.tools.map((t, i) => JSON.stringify(t) === JSON.stringify(TOOLS[i]) ? t.key : { got: t, want: TOOLS[i] ?? null }))
  const areaGone = {
    key: registered.list.some(k => k.id === `${MODULE_ID}.drawAreaTool`),
    keyP: registered.list.filter(k => [...k.editable, ...k.uneditable].some(b => b.key === 'KeyP')).map(k => k.id),
    tool: control.tools.some(t => t.key === 'drawArea' || t.name === 'drawArea')
  }
  p.check(!areaGone.key && areaGone.keyP.length === 0 && !areaGone.tool, 'the Area tool is gone: no button and no key', areaGone)
  const unnamed = {}
  for (const t of ['drawLine', 'drawSymbol', 'drawWaypoint', 'drawZone']) {
    await tool(gm, t)
    await until(gm, () => document.querySelectorAll('#ui-top .pczm-style-select').length > 0, null, { timeout: 5000 })
    unnamed[t] = await gm.evaluate(() => [...document.querySelectorAll('#ui-top .pczm-style-select')]
      .filter(a => !a.getAttribute('aria-label') || !a.dataset.tooltip).length)
  }
  p.check(Object.values(unnamed).every(n => n === 0), "every choice in the tools' options bars has a name and a tooltip", unnamed)

  await tool(gm, 'selectObject')
  await gm.locator('#scene-controls [data-tool="clearObjects"]').first().click()
  const dialog = await until(gm, () => {
    const d = [...document.querySelectorAll('.application.dialog')].find(e => e.offsetParent !== null || e.open)
    return d ? { title: d.querySelector('.window-title')?.textContent?.trim() ?? '' } : null
  }, null, { timeout: 5000 })
  p.check(dialog && dialog.title.length > 0, 'the "delete all" confirmation has a title', dialog)
  await gm.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) await app.close()
  })
  await gm.waitForTimeout(scaled(400))
  p.check(await gm.evaluate(() => canvas.pczm.objects.length === 1), 'closing it deletes nothing')

  // Slow symbol art. Routing turns the browser's cache off, so every file is fetched again.
  const fetched = []
  // Line style art is only ever shown as an <img> in the options bar; only the init hook fetched it.
  gm.on('request', r => { if (r.url().includes('/modules/point-crawl-and-zone-maps/assets/lines/') && r.resourceType() === 'fetch') fetched.push(r.url()) })
  await gm.route('**/modules/point-crawl-and-zone-maps/assets/**/*.svg', async (route) => {
    await new Promise(r => setTimeout(r, 12000))
    await route.continue().catch(() => {})
  })
  // Not reload(): it waits for the network to go quiet, which would wait for the delayed art too.
  await gm.reload({ waitUntil: 'domcontentloaded', timeout: scaled(60000) })
  await waitReady(gm, 'after a reload with slow art')
  await viewScene(gm, emptyId)
  const px = await gm.evaluate((pt) => {
    const L = canvas.pczm
    if (!L.renderTexture) return { opaque: -1 }
    const rect = new PIXI.Rectangle(pt.x - 40, pt.y - 40, 80, 80)
    const data = canvas.app.renderer.extract.pixels(L.renderTexture, rect)
    let opaque = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] >= 250) opaque++
    return { opaque }
  }, S)
  p.check(px.opaque > 20, 'with the symbol art slow to arrive, the symbol is drawn once the Scene shows', px)
  p.check(fetched.length === 0, 'loading the module fetches no line style art by script', fetched.slice(0, 3))
  await gm.unroute('**/modules/point-crawl-and-zone-maps/assets/**/*.svg')
} catch (err) {
  await p.threw(err)
}
await p.finish()
