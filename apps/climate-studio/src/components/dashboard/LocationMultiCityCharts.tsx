import React, { useMemo, useEffect } from 'react'
import { DashboardChart } from './DashboardChart'
import { DashboardScatterChart } from './DashboardScatterChart'
import { loadMetroBundle } from '../../utils/metroResolver'
import {
  metrosToChartInputs,
  buildMultiCityTemperatureTrajectory,
  buildMultiCityTemperatureAnomaly,
  buildMultiCitySummerSeries,
  buildMultiCityWinterSeries,
  buildMultiCityDaysOver100Series,
  buildMultiCityWetBulbSeries,
  buildTemperatureTrajectory,
  buildTemperatureAnomalySeries,
  buildSummerTemperatureSeries,
  buildWinterTemperatureSeries,
  buildDaysOver100Series,
  buildWetBulbSeries,
  PROJECTION_YEARS,
} from '../../utils/metroChartData'
import {
  buildWetBulbBubbleChart,
  buildAquiferDepletionBubbleChart,
} from '../../utils/scatterChartData'
import {
  PRECIP_DROUGHT_SOURCE,
  useDashboardPrecipitationCharts,
} from '../../hooks/useDashboardPrecipitationCharts'
import {
  AQUIFER_SOURCE,
  buildAquiferStorageSeries,
  buildMultiCityAquiferStorageSeries,
  findAquiferAt,
} from '../../utils/metroAquiferData'
import type { SspScenario } from '../../utils/scenarioMapping'
import type { LocationSelection } from './LocationSearchBar'
import { cn } from '../../lib/utils'

const BASELINE_COLOR = '#737373'
const TEMP_COLOR = '#ef4444'
const SUMMER_COLOR = '#f97316'
const WINTER_COLOR = '#3b82f6'
const HEAT_COLOR = '#eab308'
const WET_BULB_COLOR = '#8b5cf6'
const PRECIP_COLOR = '#8b5cf6'
const DROUGHT_COLOR = '#f59e0b'
const AQUIFER_COLOR = '#0891b2'

interface LocationMultiCityChartsProps {
  locations: LocationSelection[]
  scenario: SspScenario
  className?: string
  /** When true, skip outer bleed wrapper (nested inside compare panel). */
  embedded?: boolean
  /** Single-city mode: dashed baseline lines on projection charts. Defaults to true when one location. */
  showBaselines?: boolean
}

