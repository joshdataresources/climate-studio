/**
 * Environmental Resilience Index — scoring engine
 *
 * Turns the project's existing per-metro climate data into a comparable
 * 0–100 resilience score, higher = more resilient. Five dimensions:
 *
 *   heat     — from expanded_wet_bulb_projections.json (peak wet-bulb + extreme
 *              heat days), min-max normalized across all metros for the year.
 *              Forward-looking (per decade, to 2095). The wet-bulb file is
 *              SSP5-8.5 only; SSP2-4.5 heat is pattern-scaled from it (see
 *              scenarioHeatFactor).
 *   water    — ACCESS-WEIGHTED supply portfolio (metro-water-access.json,
 *              utility-documented mixes): Σ share × source-health, where
 *              rivers/reservoirs inherit projected flow retention
 *              (river-flow-projections.json), groundwater inherits aquifer
 *              stress (metro-aquifers.json), Great Lakes are buffered
 *              storage, desal/recycled are near climate-independent, and
 *              imports carry the source basin's health minus conveyance
 *              risk. Legacy river-mapping remains as fallback.
 *              Forward-looking (per decade).
 *   fire     — 100 − FEMA NRI wildfire risk percentile (WFIR_RISKS).
 *   flood    — 100 − max(inland IFLD_ALR_NPCTL, coastal CFLD_ALR_NPCTL):
 *              expected-annual-loss RATE percentiles, not *_RISKS magnitude
 *              percentiles (which scale with county size and pin big metros
 *              at ~100, adding no signal).
 *   capacity — adaptive capacity: mean of FEMA Community Resilience
 *              (RESL_SCORE) and inverted Social Vulnerability (100 − SOVI).
 *
 * fire / flood / capacity come from fema_nri_metros.json (NRI 2.0, per
 * principal county). NRI is a PRESENT-DAY snapshot, so those three dimensions
 * are held flat across projection decades; heat and water carry the trend.
 *
 * composite = (1 − capacityShare) · exposure + capacityShare · capacity
 *   where exposure is the weight-normalized mean of the available hazard
 *   dimensions (heat, water, fire, flood). Weights are tunable via
 *   ResilienceWeights (see DEFAULT_WEIGHTS).
 *
 * This is a self-contained, side-effect-free module: it reads committed JSON
 * and computes on demand. Provenance caveats (water declines are
 * literature-parameterized, ~19/52 metros have real river coverage, NRI is
 * present-day) live in docs/resilience-index-framework.html.
 */

import wetBulbData from '../data/expanded_wet_bulb_projections.json'
import riversData from '../data/rivers.json'
import riverFlowData from '../data/river-flow-projections.json'
import connectingRiversData from '../data/metro-connecting-rivers.json'
import nriData from '../data/fema_nri_metros.json'
import aquiferData from '../data/metro-aquifers.json'
import waterAccessData from '../data/metro-water-access.json'
import metroTempData from '../data/metro_temperature_projections.json'

export const RESILIENCE_DECADES = [2025, 2035, 2045, 2055, 2065, 2075, 2085, 2095]

/** Emissions scenarios the index can be computed under. Only scenarios with a
 * real heat source are offered: the wet-bulb file is SSP5-8.5, and the NEX-GDDP
 * temperature file carries both SSP2-4.5 and SSP5-8.5 (used to scale heat). */
export type ResilienceScenario = 'ssp245' | 'ssp585'
export const RESILIENCE_SCENARIOS: ReadonlyArray<{ id: ResilienceScenario; label: string; short: string }> = [
  { id: 'ssp245', label: 'SSP2-4.5 (intermediate emissions)', short: 'SSP2-4.5' },
  { id: 'ssp585', label: 'SSP5-8.5 (very high emissions)', short: 'SSP5-8.5' },
]
/** Default scenario (unchanged behaviour for existing callers). */
export const RESILIENCE_SCENARIO: ResilienceScenario = 'ssp585'
export const scenarioLabel = (s: ResilienceScenario) =>
  RESILIENCE_SCENARIOS.find(x => x.id === s)?.label ?? s

