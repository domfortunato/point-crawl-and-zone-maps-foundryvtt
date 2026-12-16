#!/usr/bin/env node
// dev:players: the Gamemaster picks the players who may draw on the map.
// - A world setting, editors, lists them (a multi-select of the players in Configure Settings), empty by
//   default: no player has the Point Crawl and Zone Maps control, and a player may not update the Scene.
// - Picked, a player gets the control at once, without the Gamemaster's buttons (delete all, new objects
//   revealed, export, scene settings) and without the image tool unless they may browse files.
// - Their drawings are saved revealed, through a Gamemaster's client (a query: a player may not update the
//   Scene), and the Gamemaster sees them. They may move and delete revealed objects.
// - Hidden objects are kept from them: not picked, not snapped to; H does not hide; a crafted query that
//   changes, deletes or makes a hidden object is refused, and the hidden object is left as it was.
// - Their undo and redo work. A drawing of theirs and one of the Gamemaster's made at once are both kept.
// - Taken off the list while on the layer, a player loses the control at once, with no error. With no
//   Gamemaster online the control goes, and comes back when one joins. Foundry's Query Users permission,
//   taken away and given back, takes and gives the control and the keys the same way.
// - The relay's key in a Scene update by a user who is not a Gamemaster is not a relayed save.
import { PROBE_TAG, clickAt, dragThrough, moduleWarnings, probe, probeScene, scaled, sweep, tool, unpaused, until, viewScene } from './lib.mjs'

const p = probe('dev:players', { watchdogMs: 540000 })
const PLAYER = `${PROBE_TAG} Drawing Player`
const MODULE_ID = 'point-crawl-and-zone-maps'
const API = `game.modules.get('${MODULE_ID}').api`
const QUERY = `${MODULE_ID}.save`

const saved = (page) => page.evaluate(() => canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? [])
const near = (o, x, y, d = 4) => !!o?.point?.point && Math.abs(o.point.point[0] - x) <= d && Math.abs(o.point.point[1] - y) <= d
/** The symbol saved near a point, waited for. */
const symbolNear = (page, x, y, timeout = 10000) => until(page, ({ x, y }) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? [])
  .find(o => o.type === 'symbol' && o.point?.point && Math.abs(o.point.point[0] - x) <= 4 && Math.abs(o.point.point[1] - y) <= 4) ?? null,
{ x, y }, { timeout }).catch(() => null)
/** The player's Point Crawl and Zone Maps control: its tools, or null when it has none. */
const controlOf = (page) => page.evaluate(() => {
  const c = ui.controls.controls?.pczm
  return c ? Object.keys(c.tools ?? {}) : null
})
/** Whether the player's keys are restricted (to Gamemasters): a tool key, undo, R and H. */
const keysOf = (page) => page.evaluate((id) => Object.fromEntries(['drawSymbolTool', 'undo', 'revealObjects', 'hideObjects']
  .map(a => [a, game.keybindings.actions.get(`${id}.${a}`)?.restricted ?? null])), MODULE_ID)
const setEditors = (page, ids) => page.evaluate(async ({ id, ids }) => { await game.settings.set(id, 'editors', ids) }, { id: MODULE_ID, ids })
  .then(() => null).catch(err => String(err?.message ?? err))

