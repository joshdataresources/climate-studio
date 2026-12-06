export type SspScenario = 'ssp126' | 'ssp245' | 'ssp585'

const RCP_TO_SSP: Record<string, SspScenario> = {
  rcp26: 'ssp126',
  rcp45: 'ssp245',
  rcp60: 'ssp585',
  rcp85: 'ssp585',
  ssp126: 'ssp126',
  ssp245: 'ssp245',
  ssp370: 'ssp585',
  ssp585: 'ssp585',
}

const SSP_TO_RCP: Record<SspScenario, string> = {
  ssp126: 'rcp26',
  ssp245: 'rcp45',
  ssp585: 'rcp85',
}

/** Scenarios shown on the location dashboard (matches map climate widget). */
export const DASHBOARD_SCENARIOS: SspScenario[] = ['ssp126', 'ssp245', 'ssp585']

/** Map ClimateContext scenario (RCP-style) to JSON projection keys (SSP). */
export function scenarioToSsp(scenario: string): SspScenario {
  return RCP_TO_SSP[scenario] ?? 'ssp245'
}

/** Map SSP dashboard selection back to ClimateContext scenario. */
export function sspToRcp(ssp: SspScenario): string {
  return SSP_TO_RCP[ssp]
}

/** The metro data has no SSP1-2.6 runs: the low scenario is SSP2-4.5 scaled by the
 *  IPCC AR6 warming ratio (see LOW_SCENARIO_WARMING_RATIO in metroChartData.ts), and
 *  the label says so. */
export const LOW_SCENARIO_NOTE =
  'Scaled from SSP2-4.5 by the IPCC AR6 long-term warming ratio (1.8 °C / 2.7 °C); no SSP1-2.6 model runs for metros'

export const SSP_LABELS: Record<SspScenario, string> = {
  ssp126: 'SSP1-2.6 (Low, scaled estimate)',
  ssp245: 'SSP2-4.5 (Moderate)',
  ssp585: 'SSP5-8.5 (High)',
}