/** Tunable weighting for the composite. Dimension weights are relative (they
 * are normalized over the dimensions actually available for a metro);
 * capacityShare is the exposure-vs-capacity blend (0 = exposure only,
 * 1 = capacity only). */
export interface ResilienceWeights {
  heat: number
  water: number
  fire: number
  flood: number
  capacityShare: number
}

/** Equal hazard weights, 60:40 exposure:capacity. */
export const DEFAULT_WEIGHTS: ResilienceWeights = Object.freeze({
  heat: 1,
  water: 1,
  fire: 1,
  flood: 1,
  capacityShare: 0.4,
})

const wetBulb = wetBulbData as Record<string, any>
const rivers = ((riversData as any).features ?? []) as any[]
const riverFlow = ((riverFlowData as any).rivers ?? {}) as Record<string, any>
const connecting = ((connectingRiversData as any).features ?? []) as any[]
const nri = ((nriData as any).metros ?? {}) as Record<string, any>
const metroAquifers = ((aquiferData as any).metros ?? {}) as Record<string, any>
const waterAccess = ((waterAccessData as any).metros ?? {}) as Record<string, any>
const metroTemp = metroTempData as Record<string, any>

export interface WaterResult {
  score: number
  source: string
  coverage: 'portfolio' | 'river' | 'fallback'
  /** Share (0–1) of the supply whose health follows a projected river flow.
   * The remainder (unmapped rivers/reservoirs, groundwater, Great Lakes,
   * desal/recycled) is held at a present-day value, so it does not trend. */
  projectedShare: number
  /** Portfolio metros only: share (0–1) of total supply by source type, split into
   *  the part that follows a projected river flow and the part held at a present-day
   *  value. All values together sum to 1. */
  supplySplit?: SupplySplit
}

export interface SupplySplit {
  projected: Record<string, number>
  held: Record<string, number>
}

export interface MetroResilience {
  metroKey: string
  name: string
  lat: number
  lon: number
  year: number
  heat: number
  water: number
  /** 100 − NRI wildfire percentile; null when the metro has no NRI record. */
  fire: number | null
  /** 100 − max(inland, coastal) NRI flood EAL-rate percentile; null without NRI. */
  flood: number | null
  /** mean(RESL_SCORE, 100 − SOVI_SCORE); null without NRI. */
  capacity: number | null
  composite: number
  waterSource: string
  waterCoverage: 'portfolio' | 'river' | 'fallback'
  /** See WaterResult.projectedShare. */
  waterProjectedShare: number
  /** See WaterResult.supplySplit. */
  waterSupplySplit?: SupplySplit
  scenario: ResilienceScenario
  /** 'nri' when FEMA county data backs fire/flood/capacity. */
  nriCoverage: 'nri' | 'none'
  county?: string
}

const round1 = (x: number) => Math.round(x * 10) / 10
const cityKey = (name: string) => (name || '').split(',')[0].trim().toLowerCase()

/** The decade (2025 = 2025-2034, ...) that contains the year, clamped to the data. */
export function snapDecade(year: number): number {
  const first = RESILIENCE_DECADES[0], last = RESILIENCE_DECADES[RESILIENCE_DECADES.length - 1]
  return Math.min(last, Math.max(first, first + Math.floor((year - first) / 10) * 10))
}

/** NEX-GDDP-CMIP6 daily data ends in 2100, so the last decade is 2095-2100. */
export function decadeRangeLabel(decade: number): string {
  return `${decade}–${Math.min(decade + 9, 2100)}`
}

/** The index has SSP2-4.5 and SSP5-8.5 heat sources only. The dashboard's low
 *  scenario (SSP1-2.6) has no index, so it is shown under SSP2-4.5 and labelled. */
export function toResilienceScenario(scenario: string): ResilienceScenario {
  return scenario === 'ssp585' ? 'ssp585' : 'ssp245'
}

function norm(x: number, lo: number, hi: number): number {
  return hi === lo ? 0 : ((x - lo) / (hi - lo)) * 100
}

