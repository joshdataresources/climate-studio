import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The Layers and Features panels share one layout: the panel itself has no padding, the
 * dividers run edge to edge, and the header, list and footer carry the same insets.
 * Layers used to pad the whole panel, so its dividers stopped 16px short of each side.
 */
const report = createReporter('Layers and Features panels share spacing')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
await page.locator('.feature-card').first().waitFor({ timeout: 30000 })

const measure = (title, cardClass) => page.evaluate(([title, cardClass]) => {
  const h3 = [...document.querySelectorAll('.widget-container h3')].find(h => h.textContent.trim() === title)
  const panel = h3.closest('.widget-container'), p = panel.getBoundingClientRect()
  const inner = { l: p.left + panel.clientLeft, r: p.left + panel.clientLeft + panel.clientWidth, t: p.top + panel.clientTop }
  const divider = [...panel.children].find(e => parseFloat(getComputedStyle(e).borderTopWidth) > 0).getBoundingClientRect()
  const card = panel.querySelector(cardClass).getBoundingClientRect()
  const action = [...panel.querySelectorAll('button')].find(b => /^(Remove|View|Collapse|Expand) All/.test(b.textContent.trim())).getBoundingClientRect()
  const r = n => Math.round(n * 10) / 10
  return {
    dividerLeft: r(divider.left - inner.l), dividerRight: r(inner.r - divider.right), headerHeight: r(divider.top - inner.t),
    titleInset: r(h3.getBoundingClientRect().left - inner.l),
    cardLeft: r(card.left - inner.l), cardTop: r(card.top - divider.top), footerInset: r(action.left - inner.l),
  }
}, [title, cardClass])

const layers = await measure('Layers', '.layer-card'), features = await measure('Features', '.feature-card')
report.ok('the Layers header divider runs edge to edge', layers.dividerLeft === 0 && layers.dividerRight === 0, `${layers.dividerLeft}px / ${layers.dividerRight}px short`)
for (const key of Object.keys(features)) report.ok(`${key} matches`, layers[key] === features[key], `Layers ${layers[key]}, Features ${features[key]}`)

// A collapsed Features card is evenly padded above and below its title.
await page.locator('.feature-card').first().locator('h4').first().click()
const pad = await page.locator('.feature-card').first().evaluate(c => {
  const b = c.getBoundingClientRect(), h = c.querySelector('h4').getBoundingClientRect()
  return { above: Math.round(h.top - b.top), below: Math.round(b.bottom - h.bottom) }
})
report.ok('a collapsed Features card is evenly padded', Math.abs(pad.above - pad.below) <= 1, JSON.stringify(pad))

// Without panel padding the dropdown must still open fully visible, inside the window.
await page.getByRole('button', { name: 'Manage Layers' }).click()
const last = page.locator('label', { hasText: 'Topographic Relief' }).last()
report.ok('Manage Layers still opens in full view', await last.evaluate(e => {
  const b = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
}))

// Phone: the collapsed Layers header is evenly padded.
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
await phone.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
await phone.getByRole('button', { name: 'Open layers' }).click()
await phone.getByRole('button', { name: 'Collapse Layers' }).click()
await phone.getByRole('button', { name: 'Expand Layers' }).waitFor({ timeout: 10000 })
const gaps = await phone.getByRole('button', { name: 'Expand Layers' }).evaluate(b => {
  const panel = b.closest('.widget-container'), p = panel.getBoundingClientRect(), h = panel.querySelector('h3').getBoundingClientRect()
  return { above: Math.round(h.top - p.top), below: Math.round(p.bottom - h.bottom), left: Math.round(h.left - p.left) }
})
report.ok('collapsed on a phone, the Layers header is evenly padded', Math.abs(gaps.above - gaps.below) <= 1 && gaps.left === 17, JSON.stringify(gaps))

await browser.close()
process.exit(report.finish() ? 0 : 1)
