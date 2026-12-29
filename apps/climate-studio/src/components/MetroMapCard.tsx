import React, { useMemo, useState } from 'react'
import { scenarioToSsp } from '../utils/scenarioMapping'
import { ChevronDown, ChevronUp, FileText, X } from 'lucide-react'
import { CityReportModal } from './CityReportModal'
import {
  metroResilience,
  rankMetros,
  RESILIENCE_DECADES,
} from '../utils/resilienceScore'
import wetBulbData from '../data/expanded_wet_bulb_projections.json'
import nriData from '../data/fema_nri_metros.json'
import aquiferData from '../data/metro-aquifers.json'
import waterAccessData from '../data/metro-water-access.json'

/**
 * Map-marker card for the Metro Weather layer: collapsed by default (name,
 * county, rank, composite score), expands to the five resilience dimensions,
 * each of which expands to the evidence that produced it (the old Metro
 * Weather metrics live under Heat). Replaces MetroTooltipBubble content.
 *
 * estimated_at_risk_population / casualty_rate_percent are intentionally
 * omitted (unverified provenance).
 */

const wetBulb = wetBulbData as Record<string, any>
const nri = ((nriData as any).metros ?? {}) as Record<string, any>
const metroAquifers = ((aquiferData as any).metros ?? {}) as Record<string, any>
const waterAccess = ((waterAccessData as any).metros ?? {}) as Record<string, any>

const scoreColor = (s: number) =>
  s >= 66 ? 'var(--cs-tone-emerald-text)' : s >= 40 ? 'var(--cs-tone-amber-text)' : 'var(--cs-tone-red-text)'

// Filled badge behind the overall score: same thresholds, colours fixed across themes.
const scoreBadgeColor = (s: number) =>
  s >= 66 ? 'var(--cs-score-badge-good-bg)' : s >= 40 ? 'var(--cs-score-badge-fair-bg)' : 'var(--cs-score-badge-poor-bg)'

// SVG sparkline needs literal colors; mirrors --cs-tone-red-text (dark) is a
// CSS var so we pass the var through style — SVG stroke accepts var().
function Sparkline({ values, color }: { values: number[]; color: string }) {
  const w = 240
  const h = 32
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1
  const x = (i: number) => 4 + (i * (w - 8)) / (values.length - 1)
  const y = (v: number) => h - 5 - ((v - lo) / span) * (h - 10)
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Trend by decade">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Fact({ k, v, note }: { k: string; v: React.ReactNode; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <span className="text-[var(--cs-text-tertiary)]">{k}</span>
      <span className="text-right tabular-nums">
        {v}
        {note && <span className="ml-1 text-[11px] text-[var(--cs-tone-red-text)]">{note}</span>}
      </span>
    </div>
  )
}

interface RowProps {
  label: string
  score: number | null
  expanded: boolean
  onToggle: () => void
  children: React.ReactNode
}

function DimensionRow({ label, score, expanded, onToggle, children }: RowProps) {
  return (
    <div className="py-1.5">
      <button
        type="button"
        onClick={onToggle}
        className="unstyled-btn flex w-full items-center justify-between border-0 bg-transparent p-0 text-left"
      >
        <span className="text-[13px] font-medium">
          {label} · {score == null ? '—' : Math.round(score)}
        </span>
        {expanded ? <ChevronUp className="h-3.5 w-3.5 opacity-50" /> : <ChevronDown className="h-3.5 w-3.5 opacity-50" />}
      </button>
      <div className="mt-1 h-1.5 overflow-hidden rounded" style={{ background: 'rgba(0,0,0,0.10)' }}>
        <div
          className="h-full rounded"
          style={{ width: `${Math.max(2, Math.min(100, score ?? 0))}%`, background: scoreColor(score ?? 0) }}
        />
      </div>
      {expanded && <div className="mt-2 text-xs">{children}</div>}
    </div>
  )
}

/** Resolve a display name ("Houston", "Las Vegas, NV") to the wet-bulb metro key. */
function resolveMetroKey(name: string): string | null {
  if (wetBulb[name]) return name
  const lower = name.trim().toLowerCase()
  const cityOnly = lower.split(',')[0].trim()
  for (const k of Object.keys(wetBulb)) {
    const full = String(wetBulb[k].name ?? '').trim().toLowerCase()
    if (k.toLowerCase() === lower || k.toLowerCase() === cityOnly) return k
    if (full === lower || full.split(',')[0].trim() === cityOnly) return k
  }
  return null
}