// ---- heat: min-max normalized on a FIXED global scale (all metros × all
// decades), so heat is ABSOLUTE and a metro's score falls as its wet-bulb /
// heat-days rise over time. Per-decade normalization hid that trend (every
// metro warmed together, so relative position — and the score — stayed flat),
// which made composite trajectories look straight. ----
let heatGlobalRange: { pmin: number; pmax: number; dmin: number; dmax: number } | null = null

function heatRange() {
  if (heatGlobalRange) return heatGlobalRange
  let pmin = Infinity, pmax = -Infinity, dmin = Infinity, dmax = -Infinity
  for (const c of Object.values(wetBulb)) {
    const proj = (c as any).projections ?? {}
    for (const y of RESILIENCE_DECADES) {
      const p = proj[String(y)]
      if (!p) continue
      if (p.peak_wet_bulb_F != null) { pmin = Math.min(pmin, p.peak_wet_bulb_F); pmax = Math.max(pmax, p.peak_wet_bulb_F) }
      if (p.days_over_95F != null) { dmin = Math.min(dmin, p.days_over_95F); dmax = Math.max(dmax, p.days_over_95F) }
    }
  }
  heatGlobalRange = { pmin, pmax, dmin, dmax }
  return heatGlobalRange
}

/**
 * Pattern-scaling factor for SSP2-4.5 heat, per decade: the ratio of warming
 * since 2025 under SSP2-4.5 vs SSP5-8.5, taken as the all-metro mean of annual
 * average temperature in metro_temperature_projections.json (NASA NEX-GDDP-CMIP6).
 * An ensemble mean is used because single-metro deltas from 4 models are noisy.
 * Result is roughly 1.0 in 2035 falling to ~0.5 by 2095, in line with IPCC AR6
 * WG1 Table SPM.1 (SSP2-4.5 ≈ half of SSP5-8.5's additional late-century warming).
 * Clamped to [0, 1]. SSP5-8.5 returns 1 (the wet-bulb data is SSP5-8.5).
 */
let heatFactorCache: Record<number, number> | null = null
export function scenarioHeatFactor(scenario: ResilienceScenario, dec: number): number {
  if (scenario === 'ssp585' || dec <= RESILIENCE_DECADES[0]) return 1
  if (!heatFactorCache) {
    heatFactorCache = {}
    const base = String(RESILIENCE_DECADES[0])
    for (const y of RESILIENCE_DECADES.slice(1)) {
      let a = 0, b = 0
      for (const m of Object.values(metroTemp)) {
        const s245 = m?.projections?.ssp245, s585 = m?.projections?.ssp585
        const a0 = s245?.[base]?.annual_avg, a1 = s245?.[String(y)]?.annual_avg
        const b0 = s585?.[base]?.annual_avg, b1 = s585?.[String(y)]?.annual_avg
        if ([a0, a1, b0, b1].some(v => v == null)) continue
        a += a1 - a0
        b += b1 - b0
      }
      heatFactorCache[y] = b > 0 ? Math.max(0, Math.min(1, a / b)) : 1
    }
  }
  return heatFactorCache[dec] ?? 1
}

export function heatScore(metroKey: string, year: number, scenario: ResilienceScenario = RESILIENCE_SCENARIO): number | null {
  const dec = snapDecade(year)
  const proj = wetBulb[metroKey]?.projections
  const p = proj?.[String(dec)]
  if (!p || p.peak_wet_bulb_F == null || p.days_over_95F == null) return null
  let wb = p.peak_wet_bulb_F as number
  let days = p.days_over_95F as number
  const k = scenarioHeatFactor(scenario, dec)
  const p0 = proj?.[String(RESILIENCE_DECADES[0])]
  if (k !== 1 && p0?.peak_wet_bulb_F != null && p0?.days_over_95F != null) {
    // scale the change since 2025, keep the 2025 starting point
    wb = p0.peak_wet_bulb_F + k * (wb - p0.peak_wet_bulb_F)
    days = p0.days_over_95F + k * (days - p0.days_over_95F)
  }
  // Fixed SSP5-8.5 range, so scores stay comparable across scenarios.
  const { pmin, pmax, dmin, dmax } = heatRange()
  const hazard = 0.5 * norm(wb, pmin, pmax) + 0.5 * norm(days, dmin, dmax)
  return round1(100 - hazard)
}

