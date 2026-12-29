import { createReporter } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * The all-year 1995-2014 baseline came from ACCESS-CM2 alone while every projection
 * averages 4 models, so each anomaly mixed warming with model differences. Its max/min
 * were named avg_summer_max / avg_winter_min though they are all-year means, and the
 * dashboard fell back to them (then to 0) for the summer/winter baseline.
 */
const report = createReporter('One model set; no mislabelled all-year fields')
const temps = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/metro_temperature_projections.json', import.meta.url)))
const entries = Object.entries(temps)

const notFour = entries.filter(([, m]) => m.baseline_1995_2014?.models_used !== 4 || !/4-model/.test(m.annual_baseline_source || '')).map(([k]) => k)
report.ok(`every baseline is a 4-model historical mean (${entries.length} metros)`, notFour.length === 0, notFour.join(', '))
const oldNames = entries.filter(([, m]) => 'avg_summer_max' in m.baseline_1995_2014 || 'avg_winter_min' in m.baseline_1995_2014).map(([k]) => k)
report.ok('no baseline field is called avg_summer_max / avg_winter_min', oldNames.length === 0, oldNames.join(', '))
const rowsWithOld = entries.flatMap(([k, m]) => Object.values(m.projections).flatMap(d => Object.values(d)))
  .filter(r => 'summer_max' in r || 'winter_min' in r).length
report.ok('no projection row has summer_max / winter_min', rowsWithOld === 0, `${rowsWithOld} rows`)
const hasNew = entries.every(([, m]) => typeof m.baseline_1995_2014.avg_annual_tmax === 'number' && typeof m.baseline_1995_2014.avg_annual_tmin === 'number')
report.ok('every baseline has avg_annual_tmax / avg_annual_tmin', hasNew)

const src = readFileSync(new URL('../apps/climate-studio/src/utils/metroChartData.ts', import.meta.url), 'utf8')
const fn = name => (src.match(new RegExp(`function ${name}\\([^]*?\\n}`)) || [''])[0]
for (const name of ['resolveSummerBaseline', 'resolveWinterBaseline']) {
  const body = fn(name)
  report.ok(`${name} has no all-year or 0 fallback`, body && !/avg_summer_max|avg_winter_min|\?\?\s*0\b/.test(body), body.slice(0, 160))
}
process.exit(report.finish() ? 0 : 1)