try {
  const gm = await p.gmPage()
  let gmNow = gm
  await sweep(gm)
  await gm.addStyleTag({ content: '#pause { display: none !important; }' })
  const sceneId = await probeScene(p, gm, 'players')
  p.cleanup(() => gmNow.evaluate(async (id) => { await game.scenes.get(id)?.delete() }, sceneId).catch(() => {}))

  const playerId = await gm.evaluate(async (name) => (await foundry.documents.User.create({ name, role: 1 })).id, PLAYER)
  p.cleanup(() => gmNow.evaluate(async (name) => { await game.users.getName(name)?.delete() }, PLAYER))
  p.cleanup(() => setEditors(gmNow, []))
  await unpaused(p, () => gmNow)
  const pl = await p.pageAs(PLAYER)
  await pl.addStyleTag({ content: '#pause { display: none !important; }' })
  await viewScene(pl, sceneId)

  // P1: off by default.
  const setting = await gm.evaluate((id) => {
    const s = game.settings.settings.get(`${id}.editors`)
    let value = null
    try { value = [...(game.settings.get(id, 'editors') ?? [])] } catch (err) { value = String(err?.message ?? err) }
    return s ? { scope: s.scope, config: s.config, value } : null
  }, MODULE_ID)
  const offControl = await controlOf(pl)
  // Asked, not tried: the server's refusal of a real update is logged to the console by core.
  const direct = await pl.evaluate(() => canvas.scene.canUserModify(game.user, 'update') ? 'saved' : 'refused')
  p.check(setting?.scope === 'world' && setting.config === true && Array.isArray(setting.value) && setting.value.length === 0 && offControl === null && direct === 'refused',
    "the editors setting is a world setting, empty by default: a player has no map control, and may not update the Scene", { setting, offControl, direct })

  const listed = await gm.evaluate(async ({ id, name }) => {
    const app = new foundry.applications.settings.SettingsConfig()
    await app.render({ force: true })
    await new Promise(r => setTimeout(r, 500))
    const el = app.element?.querySelector(`[name="${id}.editors"]`)
    const options = el ? [...el.querySelectorAll('option')].map(o => o.textContent.trim()) : null
    await app.close()
    return { found: !!el, tag: el?.tagName?.toLowerCase() ?? null, options }
  }, { id: MODULE_ID, name: PLAYER }).catch(err => ({ error: String(err?.message ?? err) }))
  p.check(listed.found && !!listed.options?.includes(PLAYER) && !listed.options.includes('Gamemaster'),
    'Configure Settings lists the players to pick from, and no Gamemaster', listed)

  const keysBefore = await keysOf(pl)

  // P2: picked, the control comes at once, without the Gamemaster's buttons.
  const granted = await setEditors(gm, [playerId])
  const tools = await until(pl, () => ui.controls.controls?.pczm ? Object.keys(ui.controls.controls.pczm.tools) : null, null, { timeout: 10000 }).catch(() => null)
  const gmOnly = ['clearObjects', 'newObjectsRevealed', 'pczmExport', 'pczmSettings', 'drawImage']
  p.check(!granted && !!tools && ['selectObject', 'drawSymbol', 'drawLine', 'drawZone'].every(t => tools.includes(t)) && gmOnly.every(t => !tools.includes(t)),
    "a player picked gets the map control at once, without the Gamemaster's buttons or the image tool", { granted, tools })

  // P2b: the keys follow the list: a player not on it keeps every key as it was (restricted), R and H stay the Gamemaster's.
  const keysAfter = await until(pl, () => game.keybindings.actions.get('point-crawl-and-zone-maps.drawSymbolTool')?.restricted === false, null, { timeout: 10000 })
    .then(() => keysOf(pl)).catch(() => keysOf(pl))
  p.check(keysBefore.drawSymbolTool === true && keysBefore.undo === true && keysAfter.drawSymbolTool === false && keysAfter.undo === false &&
    [keysBefore, keysAfter].every(k => k.revealObjects === true && k.hideObjects === true),
    "the map keys are a player's only once they are picked, and R and H stay the Gamemaster's", { keysBefore, keysAfter })

  // P2c: the Layers window works for a player picked to draw.
  const layersHidden = await pl.evaluate(async (id) => {
    await game.settings.set(id, 'groups', { hidden: ['symbols'], locked: [] })
    const hidden = [...canvas.pczm.groups.hidden]
    await game.settings.set(id, 'groups', { hidden: [], locked: [] })
    return hidden
  }, MODULE_ID).catch(err => String(err?.message ?? err))
  p.check(Array.isArray(layersHidden) && layersHidden.includes('symbols'), 'a group a player picked to draw hides in the Layers window is hidden for them', { layersHidden })

  // P3: a player's drawing is saved revealed, and the Gamemaster sees it.
  await tool(pl, 'drawSymbol')
  await clickAt(pl, { x: 600, y: 600 })
  const drawn = await symbolNear(gm, 600, 600)
  const onPlayer = drawn && await until(pl, (id) => !!canvas.pczm.objects.find(o => o.id === id), drawn.id, { timeout: 5000 }).catch(() => false)
  p.check(!!drawn && drawn.isRevealed === true && !!onPlayer, "a player's symbol is saved revealed, and the Gamemaster sees it", { drawn, onPlayer })

  // P4: moving and deleting revealed objects.
  const fixtures = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [moveMe, deleteMe, hidden] = await a.add([a.symbol({ x: 900, y: 600 }), a.symbol({ x: 1100, y: 600 }), a.symbol({ x: 1300, y: 600, revealed: false })])
    await new Promise(r => setTimeout(r, 800))
    return { moveMe, deleteMe, hidden }
  }, API)
  await until(pl, (id) => !!canvas.pczm.objects.find(o => o.id === id), fixtures.deleteMe, { timeout: 10000 }).catch(() => {})
  await tool(pl, 'selectObject')
  await pl.evaluate(() => canvas.pczm.setSelection())
  // Selected first: a drag that starts on an unselected object draws a selection box.
  await clickAt(pl, { x: 900, y: 600 })
  await dragThrough(pl, [{ x: 900, y: 600 }, { x: 900, y: 800 }])
  const moved = await until(gm, (id) => {
    const o = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id)
    return o && Math.abs(o.point.point[1] - 800) <= 4 ? o : null
  }, fixtures.moveMe, { timeout: 10000 }).catch(() => null)
  await clickAt(pl, { x: 1100, y: 600 })
  await pl.keyboard.press('Delete')
  const deleted = await until(gm, (id) => !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), fixtures.deleteMe, { timeout: 10000 }).catch(() => false)
  p.check(!!moved && !!deleted, "a player moves one of the Gamemaster's revealed symbols and deletes another", { moved: moved?.point?.point, deleted })

  // P4b: a line linked to a hidden symbol, deleted by a player and brought back by their undo; a hidden
  // line linked to a symbol the player deletes.
  const links = await gm.evaluate(async (api) => {
    const a = eval(api)
    const [h, s] = await a.add([a.symbol({ x: 1300, y: 1400, revealed: false }), a.symbol({ x: 900, y: 1400 })])
    const [l, hl] = await a.add([a.line({ from: h, to: [1700, 1400] }), a.line({ from: s, to: [900, 1750], revealed: false })])
    await new Promise(r => setTimeout(r, 800))
    return { h, s, l, hl }
  }, API)
  await until(pl, (id) => !!canvas.pczm.objects.find(o => o.id === id), links.hl, { timeout: 10000 }).catch(() => {})
  await pl.evaluate(() => canvas.pczm.setSelection())
  await clickAt(pl, { x: 1550, y: 1400 })
  await pl.keyboard.press('Delete')
  const lineGone = await until(gm, (id) => !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), links.l, { timeout: 10000 }).catch(() => false)
  await pl.mouse.move(700, 400)
  await pl.keyboard.press('Control+z')
  const lineBack = await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === id) ?? null, links.l, { timeout: 10000 }).catch(() => null)
  const end = lineBack?.points?.[0]
  p.check(!!lineGone && !!end && Math.abs((end.point?.[0] ?? 0) - 1300) <= 4 && Math.abs((end.point?.[1] ?? 0) - 1400) <= 4,
    "a player's undo brings back a line they deleted that was linked to a hidden symbol, its end where it was", { lineGone, end })
  await clickAt(pl, { x: 900, y: 1400 })
  await pl.keyboard.press('Delete')
  const released = await until(gm, ({ s, hl }) => {
    const list = canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []
    const line = list.find(o => o.id === hl)
    return !list.some(o => o.id === s) && line && !line.points[0].sourceId && Array.isArray(line.points[0].point) ? line.points[0] : null
  }, links, { timeout: 10000 }).catch(() => null)
  p.check(!!released && Math.abs(released.point[0] - 900) <= 4 && Math.abs(released.point[1] - 1400) <= 4,
    'a hidden line linked to a symbol a player deletes keeps its end where it was, unlinked', { released })

  // P5: hidden objects are not picked or snapped to.
  await pl.evaluate(() => canvas.pczm.setSelection())
  await clickAt(pl, { x: 1300, y: 600 })
  const pickedHidden = await pl.evaluate(() => canvas.pczm.selection.map(o => o.id))
  await tool(pl, 'drawLine')
  let before = (await saved(gm)).filter(o => o.type === 'line').length
  await dragThrough(pl, [{ x: 1300, y: 600 }, { x: 1300, y: 900 }])
  const line = await until(gm, (before) => {
    const list = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'line')
    return list.length > before ? list.at(-1) : null
  }, before, { timeout: 10000 }).catch(() => null)
  p.check(pickedHidden.length === 0 && !!line && line.points?.[0]?.sourceId !== fixtures.hidden && line.isRevealed === true,
    'a hidden symbol is not picked by a player, and a line they draw from it is not linked to it', { pickedHidden, line: line && { from: line.points?.[0], revealed: line.isRevealed } })

  // P5b: an object the Gamemaster hides leaves a player's selection.
  const toHide = await gm.evaluate(async (api) => { const a = eval(api); const [id] = await a.add([a.symbol({ x: 2200, y: 600 })]); await new Promise(r => setTimeout(r, 800)); return id }, API)
  await until(pl, (id) => !!canvas.pczm.objects.find(o => o.id === id), toHide, { timeout: 10000 }).catch(() => {})
  await tool(pl, 'selectObject')
  await pl.evaluate(() => canvas.pczm.setSelection())
  await clickAt(pl, { x: 2200, y: 600 })
  const heldBefore = await pl.evaluate((id) => canvas.pczm.selection.some(o => o.id === id), toHide)
  await gm.evaluate(async ({ api, id }) => { await eval(api).hide(id) }, { api: API, id: toHide })
  const dropped = await until(pl, (id) => {
    const o = canvas.pczm.objects.find(o => o.id === id)
    return !!o && !o.isRevealed && !canvas.pczm.selection.some(s => s.id === id)
  }, toHide, { timeout: 10000 }).catch(() => false)
  p.check(heldBefore && !!dropped, "an object the Gamemaster hides while a player has it selected leaves the player's selection", { heldBefore, dropped })

  // P6: H does not hide.
  await tool(pl, 'selectObject')
  await clickAt(pl, { x: 600, y: 600 })
  const selectedOwn = await pl.evaluate(() => canvas.pczm.selection.map(o => o.id))
  const savesBefore = await pl.evaluate(() => canvas.pczm.store.saves)
  await pl.keyboard.press('h')
  // Asked straight, as a script would: the select tool hides nothing for a player.
  await pl.evaluate(() => canvas.pczm.tools.selectObject.setRevealed(false, true))
  await pl.waitForTimeout(scaled(1200))
  const afterH = drawn && (await saved(gm)).find(o => o.id === drawn.id)
  const local = drawn && await pl.evaluate((id) => ({ saves: canvas.pczm.store.saves, revealed: canvas.pczm.objects.find(o => o.id === id)?.isRevealed }), drawn.id)
  p.check(!!drawn && selectedOwn.includes(drawn.id) && afterH?.isRevealed === true && local?.revealed === true && local?.saves === savesBefore,
    'H does not hide a player\'s selection, nor does the select tool when asked: no edit, no save', { selectedOwn, revealed: afterH?.isRevealed, local, savesBefore })

  // P7: crafted queries about hidden objects are refused.
  const crafted = await pl.evaluate(async ({ q, sceneId, hidden }) => {
    const gmUser = game.users.activeGM
    const data = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).find(o => o.id === hidden) ?? null
    const ask = async (objects, seq) => {
      try { return await gmUser.query(q, { v: 1, sceneId, objects, session: 'craftedSession01', seq, generation: 1 }, { timeout: 10000 }) } catch (err) { return { error: String(err?.message ?? err) } }
    }
    const fake = { id: hidden, type: 'symbol', point: { point: [1300, 1500] }, symbol: 'minor-site', isRevealed: true, sort: 1 }
    return {
      seen: !!data,
      unhide: await ask({ [hidden]: fake }, 1),
      remove: await ask({ [hidden]: null }, 2),
      makeHidden: await ask({ craftedHidden01: { ...fake, id: 'craftedHidden01', isRevealed: false } }, 3)
    }
  }, { q: QUERY, sceneId, hidden: fixtures.hidden })
  const hiddenAfter = (await saved(gm)).find(o => o.id === fixtures.hidden)
  const noCrafted = !(await saved(gm)).some(o => o.id === 'craftedHidden01')
  // seen: the player's browser holds the hidden object (every browser does): it may not change it.
  p.check(['unhide', 'remove', 'makeHidden'].every(k => crafted[k]?.refused?.length === 1 && !crafted[k]?.applied?.length) &&
    hiddenAfter?.isRevealed === false && near(hiddenAfter, 1300, 600) && noCrafted,
    "a player's crafted save that unhides, deletes or makes a hidden object is refused, and the hidden object stays as it was", { crafted, hiddenAfter: hiddenAfter && { revealed: hiddenAfter.isRevealed, at: hiddenAfter.point?.point }, noCrafted })

  // P8: undo and redo.
  await tool(pl, 'drawSymbol')
  await clickAt(pl, { x: 600, y: 1000 })
  const undoMe = await symbolNear(gm, 600, 1000)
  await pl.mouse.move(700, 400)
  await pl.keyboard.press('Control+z')
  const undone = undoMe && await until(gm, (id) => !(canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), undoMe.id, { timeout: 10000 }).catch(() => false)
  await pl.keyboard.press('Control+y')
  const redone = undoMe && await until(gm, (id) => (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).some(o => o.id === id), undoMe.id, { timeout: 10000 }).catch(() => false)
  p.check(!!undoMe && !!undone && !!redone, "a player's Ctrl+Z takes their symbol back, and Ctrl+Y puts it back", { drawn: !!undoMe, undone, redone })

  // P8b: a player's undo of a symbol the Gamemaster has hidden since, with the Gamemaster's line linked to it.
  await clickAt(pl, { x: 2400, y: 1400 })
  const xSym = await symbolNear(gm, 2400, 1400)
  const xLine = xSym && await gm.evaluate(async ({ api, id }) => {
    const a = eval(api)
    const [l] = await a.add([a.line({ from: id, to: [2700, 1400] })])
    await a.hide(id)
    await new Promise(r => setTimeout(r, 800))
    return l
  }, { api: API, id: xSym.id })
  await until(pl, ({ x, l }) => { const o = canvas.pczm.objects.find(o => o.id === x); return !!o && !o.isRevealed && canvas.pczm.objects.some(o => o.id === l) }, { x: xSym?.id, l: xLine }, { timeout: 10000 }).catch(() => {})
  await pl.mouse.move(700, 400)
  await pl.keyboard.press('Control+z')
  await pl.waitForTimeout(scaled(1500))
  const afterUndo = await saved(gm)
  const xAfter = afterUndo.find(o => o.id === xSym?.id)
  const lAfter = afterUndo.find(o => o.id === xLine)
  p.check(!!xAfter && xAfter.isRevealed === false && lAfter?.points?.[0]?.sourceId === xSym?.id,
    "a player's undo leaves alone a symbol the Gamemaster hid since, and the Gamemaster's line stays linked to it", { kept: !!xAfter, revealed: xAfter?.isRevealed, link: lAfter?.points?.[0] })

  // P9: a player's drawing and the Gamemaster's at the same moment are both kept.
  await Promise.all([
    clickAt(pl, { x: 1600, y: 1000 }),
    gm.evaluate(async (api) => { const a = eval(api); await new Promise(r => setTimeout(r, 400)); await a.add(a.symbol({ x: 1800, y: 1000 })) }, API)
  ])
  const both = await until(gm, () => {
    const list = (canvas.pczm.constructor.readFlag(canvas.scene)?.objects ?? []).filter(o => o.type === 'symbol' && o.point?.point && Math.abs(o.point.point[1] - 1000) <= 4)
    return list.some(o => Math.abs(o.point.point[0] - 1600) <= 4) && list.some(o => Math.abs(o.point.point[0] - 1800) <= 4)
  }, null, { timeout: 10000 }).catch(() => false)
  const bothOnPlayer = both && await until(pl, () => {
    const list = canvas.pczm.objects.filter(o => o.point?.point && Math.abs(o.point.point[1] - 1000) <= 4)
    return list.some(o => Math.abs(o.point.point[0] - 1600) <= 4) && list.some(o => Math.abs(o.point.point[0] - 1800) <= 4)
  }, null, { timeout: 10000 }).catch(() => false)
  p.check(!!both && !!bothOnPlayer, "a player's symbol and the Gamemaster's made at the same moment are both kept, on both screens", { both, bothOnPlayer })

  // P9b: a Scene the player has no permission on (the usual case: players view the Scene the
  // Gamemaster shows them), the player still on it.
  await gm.evaluate(async (id) => { await game.scenes.get(id).update({ ownership: { default: 0 } }) }, sceneId)
  const onScene = await until(pl, (id) => canvas.scene?.id === id && !game.scenes.get(id)?.testUserPermission(game.user, 'LIMITED'), sceneId, { timeout: 10000 }).catch(() => false)
  await tool(pl, 'drawSymbol')
  await clickAt(pl, { x: 2000, y: 1000 })
  const noPermission = await symbolNear(gm, 2000, 1000)
  await gm.evaluate(async (id) => { await game.scenes.get(id).update({ ownership: { default: 2 } }) }, sceneId)
  p.check(onScene && !!noPermission, "a player's drawing is saved on the Scene they view though they have no permission on it", { onScene, saved: !!noPermission })

  // P10: taken off the list while on the layer.
  await tool(pl, 'selectObject')
  await setEditors(gm, [])
  const revoked = await until(pl, () => !ui.controls.controls?.pczm && !canvas.pczm.active && ui.controls.control?.name !== 'pczm', null, { timeout: 10000 }).catch(() => false)
  p.check(!!tools && !!revoked, 'a player taken off the list while on the map layer loses the control at once', { revoked })

  // P11: no Gamemaster online, no control; it comes back when one joins.
  await setEditors(gm, [playerId])
  let regranted = await until(pl, () => !!ui.controls.controls?.pczm, null, { timeout: 10000 }).catch(() => false)

  // P10b: taken off the list while the player's canvas is being drawn again, on the map layer.
  await tool(pl, 'selectObject')
  await pl.evaluate(() => { canvas.draw() })
  await setEditors(gm, [])
  const afterRedraw = await until(pl, (id) => canvas.ready && canvas.scene?.id === id && !ui.controls.controls?.pczm && ui.controls.control?.name !== 'pczm' && !canvas.pczm.active,
    sceneId, { timeout: 20000 }).catch(() => false)
  p.check(!!afterRedraw, 'a player taken off the list while their canvas is drawn again ends on a working canvas without the map control', { afterRedraw })
  await setEditors(gm, [playerId])
  regranted = regranted && await until(pl, () => !!ui.controls.controls?.pczm, null, { timeout: 10000 }).catch(() => false)
  await gm.context().close().catch(() => {})
  const goneWithGm = await until(pl, () => !ui.controls.controls?.pczm, null, { timeout: 20000 }).catch(() => false)
  gmNow = await p.gmPage()
  // A new Gamemaster page opens on the active Scene: back to the probe's.
  await viewScene(gmNow, sceneId).catch(() => {})
  const backWithGm = await until(pl, () => !!ui.controls.controls?.pczm, null, { timeout: 30000 }).catch(() => false)
  p.check(!!tools && !!regranted && !!goneWithGm && !!backWithGm, 'with no Gamemaster online a player has no map control, and it comes back when one joins', { regranted, goneWithGm, backWithGm })

  // P13: Foundry's Query Users permission, taken away while the player is on the map layer and given back.
  const queryRoles = await gmNow.evaluate(() => {
    const roles = game.permissions?.QUERY_USER
    return Array.isArray(roles) ? [...roles] : Array.fromRange(CONST.USER_ROLES.GAMEMASTER + 1).slice(CONST.USER_PERMISSIONS.QUERY_USER.defaultRole)
  })
  const setQueryRoles = (page, roles) => page.evaluate(async (roles) => {
    const perms = foundry.utils.deepClone(game.permissions ?? {})
    perms.QUERY_USER = roles
    await game.settings.set('core', 'permissions', perms)
  }, roles)
  p.cleanup(() => setQueryRoles(gmNow, queryRoles).catch(() => {}))
  await tool(pl, 'selectObject')
  await pl.evaluate(() => {
    window.__pczmRejections = []
    window.addEventListener('unhandledrejection', (e) => { window.__pczmRejections.push(String(e.reason?.message ?? e.reason)) })
  })
  await setQueryRoles(gmNow, queryRoles.filter(r => r !== 1))
  const permOff = await until(pl, () => !game.user.hasPermission('QUERY_USER') && !ui.controls.controls?.pczm && ui.controls.control?.name !== 'pczm' &&
    !canvas.pczm.active && game.keybindings.actions.get('point-crawl-and-zone-maps.drawSymbolTool')?.restricted === true, null, { timeout: 10000 }).catch(() => false)
  const permOffState = await pl.evaluate(() => ({
    control: !!ui.controls.controls?.pczm,
    active: canvas.pczm.active,
    restricted: game.keybindings.actions.get('point-crawl-and-zone-maps.drawSymbolTool')?.restricted ?? null,
    rejections: window.__pczmRejections
  }))
  await setQueryRoles(gmNow, queryRoles)
  const permOn = await until(pl, () => game.user.hasPermission('QUERY_USER') && !!ui.controls.controls?.pczm &&
    game.keybindings.actions.get('point-crawl-and-zone-maps.drawSymbolTool')?.restricted === false, null, { timeout: 10000 }).catch(() => false)
  const permOnKeys = await keysOf(pl)
  p.check(!!permOff && !!permOn && permOffState.rejections.length === 0,
    "Foundry's Query Users permission taken from a player on the map layer takes the control and the keys at once, and given back gives them back", { permOffState, permOnKeys })

  // P14: the relay's key in an update by a user who is not a Gamemaster (here one who owns another Scene) is not a relayed save.
  const ownedId = await gmNow.evaluate(async ({ name, playerId }) => (await foundry.documents.Scene.create({
    name, width: 1000, height: 1000, padding: 0, navigation: false, ownership: { default: 0, [playerId]: 3 }
  })).id, { name: `${PROBE_TAG} players owned`, playerId })
  p.cleanup(() => gmNow.evaluate(async (id) => { await game.scenes.get(id)?.delete() }, ownedId).catch(() => {}))
  await pl.evaluate(() => {
    window.__pczmSession = null
    Hooks.on('updateScene', (scene, changes, options) => { if (options?.pczmRelay?.session) window.__pczmSession ??= options.pczmRelay.session })
  })
  await tool(pl, 'drawSymbol')
  await clickAt(pl, { x: 400, y: 1800 })
  const first = await symbolNear(gmNow, 400, 1800)
  const session = await until(pl, () => window.__pczmSession, null, { timeout: 5000 }).catch(() => null)
  const forged = await pl.evaluate(async ({ id, session }) => {
    try {
      await game.scenes.get(id).update({ 'flags.world.pczmProbe': 1 }, { pczmRelay: { session, seq: 1e15, generation: 0, userId: game.user.id } })
      return 'sent'
    } catch (err) { return String(err?.message ?? err) }
  }, { id: ownedId, session })
  await pl.waitForTimeout(scaled(800))
  await clickAt(pl, { x: 700, y: 1800 })
  const after = await symbolNear(gmNow, 700, 1800)
  p.check(!!first && !!session && forged === 'sent' && !!after,
    "a player's saves still land after another user's Scene update carries the relay's key with their session", { first: !!first, session: !!session, forged, after: !!after })

  // P12: crafted saves the Gamemaster's client must refuse or repair. Last: code that takes them breaks the map.
  const rs = await gmNow.evaluate(async (api) => {
    const a = eval(api)
    const [s] = await a.add([a.symbol({ x: 2400, y: 1700 })])
    const [l] = await a.add([a.line({ from: s, to: [2700, 1700] })])
    await new Promise(r => setTimeout(r, 800))
    return { s, l }
  }, API)
  await until(pl, (id) => !!canvas.pczm.objects.find(o => o.id === id), rs.l, { timeout: 10000 }).catch(() => {})
  const crafted2 = await pl.evaluate(async ({ q, sceneId, rs }) => {
    const gmUser = game.users.activeGM
    let seq = 100
    const ask = async (objects) => {
      try { return await gmUser.query(q, { v: 1, sceneId, objects, session: 'craftedSession02', seq: ++seq, generation: 1 }, { timeout: 10000 }) } catch (err) { return { error: String(err?.message ?? err) } }
    }
    const sym = (id, x, y, extra = {}) => ({ id, type: 'symbol', point: { point: [x, y], sourceId: null, sourceT: null }, symbol: 'minor-site', isRevealed: true, sort: 1, ...extra })
    const label = (id, point, extra = {}) => ({ id, type: 'text', point, offset: [0, -50], text: 'x', style: 'normal', isRevealed: true, sort: 2, ...extra })
    return {
      removeLinked: await ask({ [rs.s]: null }),
      // The symbol passes the first checks and is refused by the object check (its sort is not a number).
      dangling: await ask({ craftedSym02: sym('craftedSym02', 2400, 1900, { sort: 'x' }), craftedLabel02: label('craftedLabel02', { point: null, sourceId: 'craftedSym02', sourceT: null }) }),
      badText: await ask({ craftedLabel03: label('craftedLabel03', { point: [2600, 1900], sourceId: null, sourceT: null }, { text: { toString: 1 } }) }),
      protoId: await ask({ hasOwnProperty: sym('hasOwnProperty', 2800, 1900) })
    }
  }, { q: QUERY, sceneId, rs })
  const after12 = await saved(gmNow)
  const pinnedLine = after12.find(o => o.id === rs.l)?.points?.[0]
  p.check(!after12.some(o => o.id === rs.s) && !!pinnedLine && !pinnedLine.sourceId && Math.abs((pinnedLine.point?.[0] ?? 0) - 2400) <= 4,
    "a crafted save that deletes a symbol without the lines linked to it leaves those lines' ends where they were, unlinked", { removeLinked: crafted2.removeLinked, pinnedLine })
  p.check(crafted2.dangling?.refused?.length === 2 && !crafted2.dangling?.applied?.length && !after12.some(o => o.id === 'craftedLabel02'),
    'a crafted label linked to a symbol that is refused is refused with it', { dangling: crafted2.dangling })
  p.check(crafted2.badText?.refused?.length === 1 && !crafted2.badText?.applied?.length && !after12.some(o => o.id === 'craftedLabel03'),
    'a crafted label whose text is not text is refused', { badText: crafted2.badText })
  p.check(crafted2.protoId?.refused?.length === 1 && !crafted2.protoId?.applied?.length && !after12.some(o => o.id === 'hasOwnProperty'),
    'a crafted object whose id is a name every script object has (hasOwnProperty) is refused', { protoId: crafted2.protoId })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
