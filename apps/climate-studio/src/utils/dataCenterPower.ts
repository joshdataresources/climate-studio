import powerData from '../data/datacenter-power.json'

/** How a data centre is powered. Built by scripts/build-datacenter-power.py. */
export interface SitePowerSource {
  /** gas: generation built for this site. utility: its utility's own published mix. */
  kind: string
  status: string
  text: string
  source: { title: string; url: string }
}

interface Region {
  name: string
  mix_pct: Record<string, number>
  largest_dams: { name: string; river: string }[]
}

const regions = powerData.regions as Record<string, Region>
const sites = powerData.sites as Record<string, { region: string; own: SitePowerSource | null }>

export const GRID_DATA_YEAR = powerData.metadata.data_year

export function dataCenterPower(id: string) {
  const site = sites[id]
  if (!site) return null
  const region = regions[site.region]
  const mix = region.mix_pct
  const fossil = mix.gas + mix.coal + mix.other_fossil

  const shares = [
    { key: 'fossil', label: 'Fossil fuel', pct: fossil, color: '#7c4a2d', detail: `gas ${Math.round(mix.gas)}%, coal ${Math.round(mix.coal)}%` },
    { key: 'hydro', label: 'Hydro', pct: mix.hydro, color: '#2563eb', detail: null },
    { key: 'nuclear', label: 'Nuclear', pct: mix.nuclear, color: '#9333ea', detail: null },
    { key: 'wind_solar', label: 'Wind and solar', pct: mix.wind_solar, color: '#16a34a', detail: null },
    { key: 'other', label: 'Other', pct: mix.other, color: '#9ca3af', detail: null },
  ]
  const largest = shares.reduce((a, b) => (b.pct > a.pct ? b : a))

  // A gas plant built for the site says more than a regional average.
  const headline = site.own?.kind === 'gas'
    ? site.own.status === 'running' ? 'Fossil fuel: gas plant for this site' : 'Fossil fuel: gas plant planned for this site'
    : largest.pct > 50 ? `Regional grid: mostly ${largest.label.toLowerCase()}`
    : `Regional grid: mixed, ${largest.label.toLowerCase()} largest`

  // "Grand Coulee, Chief Joseph and John Day (Columbia River)"
  const byRiver = new Map<string, string[]>()
  for (const d of region.largest_dams) byRiver.set(d.river, [...(byRiver.get(d.river) ?? []), d.name])
  const dams = [...byRiver].map(([river, names]) => `${names.join(', ')} (${river} River)`).join('; ')

  return { region: region.name, shares, headline, dams: dams || null, own: site.own }
}
