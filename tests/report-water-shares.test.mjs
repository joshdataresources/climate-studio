import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The report said "40% of supply follows projected river flow. The rest (55% reservoir +
 * 40% imported + 5% groundwater) is held" for Phoenix: the "rest" listed the whole
 * supply, so the sentence added up to 140%. For every metro, the shares in the water
 * sentence must add up to 100% of supply, and each group's total must match its list.
 */
const report = createReporter('Report water shares add up to 100% of supply')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('[data-testid="leaderboard-title"]').waitFor({ timeout: 30000 })

const notes = await page.evaluate(async () => {
  const r = await import('/src/utils/resilienceScore.ts')
  const c = await import('/src/utils/cityReport.ts')
  const out = {}
  for (const m of r.rankMetros(2055, r.DEFAULT_WEIGHTS, 'ssp585')) {
    const html = c.buildCityReportHtml(m.metroKey, 2055, r.DEFAULT_WEIGHTS, 'ssp585')
    const div = document.createElement('div')
    div.innerHTML = html
    const li = [...div.querySelectorAll('*')].map(e => e.textContent).find(t => /^Water (is|follows)/.test(t.trim()) && t.length < 400)
    out[m.metroKey] = (li || '').trim()
  }
  return out
})

const sum = s => [...(s || '').matchAll(/(\d+)% [a-z_ -]+?(?= \+|\)|$)/g)].reduce((a, m) => a + Number(m[1]), 0)
const bad = []
for (const [metro, text] of Object.entries(notes)) {
  if (!text) { bad.push(`${metro}: no water sentence`); continue }
  const lists = [...text.matchAll(/\(([^)]*)\)/g)].map(m => m[1])
  const total = lists.reduce((a, l) => a + sum(l), 0)
  const partly = text.match(/(\d+)% of supply \(([^)]*)\) follows .*The other (\d+)% \(([^)]*)\)/)
  if (partly) {
    const [, p, pl, h, hl] = partly
    if (Number(p) + Number(h) !== 100 || sum(pl) !== Number(p) || sum(hl) !== Number(h)) bad.push(`${metro}: ${text}`)
  } else if (/% of supply/.test(text) || total !== 100) bad.push(`${metro}: ${total}% — ${text}`)
}
report.ok(`every metro's water sentence adds up to 100% (${Object.keys(notes).length} metros)`, bad.length === 0, bad.slice(0, 4).join(' || '))
report.ok(`Phoenix: ${notes.Phoenix}`, /40% of supply \(40% imported\) follows projected river flow\. The other 60% \(55% reservoir \+ 5% groundwater\)/.test(notes.Phoenix || ''))

await browser.close()
process.exit(report.finish() ? 0 : 1)