export interface MetroMapCardProps {
  metroName: string
  year: number
  /** Only set when this card was opened by clicking its map dot while the full
   *  Metro Weather layer is off — there's no other way to dismiss a lone card in
   *  that case, so it gets a close button next to the score. When the layer is on,
   *  every city's card is already showing and the layer toggle is the dismiss
   *  action, so this stays undefined and no close button renders. */
  onClose?: () => void
  /** The map's selected scenario. The card's figures exist only for SSP5-8.5, so
   *  when another scenario is selected the card says so instead of quietly showing
   *  SSP5-8.5 numbers under it. */
  scenario?: string
}

// Everything on the card (wet-bulb and heat days, resilience composite) is computed
// from SSP5-8.5 data. See RESILIENCE_SCENARIO in utils/resilienceScore.ts.
const CARD_SSP = 'ssp585'
const CARD_SSP_LABEL = 'SSP5-8.5'

export function MetroMapCard({ metroName, year, onClose, scenario }: MetroMapCardProps) {
  const scenarioMismatch = scenario != null && scenarioToSsp(scenario) !== CARD_SSP
  const [open, setOpen] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null) // all dimensions collapsed by default
  const toggle = (k: string) => setExpanded(e => (e === k ? null : k))

  const metroKey = useMemo(() => resolveMetroKey(metroName), [metroName])
  const r = useMemo(() => (metroKey ? metroResilience(metroKey, year) : null), [metroKey, year])
  const rankInfo = useMemo(() => {
    if (!metroKey) return null
    const ranked = rankMetros(year)
    const idx = ranked.findIndex(m => m.metroKey === metroKey)
    return idx >= 0 ? { rank: idx + 1, total: ranked.length } : null
  }, [metroKey, year])

  if (!metroKey || !r) return null
  const wb = wetBulb[metroKey]
  const n = nri[metroKey]
  const p = wb.projections?.[String(r.year)] ?? {}
  const base = wb.baseline_1995_2014 ?? {}
  const heatDaysDelta =
    p.days_over_95F != null && base.days_over_95F != null ? p.days_over_95F - base.days_over_95F : null
  const heatDaysSeries = RESILIENCE_DECADES.map(d => wb.projections?.[String(d)]?.days_over_95F ?? 0)

  // Display the city only — drop the ", NV" state suffix the data carries.
  const cityName = String(r.name ?? '').split(',')[0].trim()

  return (
    <div
      className="pointer-events-auto relative rounded-xl border border-[var(--cs-border-default)] bg-[var(--cs-surface-overlay)] px-3 py-2 shadow-lg backdrop-blur"
      style={{ width: open ? 300 : 180 }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setOpen(o => !o) }}
        className="flex w-full cursor-pointer items-start justify-between gap-2"
      >
        {/* min-w-0 lets the name truncate instead of shoving the chevron out */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span
              className="flex w-10 shrink-0 items-center justify-center rounded px-1 text-[16px] font-bold leading-[22px] tabular-nums"
              style={{ background: scoreBadgeColor(r.composite), color: 'var(--cs-score-badge-text)' }}
              data-testid="metro-card-score"
              aria-label={`Score ${Math.round(r.composite)} out of 100`}
            >
              {Math.round(r.composite)}
            </span>
            <span className="truncate text-[14px] font-semibold leading-[21px] text-[var(--cs-text-primary)]">{cityName}</span>
          </div>
          <p className="truncate text-[11px] text-[var(--cs-text-tertiary)]">
            {rankInfo ? `rank ${rankInfo.rank} of ${rankInfo.total} · ` : ''}{r.year} · {CARD_SSP_LABEL}
          </p>
          {scenarioMismatch && (
            <p className="text-[10px] leading-snug text-[var(--cs-tone-orange-text)]" data-testid="metro-card-scenario-note">
              Not available for this scenario · showing {CARD_SSP_LABEL}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {open ? <ChevronUp className="h-3.5 w-3.5 shrink-0 opacity-50" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />}
          {onClose && (
            <>
              {/* Translucent divider between the expand chevron and close, in both themes */}
              <span
                aria-hidden="true"
                className="h-3.5 w-px shrink-0"
                style={{ background: 'var(--cs-text-tertiary)', opacity: 0.3 }}
                data-testid="metro-card-close-divider"
              />
              <button
                type="button"
                onClick={e => { e.stopPropagation(); onClose() }}
                aria-label={`Close ${cityName} card`}
                className="unstyled-btn flex shrink-0 items-center justify-center border-0 bg-transparent p-0"
                style={{ width: 22, height: 22, color: 'var(--cs-text-tertiary)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-2 text-[var(--cs-text-primary)]">
          <DimensionRow label="Heat" score={r.heat} expanded={expanded === 'heat'} onToggle={() => toggle('heat')}>
            <Fact k="peak wet-bulb" v={p.peak_wet_bulb_F != null ? `${p.peak_wet_bulb_F}°F` : '—'} />
            <Fact
              k="days over 95°F"
              v={p.days_over_95F ?? '—'}
              note={heatDaysDelta != null && heatDaysDelta !== 0 ? `(${heatDaysDelta > 0 ? '+' : ''}${heatDaysDelta} vs 1995–2014)` : undefined}
            />
            <Fact k="summer humidity" v={p.avg_summer_humidity != null ? `${p.avg_summer_humidity}%` : '—'} />
            <Fact k="wet-bulb events" v={p.wet_bulb_events ?? '—'} />
            <Sparkline values={heatDaysSeries} color="var(--cs-tone-red-text)" />
            <p className="mt-1 text-[11px] text-[var(--cs-text-tertiary)]">
              days over 95°F by decade · NASA NEX-GDDP-CMIP6 · ssp585
            </p>
          </DimensionRow>

          <DimensionRow label="Water" score={r.water} expanded={expanded === 'water'} onToggle={() => toggle('water')}>
            {waterAccess[metroKey]?.portfolio?.map((item: any, i: number) => (
              <Fact
                key={i}
                k={`${Math.round(item.share * 100)}% ${item.type}`}
                v={String(item.name ?? '').length > 34 ? `${String(item.name).slice(0, 34)}…` : item.name}
              />
            )) ?? <Fact k="supply" v={r.waterSource} />}
            {(() => {
              const aq = metroAquifers[metroKey]
              if (!aq) return null
              return aq.aquifer ? (
                <Fact k="aquifer" v={`${aq.aquifer} · ${aq.stress} stress`} />
              ) : (
                <Fact k="aquifer" v="none — surface-water dependent" />
              )
            })()}
            <p className="mt-1 text-[11px] text-[var(--cs-text-tertiary)]">
              {r.waterCoverage === 'portfolio'
                ? 'utility supply portfolio · sources weighted by share; river and reservoir declines from an illustrative river model'
                : r.waterCoverage === 'river'
                  ? 'dependency-weighted river flow · illustrative river model'
                  : 'no mapped river source — placeholder default; treat with caution'}
            </p>
          </DimensionRow>

          <DimensionRow label="Fire" score={r.fire} expanded={expanded === 'fire'} onToggle={() => toggle('fire')}>
            <Fact k="wildfire risk percentile" v={n?.wildfire_risk != null ? Math.round(n.wildfire_risk) : '—'} />
            <p className="mt-1 text-[11px] text-[var(--cs-text-tertiary)]">
              FEMA NRI 2.0 · {n?.county ?? '—'} County · present-day snapshot
            </p>
          </DimensionRow>

          <DimensionRow label="Flood" score={r.flood} expanded={expanded === 'flood'} onToggle={() => toggle('flood')}>
            <Fact k="inland loss-rate pctl" v={n?.inland_flood_alr_pctl != null ? Math.round(n.inland_flood_alr_pctl) : '—'} />
            <Fact k="coastal loss-rate pctl" v={n?.coastal_flood_alr_pctl != null ? Math.round(n.coastal_flood_alr_pctl) : 'no exposure'} />
            <p className="mt-1 text-[11px] text-[var(--cs-text-tertiary)]">
              FEMA expected-annual-loss RATE percentiles (not magnitude)
            </p>
          </DimensionRow>

          <DimensionRow label="Capacity" score={r.capacity} expanded={expanded === 'capacity'} onToggle={() => toggle('capacity')}>
            <Fact k="community resilience" v={n?.community_resilience != null ? Math.round(n.community_resilience) : '—'} />
            <Fact k="social vulnerability" v={n?.social_vulnerability != null ? Math.round(n.social_vulnerability) : '—'} />
            <p className="mt-1 text-[11px] text-[var(--cs-text-tertiary)]">
              capacity = ½·RESL + ½·(100 − SOVI) · county granularity
            </p>
          </DimensionRow>

          <button
            type="button"
            onClick={() => setShowReport(true)}
            className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium text-white transition-opacity hover:opacity-90"
            style={{ background: 'var(--cs-brand-primary)', borderColor: 'rgba(0,0,0,0.15)' }}
          >
            <FileText className="h-3.5 w-3.5" /> Generate report
          </button>
        </div>
      )}
      {/* No card-drawn position marker here anymore — the always-on
          metro-weather-dots map layer (ClimateStudioView.tsx) now marks this
          exact point whether the card is open or not. Having both stacked a
          second dot directly under this one. */}

      {showReport && (
        <CityReportModal metroKey={metroKey} year={year} onClose={() => setShowReport(false)} />
      )}
    </div>
  )
}
