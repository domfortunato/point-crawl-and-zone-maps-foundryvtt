#!/usr/bin/env node
// dev:guide: the guide in the game. A Gamemaster opens it from a button at the end of the Point Crawl
// and Zone Maps tools, or from Configure Settings, and reads it in a window: a list of sections and
// the one picked, drawn from the guide shipped with the module (guide/en.md, Markdown). A link to
// another section opens that section; a search narrows the list to the sections that mention the
// words. Opening it again brings the same window forward rather than a second one.
import { MODULE_ID, moduleWarnings, probe, probeScene, scaled, sweep, tool, until } from './lib.mjs'

const p = probe('dev:guide', { watchdogMs: 300000 })
const WINDOW = '#pczm-guide'

/** What the guide window shows: its section list (with which are shown and active) and the body's headings. */
const shown = (page) => page.evaluate((sel) => {
  const app = document.querySelector(sel)
  if (!app) return null
  const entries = [...app.querySelectorAll('[data-action="section"]')]
  return {
    count: entries.length,
    titles: entries.map(b => b.textContent.trim()),
    visible: entries.filter(b => !b.closest('[hidden]')).map(b => b.dataset.section),
    active: entries.filter(b => b.classList.contains('active')).map(b => b.dataset.section),
    headings: [...app.querySelectorAll('.pczm-guide-body h1, .pczm-guide-body h2, .pczm-guide-body h3')].map(h => h.id),
    error: app.querySelector('.pczm-guide-error')?.textContent ?? null,
    none: !app.querySelector('.pczm-guide-none')?.hidden,
    windows: document.querySelectorAll('.pczm-guide').length
  }
}, WINDOW)

try {
  const gm = await p.gmPage()
  await sweep(gm)
  await probeScene(p, gm, 'guide')
  await tool(gm, 'selectObject')

  // G1: the button.
  const button = await gm.evaluate(() => {
    const t = ui.controls.controls.pczm?.tools?.pczmGuide
    return t ? { button: !!t.button, title: t.title, named: game.i18n.has(t.title ?? ''), icon: t.icon } : null
  })
  p.check(!!button?.button && button.named, 'the Point Crawl and Zone Maps controls end with a Guide button, titled', button)

  // G2: it opens the guide.
  const served = await gm.evaluate(async (id) => {
    const r = await fetch(foundry.utils.getRoute(`modules/${id}/guide/en.md`)).catch(() => null)
    const text = r?.ok ? await r.text() : ''
    return { status: r?.status ?? null, sections: (text.match(/^## /gm) ?? []).length }
  }, MODULE_ID)
  p.check(served.status === 200 && served.sections >= 15, 'the module ships the guide in Markdown, with its sections', served)
  if (button) await gm.locator('#scene-controls [data-tool="pczmGuide"]').first().click()
  await until(gm, (sel) => !!document.querySelector(`${sel} .pczm-guide-body h1, ${sel} .pczm-guide-body h2`), WINDOW, { timeout: 10000 })
  const first = await shown(gm)
  await p.shot(gm, 'opened')
  p.check(first && first.count >= 15 && !first.error && first.active.length === 1 && first.headings.length > 0,
    'the button opens the guide: a list of its sections, the first one shown', first)

  // G3: a section picked from the list.
  const zones = gm.locator(`${WINDOW} [data-action="section"][data-section="zonearea-maps"]`)
  if (await zones.count()) await zones.first().click()
  await until(gm, (sel) => !!document.querySelector(`${sel} .pczm-guide-body #pczm-guide-zonearea-maps`), WINDOW, { timeout: 5000 })
  const picked = await shown(gm)
  p.check(picked?.headings?.[0] === 'pczm-guide-zonearea-maps' && JSON.stringify(picked.active) === '["zonearea-maps"]',
    'picking "Zone/Area Maps" shows that section, marked in the list', picked && { headings: picked.headings.slice(0, 3), active: picked.active })

  // G4: a link in the text to another section.
  const link = gm.locator(`${WINDOW} .pczm-guide-body a[href="#document-links"]`)
  const hasLink = (await link.count()) > 0
  if (hasLink) await link.first().click()
  await until(gm, (sel) => !!document.querySelector(`${sel} .pczm-guide-body #pczm-guide-document-links`), WINDOW, { timeout: 5000 })
  const followed = await shown(gm)
  p.check(hasLink && followed?.headings?.[0] === 'pczm-guide-document-links' && JSON.stringify(followed.active) === '["document-links"]',
    'a link in the text to "Document links" opens that section in the window', { hasLink, headings: followed?.headings?.slice(0, 2), active: followed?.active })

  // G5: the search.
  const search = gm.locator(`${WINDOW} input[type="search"]`)
  const hasSearch = (await search.count()) > 0
  if (hasSearch) {
    await search.first().fill('opacity')
    await gm.waitForTimeout(scaled(300))
  }
  const found = await shown(gm)
  p.check(hasSearch && found.visible.includes('opacity') && found.visible.length < found.count && !found.none,
    'searching "opacity" leaves only the sections that mention it in the list, the Opacity section among them', found && { visible: found.visible, count: found.count })
  if (hasSearch) {
    await search.first().fill('zzqqxx')
    await gm.waitForTimeout(scaled(300))
  }
  const nothing = await shown(gm)
  p.check(hasSearch && nothing.visible.length === 0 && nothing.none, 'a search nothing mentions empties the list and says so', nothing && { visible: nothing.visible, none: nothing.none })
  if (hasSearch) {
    await search.first().fill('')
    await gm.waitForTimeout(scaled(300))
  }
  const all = await shown(gm)
  p.check(all && all.visible.length === all.count && !all.none, 'an empty search lists every section again', all && { visible: all.visible.length, count: all.count })

  // G6: the button again brings the same window forward.
  await gm.locator('#scene-controls [data-tool="pczmGuide"]').first().click().catch(() => {})
  await gm.waitForTimeout(scaled(500))
  const again = await shown(gm)
  p.check(again?.windows === 1, 'opening the guide again keeps one guide window', again?.windows)

  // G7: Configure Settings has a button for it.
  await gm.evaluate(async () => { await foundry.applications.instances.get('pczm-guide')?.close({ animate: false }) })
  const menu = await gm.evaluate(async (id) => {
    await game.settings.sheet.render({ force: true })
    for (let i = 0; i < 40 && !game.settings.sheet.element?.querySelector(`[data-key="${id}.guide"]`); i++) await new Promise(r => setTimeout(r, 100))
    const b = game.settings.sheet.element?.querySelector(`[data-key="${id}.guide"]`)
    if (!b) return { button: false }
    b.click()
    return { button: true, label: b.textContent.trim() }
  }, MODULE_ID)
  const fromMenu = await until(gm, (sel) => !!document.querySelector(`${sel} .pczm-guide-body h1, ${sel} .pczm-guide-body h2`), WINDOW, { timeout: 8000 })
  p.check(menu.button && !!fromMenu && (await shown(gm))?.windows === 1, 'Configure Settings has an Open the guide button, which opens the guide window', menu)
  await gm.evaluate(async () => {
    await foundry.applications.instances.get('pczm-guide')?.close({ animate: false })
    await game.settings.sheet.close({ animate: false })
  })

  p.check(moduleWarnings(p.warnings).length === 0, 'no deprecation warning from this module', moduleWarnings(p.warnings))
} catch (err) {
  await p.threw(err)
}
await p.finish()