// ---- water: build metro -> supplying-river map once ----
function flowKey(riverName: string): string | null {
  const canal: Record<string, string> = {
    'CAP Canal (Central Arizona Project)': 'Colorado',
    'California Aqueduct': 'Sacramento',
    'Colorado River Aqueduct': 'Colorado',
  }
  if (canal[riverName]) return canal[riverName]
  let n = (riverName || '').replace(' River', '').trim()
  if (n === 'South Platte') n = 'Platte'
  return riverFlow[n] ? n : null
}

interface SupplyLink { fk: string | null; dep: number; river: string }
const supply: Record<string, SupplyLink[]> = {}
for (const f of rivers) {
  const p = f.properties || {}
  const fk = flowKey(p.name)
  for (const cs of (p.cities_supplied || [])) {
    const ck = cityKey(cs.name)
    const dep = parseFloat(String(cs.dependency ?? '0').replace('%', '')) || 0
    if (!supply[ck]) supply[ck] = []
    supply[ck].push({ fk, dep, river: p.name })
  }
}

// metro-connecting-rivers carries its own raw flow_projections (adds a few metros)
interface ConnectingLink { base: number; flow: Record<string, number>; river: string }
const connectingLink: Record<string, ConnectingLink> = {}
for (const f of connecting) {
  const p = f.properties || {}
  const fp = p.flow_projections || {}
  const base = fp['2025']
  if (!base) continue
  for (const mc of (p.metro_cities || [])) {
    connectingLink[cityKey(mc.name)] = { base, flow: fp, river: p.name }
  }
}

const GREAT_LAKES = new Set(['chicago', 'detroit', 'cleveland', 'milwaukee'])
const CANAL_PENALTY: Record<string, number> = { phoenix: 6, tucson: 6, 'las vegas': 6, 'los angeles': 4, 'san diego': 4 }

/**
 * Groundwater adjustment from metro-aquifers.json: a spatial join of each
 * metro against the app's USGS principal-aquifer polygons, classified by
 * stress and scaled by documented municipal dependence. Signed: a healthy
 * aquifer is a small buffer (+), a stressed one a penalty (−), and metros
 * over no productive aquifer (e.g. Raleigh) get 0. Replaces the old flat
 * −10 stub on OKC/Memphis. Regenerate: scripts/build-metro-aquifers.py.
 */
function aquiferAdjust(metroKey?: string): number {
  if (!metroKey) return 0
  return metroAquifers[metroKey]?.adjust ?? 0
}

// ---- water access portfolio (metro-water-access.json) ----
// Utility-documented supply mix per metro: score = Σ share × source-health.
// Rivers/reservoirs inherit the matched river's projected flow retention;
// Great Lakes are treated as deep buffered storage; groundwater inherits the
// aquifer join's stress; desal/recycled are near climate-independent.

const GREAT_LAKES_RE = /lake (michigan|superior|erie|huron|ontario)/
const AQUIFER_HEALTH: Record<string, number> = { severe: 30, high: 45, moderate: 65, low: 85 }
const SOURCE_DEFAULT: Record<string, number> = { river: 65, reservoir: 75, imported: 55 }

function riverKeyFromName(name: string): string | null {
  const n = name.toLowerCase()
  for (const k of Object.keys(riverFlow)) {
    if (n.includes(k.toLowerCase())) return k
  }
  // imported systems that carry Colorado-basin water under project names
  if (n.includes('lake mead') || n.includes('central arizona') || /\bcap\b/.test(n) || n.includes('san juan-chama') || n.includes('all-american')) return 'Colorado'
  if (n.includes('state water project') || /\bswp\b/.test(n)) return 'Sacramento'
  return null
}

function flowPct(key: string, dec: number, scenario: ResilienceScenario): number | null {
  return riverFlow[key]?.scenarios?.[scenario]?.flow_percentage?.[String(dec)] ?? null
}