/** Climate charts grid — temperature, wet bulb, precipitation & drought. */
export function LocationMultiCityCharts({
  locations,
  scenario,
  className,
  embedded = false,
  showBaselines,
}: LocationMultiCityChartsProps) {
  console.log('[LocationMultiCityCharts] ===================')
  console.log('[LocationMultiCityCharts] Rendering with', locations.length, 'locations:', locations.map(l => l.metroKey))
  console.log('[LocationMultiCityCharts] Scenario:', scenario)
  const compareMode = locations.length > 1
  const withBaselines = showBaselines ?? !compareMode
  const { charts: eeCharts, trajectories, singleCityBaselines } = useDashboardPrecipitationCharts(
    locations,
    scenario
  )

  const locationsKey = locations.map(l => l.metroKey).join('|')
  console.log('[LocationMultiCityCharts] locationsKey:', locationsKey)

  // Remove chart key from individual charts to prevent remounting when cities change
  // The key prop on charts was causing React to unmount/remount when cities were added/removed

  // Build chart metros with proper memoization
  // IMPORTANT: We must use locations in the dependency array since we access it in the callback
  // The locationsKey helps us debug when it actually changes
  const chartMetros = useMemo(
    () => {
      console.log('[LocationMultiCityCharts] Building chartMetros for:', locationsKey)
      const result = metrosToChartInputs(locations, loadMetroBundle)
      console.log('[LocationMultiCityCharts] chartMetros result:', result.map(m => ({
        key: m.metroKey,
        hasTemp: !!m.temperature,
        hasWetBulb: !!m.wetBulb
      })))
      return result
    },
    [locations, locationsKey] // Both needed: locations for correctness, locationsKey for debugging
  )

  const cityLabels = locations.map(l => l.metroName).join(' · ')

  const annualChart = useMemo(
    () => {
      console.log('[LocationMultiCityCharts] Building annual chart with', chartMetros.length, 'metros')
      const result = buildMultiCityTemperatureTrajectory(chartMetros, scenario)
      console.log('[LocationMultiCityCharts] Annual chart result:', {
        seriesCount: result.series.length,
        dataRows: result.data.length,
        seriesKeys: result.series.map(s => s.key)
      })
      return result
    },
    [chartMetros, scenario]
  )

  const anomalyChart = useMemo(
    () => buildMultiCityTemperatureAnomaly(chartMetros, scenario),
    [chartMetros, scenario]
  )

  const summerChart = useMemo(
    () => buildMultiCitySummerSeries(chartMetros, scenario),
    [chartMetros, scenario]
  )

  const winterChart = useMemo(
    () => buildMultiCityWinterSeries(chartMetros, scenario),
    [chartMetros, scenario]
  )

  const daysOver100Chart = useMemo(
    () => buildMultiCityDaysOver100Series(chartMetros, scenario),
    [chartMetros, scenario]
  )

  const wetBulbChart = useMemo(
    () => buildMultiCityWetBulbSeries(chartMetros),
    [chartMetros]
  )

  const precipChart = eeCharts.precipitation
  const droughtChart = eeCharts.drought

  const aquiferCompare = useMemo(
    () => buildMultiCityAquiferStorageSeries(locations),
    [locations]
  )

  const wetBulbBubbles = useMemo(
    () => buildWetBulbBubbleChart(locations, WET_BULB_COLOR),
    [locations]
  )

  const aquiferBubbles = useMemo(
    () => buildAquiferDepletionBubbleChart(locations, AQUIFER_COLOR),
    [locations]
  )

  const wetBulbTicks = useMemo(() => {
    const years = [...new Set(wetBulbBubbles.points.map(p => p.x))].sort((a, b) => a - b)
    if (!years.length) return undefined
    const ticks: number[] = []
    for (let y = years[0]; y <= years[years.length - 1]; y += 20) ticks.push(y)
    return ticks
  }, [wetBulbBubbles])

  const singleAquifer = useMemo(() => {
    if (compareMode || locations.length !== 1) return null
    const loc = locations[0]
    const match = findAquiferAt(loc.lat, loc.lon)
    const data = buildAquiferStorageSeries(loc.lat, loc.lon)
    if (!match || !data.length) return null
    return { loc, match, data }
  }, [compareMode, locations])

  const singleCityEeCharts = useMemo(() => {
    if (compareMode || !withBaselines || trajectories.length !== 1) return null
    const { points } = trajectories[0]
    const baselinePrecip = singleCityBaselines?.baselinePrecip
    const baselineDrought = singleCityBaselines?.baselineDrought

    const precip = PROJECTION_YEARS.flatMap(year => {
      const point = points.find(p => p.year === year)
      if (point?.precipitationMm == null || baselinePrecip == null) return []
      return [{ year, precip: point.precipitationMm, baseline: baselinePrecip }]
    })

    const drought = PROJECTION_YEARS.flatMap(year => {
      const point = points.find(p => p.year === year)
      if (point?.droughtIndex == null) return []
      return [
        {
          year,
          droughtIndex: point.droughtIndex,
          ...(baselineDrought != null ? { baseline: baselineDrought } : {}),
        },
      ]
    })

    return { precip, drought }
  }, [compareMode, withBaselines, trajectories, singleCityBaselines])

  const singleCityCharts = useMemo(() => {
    if (compareMode || !withBaselines || chartMetros.length !== 1) return null
    const metro = chartMetros[0]
    const temperature = metro.temperature
    if (!temperature) return null

    return {
      loc: locations[0],
      annual: buildTemperatureTrajectory(temperature, scenario),
      anomaly: buildTemperatureAnomalySeries(temperature, scenario),
      summer: buildSummerTemperatureSeries(temperature, scenario),
      winter: buildWinterTemperatureSeries(temperature, scenario),
      days100: buildDaysOver100Series(temperature, scenario, metro.wetBulb ?? null),
      wetBulb: metro.wetBulb ? buildWetBulbSeries(metro.wetBulb) : [],
      precip: singleCityEeCharts?.precip ?? [],
      drought: singleCityEeCharts?.drought ?? [],
    }
  }, [compareMode, withBaselines, chartMetros, scenario, locations, singleCityEeCharts])

  const hasWetBulbChart = wetBulbChart.series.some(s =>
    wetBulbChart.data.some(row => typeof row[s.key] === 'number')
  )
  const hasPrecipCompare = precipChart.data.length > 0 && precipChart.series.length > 0
  const hasDroughtCompare = droughtChart.data.length > 0 && droughtChart.series.length > 0
  const hasAquiferCompare = aquiferCompare.data.length > 0 && aquiferCompare.series.length > 0

  const compareSubtitle = compareMode
    ? `${locations.length} ${locations.length === 1 ? 'city' : 'cities'}`
    : undefined

  if (
    compareMode &&
    annualChart.data.length === 0 &&
    !hasPrecipCompare &&
    !hasDroughtCompare
  ) {
    return null
  }

  if (!compareMode && withBaselines && singleCityCharts && singleCityCharts.annual.length === 0) {
    return null
  }

  const scatterCharts = (
    <>
      {wetBulbBubbles.points.length > 0 && (
        <DashboardScatterChart
          title="Wet-Bulb Risk Over Time (SSP5-8.5)"
          subtitle={
            wetBulbBubbles.metric === 'wetbulb'
              ? 'Wet-bulb temp on the hottest summer days — how close each decade gets to the 88°F danger line'
              : 'Avg summer relative humidity by decade · bubble size = dangerous wet-bulb events/yr'
          }
          source="NASA NEX-GDDP-CMIP6 SSP5-8.5 · Stull wet-bulb"
          points={wetBulbBubbles.points}
          series={wetBulbBubbles.series}
          xLabel="year"
          yLabel={wetBulbBubbles.metric === 'wetbulb' ? '°F' : 'humidity'}
          xTicks={wetBulbTicks}
          yReference={
            wetBulbBubbles.metric === 'wetbulb'
              ? { value: 88, label: '88°F danger line' }
              : undefined
          }
          formatX={v => String(Math.round(v))}
          formatY={
            wetBulbBubbles.metric === 'wetbulb'
              ? v => `${Math.round(v)}°`
              : v => `${Math.round(v)}%`
          }
        />
      )}
      {aquiferBubbles.points.length > 0 && (
        <DashboardScatterChart
          title="Aquifer Depletion Over Time"
          subtitle="Share of 2025 storage lost · bubble size = remaining storage volume"
          source={AQUIFER_SOURCE}
          points={aquiferBubbles.points}
          series={aquiferBubbles.series}
          xLabel="year"
          yLabel="% lost"
          xTicks={[2025, 2045, 2065, 2085]}
          formatX={v => String(Math.round(v))}
          formatY={v => `${Math.round(v)}%`}
        />
      )}
    </>
  )

  if (singleCityCharts && withBaselines) {
    const { loc, annual, anomaly, summer, winter, days100, wetBulb, precip, drought } = singleCityCharts

    return (
      <div
        className={cn(
          'grid grid-cols-1 gap-4 lg:grid-cols-2 dashboard-shadow-bleed',
          className
        )}
      >
        {annual.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-annual`}
            title="Annual Temperature"
            subtitle="Projected annual average vs 1995–2014 baseline"
            yAxisLabel="°F"
            data={annual}
            series={[
              { key: 'temp', label: 'Projected', color: TEMP_COLOR },
              { key: 'baseline', label: 'Baseline', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {anomaly.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-anomaly`}
            title="Temperature Anomaly"
            zeroBased
            subtitle="Warming vs the metro's own 1995–2014 average"
            yAxisLabel="Δ°F"
            data={anomaly}
            series={[
              { key: 'anomaly', label: 'Anomaly', color: TEMP_COLOR },
              { key: 'baseline', label: 'Baseline (0)', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {summer.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-summer`}
            title="Summer Average"
            subtitle="Seasonal average vs 1995–2014 baseline"
            yAxisLabel="°F"
            data={summer}
            series={[
              { key: 'summer', label: 'Summer', color: SUMMER_COLOR },
              { key: 'baseline', label: 'Baseline', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {winter.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-winter`}
            title="Winter Average"
            subtitle="Seasonal average vs 1995–2014 baseline"
            yAxisLabel="°F"
            data={winter}
            series={[
              { key: 'winter', label: 'Winter', color: WINTER_COLOR },
              { key: 'baseline', label: 'Baseline', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {days100.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-days100`}
            title="Days Over 100°F"
            zeroBased
            subtitle="Extreme heat days vs baseline"
            yAxisLabel="days"
            data={days100}
            series={[
              { key: 'daysOver100', label: 'Days >100°F', color: HEAT_COLOR },
              { key: 'baseline', label: 'Baseline', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {wetBulb.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-wetbulb`}
            title="Wet Bulb Events (SSP5-8.5)"
            zeroBased
            subtitle={
              wetBulb.some(row => (row.events as number) > 0)
                ? 'Days/yr over 31°C wet-bulb vs baseline'
                : 'No dangerous wet-bulb days (>31°C) projected for this metro'
            }
            yAxisLabel="events"
            data={wetBulb}
            yClamp={[0, 365]}
            series={[
              { key: 'events', label: 'Events', color: WET_BULB_COLOR },
              { key: 'baseline', label: 'Baseline', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {precip.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-precip`}
            title="Precipitation"
            zeroBased
            subtitle="Mean daily precipitation (mm/day)"
            yAxisLabel="mm/day"
            source={PRECIP_DROUGHT_SOURCE}
            data={precip}
            series={[
              { key: 'precip', label: 'Projected', color: PRECIP_COLOR },
              { key: 'baseline', label: '2025 baseline', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {drought.length > 0 && (
          <DashboardChart
            chartId={`${loc.metroKey}-drought`}
            title="Drought Index"
            zeroBased
            subtitle="Higher = drier · derived from precipitation"
            yAxisLabel="index (0–10)"
            source={PRECIP_DROUGHT_SOURCE}
            data={drought}
            fitYDomain
            yClamp={[0, 10]}
            series={[
              { key: 'droughtIndex', label: 'Drought index', color: DROUGHT_COLOR },
              ...(drought[0]?.baseline != null
                ? [
                    {
                      key: 'baseline',
                      label: 'Baseline',
                      color: BASELINE_COLOR,
                      dashed: true,
                    },
                  ]
                : []),
            ]}
          />
        )}
        {singleAquifer && (
          <DashboardChart
            chartId={`${loc.metroKey}-aquifer`}
            title="Aquifer Storage"
            zeroBased
            subtitle={singleAquifer.match.name}
            yAxisLabel="% of 2025 storage"
            source={AQUIFER_SOURCE}
            data={singleAquifer.data}
            series={[
              { key: 'remainingPct', label: 'Storage remaining', color: AQUIFER_COLOR },
              { key: 'baseline', label: '2025 baseline', color: BASELINE_COLOR, dashed: true },
            ]}
          />
        )}
        {scatterCharts}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-4 lg:grid-cols-2 dashboard-shadow-bleed',
        className
      )}
    >
      {annualChart.series.length > 0 && (
        <DashboardChart
          chartId={`compare-annual`}
          title="Annual Temperature"
          subtitle={compareSubtitle ?? 'Projected annual average vs 1995–2014 baseline'}
          yAxisLabel="°F"
          data={annualChart.data}
          series={annualChart.series}
        />
      )}
      {anomalyChart.series.length > 0 && (
        <DashboardChart
          chartId={`compare-anomaly`}
          title="Temperature Anomaly"
          zeroBased
          subtitle={compareSubtitle ?? "Warming vs each metro's own 1995–2014 average"}
          yAxisLabel="Δ°F"
          data={anomalyChart.data}
          series={anomalyChart.series}
        />
      )}
      {summerChart.series.length > 0 && (
        <DashboardChart
          chartId={`compare-summer`}
          title="Summer Average"
          subtitle={compareSubtitle ?? 'Seasonal averages by decade'}
          yAxisLabel="°F"
          data={summerChart.data}
          series={summerChart.series}
        />
      )}
      {winterChart.series.length > 0 && (
        <DashboardChart
          chartId={`compare-winter`}
          title="Winter Average"
          subtitle={compareSubtitle ?? 'Seasonal averages by decade'}
          yAxisLabel="°F"
          data={winterChart.data}
          series={winterChart.series}
        />
      )}
      {daysOver100Chart.series.length > 0 && (
        <DashboardChart
          chartId={`compare-days100`}
          title="Days Over 100°F"
          zeroBased
          subtitle={compareSubtitle ?? 'Extreme heat days per metro'}
          yAxisLabel="days"
          data={daysOver100Chart.data}
          series={daysOver100Chart.series}
        />
      )}
      {hasWetBulbChart && (
        <DashboardChart
          chartId={`compare-wetbulb`}
          title="Wet Bulb Events (SSP5-8.5)"
          zeroBased
          subtitle={compareSubtitle ?? 'Days/yr over 31°C wet-bulb'}
          yAxisLabel="events"
          data={wetBulbChart.data}
          series={wetBulbChart.series}
          yClamp={[0, 365]}
        />
      )}
      {compareMode && hasPrecipCompare && (
        <DashboardChart
          chartId={`compare-precip`}
          title="Precipitation"
          zeroBased
          subtitle={compareMode ? 'mm/day' : `${cityLabels} · mm/day`}
          yAxisLabel="mm/day"
          source={PRECIP_DROUGHT_SOURCE}
          data={precipChart.data}
          series={precipChart.series}
        />
      )}
      {compareMode && hasDroughtCompare && (
        <DashboardChart
          chartId={`compare-drought`}
          title="Drought Index"
          zeroBased
          subtitle={compareMode ? 'Higher = drier' : `${cityLabels} · higher = drier`}
          yAxisLabel="index (0–10)"
          source={PRECIP_DROUGHT_SOURCE}
          data={droughtChart.data}
          series={droughtChart.series}
          fitYDomain
          yClamp={[0, 10]}
        />
      )}
      {compareMode && hasAquiferCompare && (
        <DashboardChart
          chartId={`compare-aquifer`}
          title="Aquifer Storage"
          zeroBased
          subtitle={compareMode ? '% of 2025 volume' : `${cityLabels} · % of 2025 volume at city coordinates`}
          yAxisLabel="% of 2025 storage"
          source={AQUIFER_SOURCE}
          data={aquiferCompare.data}
          series={aquiferCompare.series}
        />
      )}
      {scatterCharts}
    </div>
  )
}
