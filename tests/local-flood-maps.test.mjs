import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * City and state flood maps: a checkbox on the FEMA card in the Features panel.
 *
 * Each publisher's service must really draw, nothing is fetched until the box is ticked,
 * and a service that is down must say so rather than leave a blank that reads as "no risk".
 */
const report = createReporter('City and state flood maps')
const browser = await launchBrowser()

const HOSTS = {
  California: /utility\.arcgis\.com\/.*\/BAM\/MapServer\/export/,
  'New York City': /DEP_Stormwater_Flood_Extreme_SLR_2080s\/MapServer\/tile/,
  Austin: /maps\.austintexas\.gov\/.*Floodplain\/MapServer\/export/,
  Charlotte: /meckgis\.mecklenburgcountync\.gov\/.*CommunityFloodplain\/MapServer\/export/,
}
const isLocal = url => Object.values(HOSTS).some(h => h.test(url))

async function open(width, before) {
  const page = await browser.newPage({ viewport: { width, height: 1000 } })
  await before?.(page)
  await page.goto(`${BASE_URL}/?lat=33.45&lng=-112.07&z=11`, { waitUntil: 'domcontentloaded' })
  await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
  const card = page.locator('.layer-card').filter({ hasText: 'FEMA Flood Zones' }).first()
  await card.click({ position: { x: 60, y: 12 } })
  if (width < 1000) await page.getByRole('button', { name: 'Features', exact: true }).click()
  const box = page.getByRole('checkbox', { name: /City and state flood maps/ })
  await box.waitFor({ timeout: 15000 })
  return { page, box, card }
}

async function desktop() {
  const requested = []
  const drawn = []
  const { page, box, card } = await open(1600, async p => {
    p.on('request', r => { if (isLocal(r.url())) requested.push(r.url()) })
    p.on('response', async r => {
      if (isLocal(r.url()) && r.ok() && r.headers()['content-type']?.startsWith('image/')) {
        drawn.push({ url: r.url(), size: (await r.body().catch(() => [])).length })
      }
    })
  })
  report.ok('off by default', !(await box.isChecked()))
  await page.waitForTimeout(1500)
  report.ok('nothing is fetched until it is ticked', requested.length === 0, requested[0])
  await box.check()
  await page.waitForTimeout(1500)
  report.ok('nothing is fetched where no local map exists (Phoenix)', requested.length === 0, requested[0])

  const list = page.getByTestId('local-flood-maps')
  for (const [place, host] of Object.entries(HOSTS)) {
    await list.getByRole('button', { name: place, exact: true }).click()
    // An empty 512px PNG from these servers is 2,231 bytes, so over 3,000 means shapes were drawn.
    const real = () => drawn.some(d => host.test(d.url) && d.size > 3000)
    for (let i = 0; i < 40 && !real(); i++) await page.waitForTimeout(500)
    report.ok(`${place}: flood areas arrive from the publisher`, real(), `${drawn.filter(d => host.test(d.url)).length} images`)
  }
  report.ok('no failure notes when the services work', await list.getByRole('status').count() === 0)
  report.ok('says the scores stay on FEMA', await list.getByText('City scores use FEMA data only').count() === 1)

  await card.click({ position: { x: 60, y: 12 } })
  await page.waitForTimeout(500)
  const after = requested.length
  await page.mouse.move(800, 500)
  await page.mouse.wheel(0, -300)
  await page.waitForTimeout(2000)
  report.ok('turning FEMA off turns these off too', requested.length === after)
  await page.close()
}

async function tablet() {
  const { page, box } = await open(900)
  await box.check()
  report.ok('tablet: the checkbox lists all four places',
    await page.getByTestId('local-flood-maps').getByRole('button').count() === 4)
  await page.close()
}

async function serviceDown() {
  const { page, box } = await open(1600, p => p.route(HOSTS.Austin, r => r.fulfill({ status: 503, body: '' })))
  await box.check()
  const list = page.getByTestId('local-flood-maps')
  await list.getByRole('button', { name: 'Austin', exact: true }).click()
  const note = list.getByRole('status')
  await note.first().waitFor({ timeout: 15000 }).catch(() => {})
  report.ok('a service that is down says so, once', await note.count() === 1)
  await page.close()
}

async function recolour() {
  const page = await browser.newPage()
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  const px = await page.evaluate(async () => {
    const mod = await import('/src/utils/localFloodTiles.ts')
    const p = new Uint8ClampedArray([255, 170, 0, 128, 9, 9, 9, 0])
    mod.recolorLocalFloodPixels(p)
    return { p: [...p], colour: [...mod.LOCAL_FLOOD_COLOR] }
  })
  report.ok('drawn pixels take the local colour and keep their opacity', px.p.slice(0, 4).join() === [...px.colour, 128].join())
  report.ok('empty pixels are untouched', px.p.slice(4).join() === '9,9,9,0')
  await page.close()
}

// Switching theme replaces the whole map style, which drops every layer the app added.
async function themeSwitch() {
  const { page, box } = await open(1600)
  await box.check()
  const order = () => page.evaluate(() => window.__climateMap.getStyle().layers.map(l => l.id).filter(id => /flood/.test(id)))
  const layers = n => page.waitForFunction(n =>
    window.__climateMap.getStyle()?.layers.filter(l => /flood/.test(l.id)).length === n, n, { timeout: 15000 }).then(() => true, () => false)
  await layers(5)
  await page.getByText('Dark', { exact: true }).click()
  await layers(0)
  const back = await layers(5)
  report.ok('dark mode keeps FEMA and all four local maps, FEMA underneath', back && (await order())[0] === 'fema-flood-layer', (await order()).join())
  await page.close()
}

await Promise.all([desktop(), tablet(), serviceDown(), recolour(), themeSwitch()])
await browser.close()
process.exit(report.finish() ? 0 : 1)