function portfolioWaterScore(metroKey: string, dec: number, scenario: ResilienceScenario): WaterResult | null {
  const acc = waterAccess[metroKey]
  if (!acc?.portfolio?.length) return null
  let score = 0
  let projectedShare = 0
  const split: SupplySplit = { projected: {}, held: {} }
  for (const item of acc.portfolio) {
    const name = String(item.name ?? '')
    let projected = false
    let h: number
    if (item.type === 'desalination') h = 92
    else if (item.type === 'recycled') h = 90
    else if (item.type === 'groundwater') {
      h = AQUIFER_HEALTH[metroAquifers[metroKey]?.stress as string] ?? 60
    } else if (GREAT_LAKES_RE.test(name.toLowerCase())) {
      h = 90
    } else {
      const rk = riverKeyFromName(name)
      const pct = rk ? flowPct(rk, dec, scenario) : null
      if (pct != null) {
        projected = true
        projectedShare += item.share ?? 0
        // reservoirs buffer variability slightly; long conveyance adds risk
        h = pct + (item.type === 'reservoir' ? 4 : item.type === 'imported' ? -5 : 0)
      } else {
        h = SOURCE_DEFAULT[item.type as string] ?? 60
      }
    }
    score += (item.share ?? 0) * h
    const side = projected ? split.projected : split.held
    side[item.type] = (side[item.type] ?? 0) + (item.share ?? 0)
  }
  const total = [...Object.values(split.projected), ...Object.values(split.held)].reduce((a, b) => a + b, 0)
  if (total > 0) {
    for (const side of [split.projected, split.held]) for (const k of Object.keys(side)) side[k] /= total
  }
  const byType: Record<string, number> = {}
  for (const i of acc.portfolio) byType[i.type] = (byType[i.type] ?? 0) + (i.share ?? 0)
  const top = Object.entries(byType)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t, s]) => `${Math.round(s * 100)}% ${t}`)
    .join(' + ')
  return {
    score: round1(Math.max(0, Math.min(100, score))),
    source: `Supply: ${top}`,
    coverage: 'portfolio',
    projectedShare: Math.min(1, projectedShare),
    supplySplit: split,
  }
}

export function waterScore(
  metroName: string,
  year: number,
  metroKey?: string,
  scenario: ResilienceScenario = RESILIENCE_SCENARIO,
): WaterResult {
  const dec = snapDecade(year)

  // Preferred path: utility-documented access portfolio (all 52 metros).
  // Groundwater stress and conveyance risk are embedded per-source here, so
  // the legacy aquifer/canal adjustments below only apply to the fallback.
  if (metroKey) {
    const p = portfolioWaterScore(metroKey, dec, scenario)
    if (p) return p
  }

  const ck = cityKey(metroName)
  const links = supply[ck] || []
  const matched = links.filter(l => l.fk)

  let health: number
  let source: string
  let coverage: 'river' | 'fallback'
  let projectedShare = 0

  if (matched.length) {
    const totalDep = matched.reduce((s, l) => s + l.dep, 0) || 1
    health = matched.reduce((s, l) => {
      const pct = riverFlow[l.fk as string]?.scenarios?.[scenario]?.flow_percentage?.[String(dec)]
      return s + (pct ?? 60) * l.dep
    }, 0) / totalDep
    source = 'River: ' + Array.from(new Set(matched.map(l => l.fk))).join(', ')
    coverage = 'river'
    projectedShare = 1
  } else if (connectingLink[ck]) {
    const c = connectingLink[ck]
    const years = Object.keys(c.flow).map(Number)
    const ny = years.reduce((a, b) => (Math.abs(b - dec) < Math.abs(a - dec) ? b : a))
    health = (c.flow[String(ny)] / c.base) * 100
    source = 'River: ' + c.river
    coverage = 'river'
    projectedShare = 1
  } else if (GREAT_LAKES.has(ck)) {
    health = 90; source = 'Great Lakes supply'; coverage = 'fallback'
  } else if (links.length) {
    health = 62; source = 'Unmapped river source'; coverage = 'fallback'
  } else {
    health = 60; source = 'No mapped source'; coverage = 'fallback'
  }

  const adjusted = health + aquiferAdjust(metroKey) - (CANAL_PENALTY[ck] || 0)
  return { score: round1(Math.max(0, Math.min(100, adjusted))), source, coverage, projectedShare }
}

