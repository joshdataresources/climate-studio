import { readFileSync } from 'node:fs'
import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * factories-expanded.json gives every site an environmental_risk block (risk score,
 * heat/drought/wildfire/water risk, a 2040 projection) with no source, and markers
 * were coloured by that score, defaulting to 5 when missing. Data
 * centres come from Epoch AI; annual electricity is power × 8,760 h and must say so.
 */
const report = createReporter('Facility panels show no unsourced risk figures')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })

const openFeature = async (layerId, lat, lng) => {
  // Fly to the feature, then click it where the map draws it.
  await page.evaluate(([lat, lng]) => window.__climateMap.jumpTo({ center: [lng, lat], zoom: 9 }), [lat, lng])
  await page.waitForTimeout(2500)
  const pt = await page.evaluate(([lat, lng]) => {
    const m = window.__climateMap
    const p = m.project([lng, lat]); const r = m.getCanvas().getBoundingClientRect()
    return { x: r.left + p.x, y: r.top + p.y }
  }, [lat, lng])
  await page.mouse.click(pt.x, pt.y)
  await page.waitForTimeout(1500)
}

await page.goto(`${BASE_URL}/?layers=factories,ai_data_centers`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
await page.waitForFunction(() => window.__climateMap && window.__climateMap.getLayer('factory-circles'), null, { timeout: 30000 })

const paint = await page.evaluate(() => window.__climateMap.getPaintProperty('factory-circles', 'circle-color'))
report.ok('factory markers use one colour, not the unsourced risk score', typeof paint === 'string', JSON.stringify(paint))

const factory = await page.evaluate(async () => {
  const src = window.__climateMap.getSource('factories')
  const data = await src.getData()
  const f = data.features[0]
  return { name: f.properties.name, risk: f.properties.risk_score, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }
})
report.ok('factory features carry no risk_score', factory.risk === undefined)

await openFeature('factory-circles', factory.lat, factory.lng)
const note = page.locator('[data-testid="factory-risk-note"]')
report.ok(`clicking ${factory.name} opens its panel`, (await note.count()) === 1)
const panelText = (await note.count()) ? await note.locator('xpath=ancestor::div[contains(@class,"widget-container")][1]').innerText() : ''
report.ok('no Climate Risk Score is shown', !/Risk Score/i.test(panelText))
report.ok('no heat, drought or wildfire risk rating is shown', !/Heat Risk|Drought Risk|Wildfire Risk|Water Risk|Water Stress/i.test(panelText))
report.ok('no 2040 projection is shown', !/2040/.test(panelText))
report.ok('the panel says no sourced assessment exists', /No sourced site-level climate-risk assessment/.test(panelText))

// Close it, then open a data centre.
await page.keyboard.press('Escape')
const dc = await page.evaluate(async () => {
  const m = window.__climateMap
  const id = Object.keys(m.style._layers).find(l => /datacenter|data-center/i.test(l) && m.getLayer(l).type === 'circle')
  const src = m.getSource(m.getLayer(id).source)
  const data = await src.getData()
  const f = data.features[0]
  return { id, name: f.properties.name, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }
})
await openFeature(dc.id, dc.lat, dc.lng)
const elec = page.locator('[data-testid="dc-electricity"]')
report.ok(`clicking ${dc.name} opens its panel`, (await elec.count()) === 1)
const elecText = (await elec.count()) ? await elec.innerText() : ''
report.ok('annual electricity is labelled as a full-load estimate', /assumes full load/.test(elecText), elecText)

// Status badges. Close the open panel first: it covers the middle of the map.
// Returns the text with More details open; what it showed before that is in closedText.
let closedText = '', closedHeight = 0
const openSite = async (name, headings = [name]) => {
  const open = page.locator('.widget-container').filter({ has: page.locator('h2') })
  await open.locator('h2').locator('xpath=../following-sibling::button').click()
  await open.waitFor({ state: 'detached', timeout: 5000 })
  const at = await page.evaluate(async ([id, name]) => {
    const m = window.__climateMap
    const f = (await m.getSource(m.getLayer(id).source).getData()).features.find(f => f.properties.name === name)
    return { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }
  }, [dc.id, name])
  await openFeature(dc.id, at.lat, at.lng)
  const panel = page.locator('.widget-container').filter({ has: page.locator('h2', { hasText: new RegExp(headings.join('|')) }) })
  await panel.waitFor({ timeout: 10000 })
  closedText = await panel.innerText()
  closedHeight = (await panel.boundingBox()).height
  await panel.getByRole('button', { name: 'More details' }).click()
  await panel.locator('[data-testid="dc-more-details"]').waitFor({ timeout: 5000 })
  return panel.innerText()
}

// A built, low-impact site fell through to the "Announced" badge.
const built = await openSite('xAI QTS Atlanta')
report.ok('an operating, low-impact site is badged Built', /\bBuilt\b/.test(built) && /Power Now/.test(built) && !/Under construction/.test(built), built.slice(0, 120))

const building = await openSite('Meta Hyperion')
report.ok('a site being built is badged Under construction', /Under construction/.test(building) && !/\bBuilt\b|Power Now/.test(building), building.slice(0, 160))
report.ok('its power is labelled as planned', /Planned Power\s+2,786 MW/.test(building))
report.ok('it shows when construction started', /Construction Started\s+2024/.test(building))
report.ok('it shows when first power is expected', /First Power Expected\s+2028/.test(building))
// Where its power comes from: the site's own plant first, then the regional average, labelled as one.
report.ok('a site with its own gas plants says fossil fuel', /Power Source\s+Fossil fuel: gas plant planned for this site/.test(building), building.slice(0, 600))
report.ok('the regional mix is labelled as an average, not its own supply', /average for the region, not this site's own supply/.test(building))
report.ok('the claim about the site links to its source',
  await page.locator('[data-testid="dc-power-source"] p a').first().getAttribute('href').then(h => /^https:/.test(h)))
report.ok('no unsourced jobs, acreage, cooling or grid-strain figures', !/Jobs|acres|sq ft|Cooling System|Grid Strain/i.test(building))
report.ok('the panel credits Epoch AI', /Epoch AI \(CC BY\), as of \d{4}-\d\d-\d\d/.test(building))
const links = await page.locator('[data-testid="dc-sources"] a').evaluateAll(as => as.map(a => a.href))
report.ok('it links to its sources', links.length > 1 && links.every(h => /^https?:/.test(h)), links.join(' '))

const hydro = await openSite('Google The Dalles')
report.ok('a hydro region names the dams and river', /Grand Coulee, Chief Joseph, John Day \(Columbia River\)/.test(hydro))
report.ok('the dams, the mix caveat and the note wait behind More details',
  !/largest dams|not this site's own supply|Building 2 is estimated/.test(closedText) && /Building 2 is estimated/.test(hydro), closedText.slice(0, 200))
report.ok('the closed panel still calls the mix a regional average', /Regional grid mix \(average\)/.test(closedText))
report.ok('the closed panel is shorter than the open one',
  closedHeight < (await page.locator('.widget-container').filter({ has: page.locator('h2') }).boundingBox()).height, `${closedHeight}px`)
report.ok('the dates sit in the right-hand column',
  (await page.locator('.detail-popup-right-col').getByText('First Power Recorded').count()) === 1)
await page.setViewportSize({ width: 390, height: 844 })
report.ok('on a phone, where the right column is hidden, the dates still show',
  await page.locator('[data-testid="dc-dates-mobile"]').getByText('First Power Recorded').isVisible() &&
  !(await page.locator('.detail-popup-right-col').isVisible()))
await page.setViewportSize({ width: 1600, height: 1000 })
report.ok('on a wide screen the dates show once', !(await page.locator('[data-testid="dc-dates-mobile"]').isVisible()))
report.ok('a mixed grid is not called hydro', /Regional grid: mixed, fossil fuel largest/.test(hydro))
// The longest note in the list used to push the close button off the top.
await openSite('Colossus 2')
await page.setViewportSize({ width: 1440, height: 900 })
const tall = await page.locator('.detail-popup-panel').boundingBox()
report.ok('the longest panel stays on screen with details open', tall.y >= 0 && tall.y + tall.height <= 900, JSON.stringify(tall))
await page.setViewportSize({ width: 390, height: 844 })
// The panel slides to its new place after the resize, so wait for it to settle.
const closeOnTop = await page.waitForFunction(() => {
  const b = document.querySelector('.detail-popup-panel h2').parentElement.nextElementSibling
  const r = b.getBoundingClientRect()
  return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
}, null, { timeout: 5000 }).then(() => true, () => false)
report.ok('on a phone nothing covers its close button', closeOnTop)
await page.setViewportSize({ width: 1600, height: 1000 })
const unknown = await openSite('Google Omaha')
report.ok('a site with nothing published says so', /We found no published supply for this site itself/.test(unknown))

// Two sites share one address, so the map can only be clicked for one of them.
const names = ['OpenAI Stargate Abilene', 'Crusoe Abilene Expansion']
await openSite(names[0], names)
const heading = page.locator('.widget-container h2').filter({ hasText: /Abilene/ })
const first = await heading.innerText()
const other = names.find(n => n !== first)
await page.getByRole('button', { name: `Also at this address: ${other}` }).click()
report.ok('a site sharing an address can be opened from the other', (await heading.innerText()) === other)

// The data itself.
const power = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/datacenter-power.json', import.meta.url), 'utf8'))
report.ok('every site has a power record', Object.keys(power.sites).length >= 79 && Object.values(power.sites).every(s => power.regions[s.region]))
report.ok('each regional mix adds up to 100%',
  Object.values(power.regions).every(r => Math.abs(Object.values(r.mix_pct).reduce((a, b) => a + b, 0) - 100) < 0.5))
const sites = await page.evaluate(async id => (await window.__climateMap.getSource(window.__climateMap.getLayer(id).source).getData()).features, dc.id)
report.ok('the map has the full US list', sites.length >= 79, String(sites.length))
const inUS = ([lng, lat]) => lng > -125 && lng < -66 && lat > 24 && lat < 50
report.ok('every site is inside the contiguous US', sites.every(f => inUS(f.geometry.coordinates)))

// Switching theme replaces the whole map style, which drops every layer the app added.
await page.getByText('Dark', { exact: true }).click()
await page.waitForFunction(() => !window.__climateMap.getLayer('datacenter-circle'), null, { timeout: 10000 }).catch(() => {})
const back = await page.waitForFunction(() => window.__climateMap.getLayer('datacenter-circle'), null, { timeout: 15000 }).then(() => true, () => false)
report.ok('data centres stay on the map in dark mode', back)

await browser.close()
process.exit(report.finish() ? 0 : 1)
