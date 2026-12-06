import React, { useMemo } from 'react'
import { loadMetroBundle } from '../../utils/metroResolver'
import { getTemperatureStats, getWetBulbStats } from '../../utils/metroChartData'
import { LocationMultiCityCharts } from './LocationMultiCityCharts'
import type { SspScenario } from '../../utils/scenarioMapping'
import type { LocationSelection } from './LocationSearchBar'

interface LocationCompareViewProps {
  locations: LocationSelection[]
  scenario: SspScenario
  projectionYear: number
}

interface CompareRow {
  metroName: string
  tempAnomaly: string
  summerAvg: string
  winterAvg: string
  daysOver100: string
  humidity: string
  wetBulb: string
}

export function LocationCompareView({
  locations,
  scenario,
  projectionYear,
}: LocationCompareViewProps) {
  const rows = useMemo<CompareRow[]>(() => {
    return locations.map(loc => {
      const bundle = loadMetroBundle(loc.metroKey)
      const temp = getTemperatureStats(bundle.temperature, scenario, projectionYear, bundle.wetBulb)
      const wetBulb = getWetBulbStats(bundle.wetBulb, projectionYear)

      return {
        metroName: loc.metroName,
        tempAnomaly: temp ? `${temp.tempIncrease > 0 ? '+' : ''}${temp.tempIncrease.toFixed(1)}°F` : '—',
        summerAvg: temp ? `${temp.current.summer_avg.toFixed(1)}°F` : '—',
        winterAvg: temp ? `${temp.current.winter_avg.toFixed(1)}°F` : '—',
        daysOver100: temp ? String(temp.current.days_over_100) : '—',
        humidity: wetBulb?.current.peak_humidity != null ? `${wetBulb.current.peak_humidity}%` : '—',
        wetBulb: wetBulb?.current.peak_wet_bulb_F != null ? `${Number(wetBulb.current.peak_wet_bulb_F).toFixed(1)}°F` : '—',
      }
    })
  }, [locations, scenario, projectionYear])

  return (
    <div className="flex flex-col gap-4">
      <div className="widget-container">
        <h2 className="cs-h2 mb-4">City Comparison</h2>
        <p className="mb-4 text-xs text-[var(--cs-text-tertiary)]">
          Metrics at projection year {projectionYear}.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-[var(--cs-border-default)] text-left text-xs text-[var(--cs-text-tertiary)]">
                <th className="pb-2 pr-4 font-medium">Metro</th>
                <th className="pb-2 pr-4 font-medium">Temp anomaly</th>
                <th className="pb-2 pr-4 font-medium">Summer avg</th>
                <th className="pb-2 pr-4 font-medium">Winter avg</th>
                <th className="pb-2 pr-4 font-medium">Days &gt;100°F</th>
                <th className="pb-2 pr-4 font-medium">Peak humidity (SSP5-8.5)</th>
                <th className="pb-2 font-medium">Peak wet-bulb (SSP5-8.5)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr
                  key={row.metroName}
                  className="border-b border-[var(--cs-border-muted)] last:border-0"
                >
                  <td className="py-3 pr-4 font-semibold text-[var(--cs-text-primary)]">
                    {row.metroName}
                  </td>
                  <td className="py-3 pr-4 text-[var(--cs-tone-orange-text)]">{row.tempAnomaly}</td>
                  <td className="py-3 pr-4">{row.summerAvg}</td>
                  <td className="py-3 pr-4">{row.winterAvg}</td>
                  <td className="py-3 pr-4 text-[var(--cs-tone-red-text)]">{row.daysOver100}</td>
                  <td className="py-3 pr-4 text-[var(--cs-tone-blue-text)]">{row.humidity}</td>
                  <td className="py-3 text-[var(--cs-tone-violet-text)]">{row.wetBulb}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dashboard-shadow-bleed">
        <LocationMultiCityCharts
          locations={locations}
          scenario={scenario}
          embedded
        />
      </div>
    </div>
  )
}