// ---- fire / flood / capacity: FEMA NRI (present-day, held flat by decade) ----

/** 100 − NRI wildfire percentile. Prefers the annualized-loss-RATE percentile
 * (wildfire_alr_pctl = WFIR_ALR_NPCTL), which normalizes out exposed
 * population/property the same way the flood dimension does; falls back to the
 * magnitude percentile (wildfire_risk = WFIR_RISKS) until the ALR field is
 * populated. Null when the metro has no NRI record. */
export function fireScore(metroKey: string): number | null {
  const rec = nri[metroKey]
  if (!rec) return null
  const pctl = rec.wildfire_alr_pctl ?? rec.wildfire_risk
  if (pctl == null) return null
  return round1(100 - pctl)
}

/** 100 − max(inland, coastal) NRI expected-annual-loss RATE percentile
 * (IFLD_ALR_NPCTL / CFLD_ALR_NPCTL). Rate percentiles normalize out exposed
 * population/property — the *_RISKS magnitude percentiles pin every big-metro
 * county near 100 and carry no signal. A null coastal value in the NRI means
 * "no coastal exposure", so nulls count as zero risk. */
export function floodScore(metroKey: string): number | null {
  const rec = nri[metroKey]
  if (!rec) return null
  const risk = Math.max(rec.inland_flood_alr_pctl ?? 0, rec.coastal_flood_alr_pctl ?? 0)
  return round1(100 - risk)
}

/** Adaptive capacity: mean of Community Resilience (RESL_SCORE, higher =
 * better) and inverted Social Vulnerability (100 − SOVI_SCORE). */
export function capacityScore(metroKey: string): number | null {
  const rec = nri[metroKey]
  if (!rec || rec.community_resilience == null || rec.social_vulnerability == null) return null
  return round1(0.5 * rec.community_resilience + 0.5 * (100 - rec.social_vulnerability))
}

// ---- composite + ranking + trajectory ----

/** Weight-normalized mean of the hazard dimensions that exist for the metro,
 * blended with adaptive capacity by capacityShare. */
function compose(
  heat: number,
  water: number,
  fire: number | null,
  flood: number | null,
  capacity: number | null,
  w: ResilienceWeights,
): number {
  const dims: Array<[number | null, number]> = [
    [heat, w.heat],
    [water, w.water],
    [fire, w.fire],
    [flood, w.flood],
  ]
  const avail = dims.filter(([v]) => v != null) as Array<[number, number]>
  let totalW = avail.reduce((s, [, wt]) => s + wt, 0)
  const exposure = totalW > 0
    ? avail.reduce((s, [v, wt]) => s + v * wt, 0) / totalW
    : avail.reduce((s, [v]) => s + v, 0) / Math.max(1, avail.length) // all-zero weights: fall back to equal
  if (capacity == null) return round1(exposure)
  const cs = Math.max(0, Math.min(1, w.capacityShare))
  return round1((1 - cs) * exposure + cs * capacity)
}

export function metroResilience(
  metroKey: string,
  year: number,
  weights: ResilienceWeights = DEFAULT_WEIGHTS,
  scenario: ResilienceScenario = RESILIENCE_SCENARIO,
): MetroResilience | null {
  const c = wetBulb[metroKey]
  if (!c) return null
  const heat = heatScore(metroKey, year, scenario)
  if (heat == null) return null
  const water = waterScore(c.name || metroKey, year, metroKey, scenario)
  const fire = fireScore(metroKey)
  const flood = floodScore(metroKey)
  const capacity = capacityScore(metroKey)
  return {
    metroKey,
    name: c.name || metroKey,
    lat: c.lat,
    lon: c.lon,
    year: snapDecade(year),
    heat,
    water: water.score,
    fire,
    flood,
    capacity,
    composite: compose(heat, water.score, fire, flood, capacity, weights),
    waterSource: water.source,
    waterCoverage: water.coverage,
    waterProjectedShare: water.projectedShare,
    waterSupplySplit: water.supplySplit,
    scenario,
    nriCoverage: nri[metroKey] ? 'nri' : 'none',
    county: nri[metroKey]?.county,
  }
}

