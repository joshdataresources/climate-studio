import React, { useState, useMemo } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import { SvgLinePlotFixed as SvgLinePlot } from './SvgLinePlotFixed'
import { ChartLegend } from './ChartLegend'
export type { ChartDataPoint, ChartSeries } from './chartTypes'
import type { ChartDataPoint, ChartSeries } from './chartTypes'

/** What to tell the reader when live data is still loading, failed, or came back empty. */
export interface ChartStatus {
  kind: 'loading' | 'error' | 'empty'
  message: string
  onRetry?: () => void
}

interface DashboardChartProps {
  title: string
  subtitle?: string
  yAxisLabel?: string
  source?: string
  data: ChartDataPoint[]
  series: ChartSeries[]
  height?: number
  yDomain?: [number | string, number | string]
  fitYDomain?: boolean
  yClamp?: [number, number]
  /** Start the y axis at 0: use for counts, shares and amounts. */
  zeroBased?: boolean
  className?: string
  chartId?: string
  /** Shown in place of the plot when there is no data, or over it when there is some. */
  status?: ChartStatus
}

const DEFAULT_HEIGHT = 264

export function DashboardChart({
  title,
  subtitle,
  yAxisLabel,
  source,
  data,
  series,
  height = DEFAULT_HEIGHT,
  yDomain,
  fitYDomain = false,
  yClamp,
  zeroBased = false,
  className,
  chartId,
  status,
}: DashboardChartProps) {
  console.log(`[DashboardChart ${chartId || title}] Input:`, {
    seriesCount: series.length,
    dataRows: data.length,
    seriesKeys: series.map(s => s.key)
  })
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set())

  const handleSeriesToggle = (seriesKey: string) => {
    setHiddenSeries(prev => {
      const next = new Set(prev)
      if (next.has(seriesKey)) {
        next.delete(seriesKey)
      } else {
        next.add(seriesKey)
      }
      return next
    })
  }

  // Filter data to exclude hidden series
  // Changed: Show all series by default, only filter if user explicitly hides them
  const visibleSeries = useMemo(
    () => {
      // Always show all series unless user has explicitly hidden some
      const result = hiddenSeries.size > 0
        ? series.filter(s => !hiddenSeries.has(s.key))
        : series // Show all series by default

      console.log(`[DashboardChart ${chartId || title}] Visible series:`, {
        inputCount: series.length,
        visibleCount: result.length,
        hiddenCount: hiddenSeries.size,
        showingAll: hiddenSeries.size === 0
      })

      return result
    },
    [series, hiddenSeries, chartId, title]
  )

  // Axes without data carry an invented scale, so a status replaces them.
  const hasValues = data.some(row => series.some(s => typeof row[s.key] === 'number'))

  return (
    <div className={cn('widget-container flex flex-col', className)}>
      <h4 className="widget-title shrink-0">{title}</h4>
      {subtitle && (
        <p className="mb-2 shrink-0 text-xs text-[var(--cs-text-tertiary)]">{subtitle}</p>
      )}
      {source && (
        <p className="mb-2 shrink-0 text-[11px] text-[var(--cs-text-tertiary)]">
          Source:{' '}
          <span className="font-medium text-[var(--cs-text-primary)]">{source}</span>
        </p>
      )}
      <div className="relative" style={{ width: '100%', height }}>
        {status && (
          <div
            role={status.kind === 'error' ? 'alert' : 'status'}
            data-testid="chart-status"
            className={cn(
              'absolute z-10 flex items-center justify-center gap-2 text-xs text-[var(--cs-text-secondary)]',
              hasValues ? 'left-12 top-1' : 'inset-0'
            )}
          >
            {status.kind === 'loading' && (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
            )}
            <span>{status.message}</span>
            {status.onRetry && (
              <button
                type="button"
                onClick={status.onRetry}
                className="font-medium text-[var(--cs-brand-primary)] underline underline-offset-2"
              >
                Try again
              </button>
            )}
          </div>
        )}
        {yAxisLabel && (!status || hasValues) && (
          <p className="pointer-events-none absolute right-0 top-0 z-10 m-0 pr-1 text-[10px] font-medium text-[var(--cs-text-tertiary)]">
            {yAxisLabel}
          </p>
        )}
        {(!status || hasValues) && <SvgLinePlot
          height={height}
          data={data}
          series={visibleSeries}
          yDomain={yDomain}
          fitYDomain={fitYDomain}
          yClamp={yClamp}
          zeroBased={zeroBased}
        />}
      </div>
      <ChartLegend
        series={series}
        onSeriesToggle={series.length > 1 ? handleSeriesToggle : undefined} // Allow toggling for 2+ series
        hiddenSeries={hiddenSeries}
      />
    </div>
  )
}