export function rankMetros(
  year: number,
  weights: ResilienceWeights = DEFAULT_WEIGHTS,
  scenario: ResilienceScenario = RESILIENCE_SCENARIO,
): MetroResilience[] {
  const rows: MetroResilience[] = []
  for (const key of Object.keys(wetBulb)) {
    const r = metroResilience(key, year, weights, scenario)
    if (r) rows.push(r)
  }
  return rows.sort((a, b) => b.composite - a.composite)
}

export interface TrajectoryPoint {
  year: number
  heat: number
  water: number
  fire: number | null
  flood: number | null
  capacity: number | null
  composite: number
}

export function metroTrajectory(
  metroKey: string,
  weights: ResilienceWeights = DEFAULT_WEIGHTS,
  scenario: ResilienceScenario = RESILIENCE_SCENARIO,
): TrajectoryPoint[] {
  const out: TrajectoryPoint[] = []
  for (const y of RESILIENCE_DECADES) {
    const r = metroResilience(metroKey, y, weights, scenario)
    if (r) out.push({ year: y, heat: r.heat, water: r.water, fire: r.fire, flood: r.flood, capacity: r.capacity, composite: r.composite })
  }
  return out
}

/** Colour ramp for the map / bars: red (low) → amber → green (high). Returns [r,g,b,a]. */
export function resilienceColorRGBA(score: number, alpha = 200): [number, number, number, number] {
  if (score >= 66) return [29, 158, 117, alpha]   // teal-green, resilient
  if (score >= 40) return [239, 159, 39, alpha]    // amber, moderate
  return [226, 75, 74, alpha]                      // red, exposed
}

// ---- shared chart scale + peer envelope ----

const weightKey = (w: ResilienceWeights) => `${w.heat}|${w.water}|${w.fire}|${w.flood}|${w.capacityShare}`
const domainCache = new Map<string, [number, number]>()

/**
 * One y-axis range for every metro's trajectory chart, so a city's line can be
 * read against other cities instead of being auto-fit to its own values.
 * Covers the composite and the heat + water average for every metro, decade
 * and offered scenario, rounded out to the nearest 10.
 */
export function trajectoryDomain(weights: ResilienceWeights = DEFAULT_WEIGHTS): [number, number] {
  const key = weightKey(weights)
  const hit = domainCache.get(key)
  if (hit) return hit
  let lo = Infinity, hi = -Infinity
  for (const s of RESILIENCE_SCENARIOS) {
    for (const k of Object.keys(wetBulb)) {
      for (const t of metroTrajectory(k, weights, s.id)) {
        const exp = (t.heat + t.water) / 2
        lo = Math.min(lo, t.composite, exp)
        hi = Math.max(hi, t.composite, exp)
      }
    }
  }
  const out: [number, number] = Number.isFinite(lo)
    ? [Math.max(0, Math.floor(lo / 10) * 10), Math.min(100, Math.ceil(hi / 10) * 10)]
    : [0, 100]
  domainCache.set(key, out)
  return out
}

export interface EnvelopePoint { year: number; min: number; median: number; max: number; count: number }
const envelopeCache = new Map<string, EnvelopePoint[]>()

/** Composite spread across all metros per decade (min, median, max). */
export function compositeEnvelope(
  weights: ResilienceWeights = DEFAULT_WEIGHTS,
  scenario: ResilienceScenario = RESILIENCE_SCENARIO,
): EnvelopePoint[] {
  const key = `${weightKey(weights)}|${scenario}`
  const hit = envelopeCache.get(key)
  if (hit) return hit
  const out = RESILIENCE_DECADES.map(y => {
    const vals = rankMetros(y, weights, scenario).map(r => r.composite).sort((a, b) => a - b)
    const n = vals.length
    const median = n === 0 ? 0 : n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2
    return { year: y, min: vals[0] ?? 0, median: round1(median), max: vals[n - 1] ?? 0, count: n }
  })
  envelopeCache.set(key, out)
  return out
}
