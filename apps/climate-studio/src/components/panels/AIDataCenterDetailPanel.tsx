// AI Data Center Detail Panel - figures from Epoch AI (see scripts/build-ai-datacenters.py)
import { useState } from 'react'
import { X, AlertTriangle, ChevronDown, Clock, MapPin, Thermometer, Factory as FactoryIcon } from 'lucide-react'
import { useTheme } from '../../contexts/ThemeContext'
import { dataCenterImpact } from '../../utils/dataCenterImpact'
import { dataCenterPower, GRID_DATA_YEAR } from '../../utils/dataCenterPower'

/** Epoch AI tags each owner and user with how sure it is. */
interface TaggedName {
  name: string
  confidence: string | null
}

export interface SelectedDataCenter {
  id: string
  name: string
  company: string | null
  owners: TaggedName[]
  users: TaggedName[]
  location: {
    address: string | null
    city: string
    state: string
    coordinates: { lat: number; lon: number }
    approximate: boolean
  }
  status: string
  as_of: string
  /** Running today, or planned when nothing is running yet. */
  power_capacity_mw: number
  planned_power_mw: number | null
  planned_date: string | null
  capital_cost_usd: number
  h100_equivalents: number | null
  buildings_operating: number | null
  water_use_mgd: number | null
  chip_types: string[]
  construction_start: string | null
  first_power: string | null
  note: string
  sources: { title: string; url: string }[]
}

interface AIDataCenterDetailPanelProps {
  datacenter: SelectedDataCenter
  onClose: () => void
  /** Other sites drawn at the same point, which the map can't offer separately. */
  sameLocation?: SelectedDataCenter[]
  onSelect?: (datacenter: SelectedDataCenter) => void
}

export function AIDataCenterDetailPanel({ datacenter, onClose, sameLocation = [], onSelect }: AIDataCenterDetailPanelProps) {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  const [showDetails, setShowDetails] = useState(false)
  const impactInfo = dataCenterImpact(datacenter.power_capacity_mw)
  const power = dataCenterPower(datacenter.id)
  const muted = isDark ? '#9ca3af' : '#697487'
  const strong = isDark ? '#e5e7eb' : '#101728'

  // Determine panel variation
  const isBuilt = datacenter.status === 'operational'
  const hasHighImpact = datacenter.power_capacity_mw >= 200

  // Read the year from the ISO date itself: new Date('2030-01-01') is 2029 in US time zones.
  const yearOf = (isoDate: string | null) => isoDate?.slice(0, 4) ?? 'Not known'

  // Format currency
  const formatCurrency = (amount: number) => {
    if (amount >= 1000000000) {
      return `$${(amount / 1000000000).toFixed(2)}B`
    }
    if (amount >= 1000000) {
      return `$${(amount / 1000000).toFixed(0)}M`
    }
    return `$${amount.toLocaleString()}`
  }

  // Format large numbers
  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`
    if (num >= 1000) return `${(num / 1000).toFixed(0)}K`
    return num.toLocaleString()
  }

  const names = (list: TaggedName[]) =>
    list.map(n => (n.confidence && n.confidence !== 'confident' ? `${n.name} (${n.confidence})` : n.name)).join(', ') || 'Not known'

  const dates = isBuilt
    ? [
        ['First Power Recorded', yearOf(datacenter.first_power)],
        datacenter.planned_power_mw
          ? [`Planned by ${yearOf(datacenter.planned_date)}`, `${datacenter.planned_power_mw.toLocaleString()} MW`]
          : ['Planned Expansion', 'None recorded'],
      ]
    : [
        ['Construction Started', yearOf(datacenter.construction_start)],
        ['First Power Expected', yearOf(datacenter.first_power)],
      ]

  const stats = [
    [isBuilt ? 'Capital Cost (est.)' : 'Planned Cost (est.)', formatCurrency(datacenter.capital_cost_usd)],
    ['Buildings Operating', datacenter.buildings_operating?.toString() ?? 'Not known'],
    ['Chip Owner', names(datacenter.owners)],
    ['Chip Users', names(datacenter.users)],
    ['Chip Types', datacenter.chip_types.join(', ') || 'Not known'],
    [
      isBuilt ? 'Computing Power (est.)' : 'Planned Computing (est.)',
      datacenter.h100_equivalents === null ? 'Not known' : `${formatNumber(datacenter.h100_equivalents)} H100 chips' worth`,
    ],
  ]

  const renderStat = ([label, value]: string[]) => (
    <div
      key={label}
      className="p-3 border-t"
      style={{ borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' }}
    >
      <div className="text-[11px] mb-1" style={{ color: isDark ? '#9ca3af' : '#697487' }}>{label}</div>
      <div className="text-xs font-semibold" style={{ color: isDark ? '#fff' : '#000' }}>{value}</div>
    </div>
  )

  return (
    // Never taller than the window (or, on phones, the space under the toolbar), so the close button stays in reach
    <div className="widget-container overflow-y-auto max-h-[calc(100dvh-90px)] min-[769px]:max-h-[calc(100dvh-40px)]">
      {/* Header - Figma style: Name as title, company + location as subtitle */}
      <div className="flex items-start justify-between pb-3">
        <div className="flex-1">
          <h2 className="text-[15px] font-bold mb-1" style={{ color: isDark ? '#fff' : '#000' }}>
            {datacenter.name}
          </h2>
          <div className="flex items-center gap-3 text-xs" style={{ color: isDark ? '#9ca3af' : '#6b7280' }}>
            <span className="inline-flex items-center gap-1">
              <FactoryIcon size={14} />
              {datacenter.company ?? 'Owner not known'}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} />
              {datacenter.location.city}, {datacenter.location.state}{datacenter.location.approximate && ' (map position approximate)'}
            </span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="ml-4 p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700"
          style={{ color: isDark ? '#9ca3af' : '#6b7280' }}
        >
          <X size={20} />
        </button>
      </div>

      {/* Content - Two Column Layout */}
      <div className="flex gap-4">
        {/* LEFT COLUMN - Warnings & Environmental */}
        <div className="flex-1 flex flex-col gap-3">
          {/* Status Badges */}
          {isBuilt && hasHighImpact ? (
            // Variation 1: Built with warning - two badges side by side
            <div className="flex gap-2.5">
              <div
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg"
                style={{ backgroundColor: impactInfo.color, boxShadow: '0px 0px 8px 0px rgba(0,0,0,0.03)' }}
              >
                <AlertTriangle size={14} style={{ color: '#fff' }} />
                <span className="text-xs font-semibold text-white">{impactInfo.label}</span>
              </div>
              <div
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg"
                style={{ backgroundColor: '#00a03c', boxShadow: '0px 0px 8px 0px rgba(0,0,0,0.03)' }}
              >
                <AlertTriangle size={14} style={{ color: '#fff' }} />
                <span className="text-xs font-semibold text-white">Built</span>
              </div>
            </div>
          ) : hasHighImpact ? (
            // Variation 3: Under construction with warning - two badges side by side
            <div className="flex gap-2.5">
              <div
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg"
                style={{ backgroundColor: impactInfo.color, boxShadow: '0px 0px 8px 0px rgba(0,0,0,0.03)' }}
              >
                <AlertTriangle size={14} style={{ color: '#fff' }} />
                <span className="text-xs font-semibold text-white">{impactInfo.label}</span>
              </div>
              <div
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg"
                style={{ backgroundColor: '#5a7cec', boxShadow: '0px 0px 8px 0px rgba(0,0,0,0.03)' }}
              >
                <Clock size={14} style={{ color: '#fff' }} />
                <span className="text-xs font-semibold text-white whitespace-nowrap">Under construction</span>
              </div>
            </div>
          ) : (
            // Variation 2: Low impact (no warning) - full-width status badge
            <div
              className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg w-full"
              style={{ backgroundColor: isBuilt ? '#00a03c' : '#5a7cec', boxShadow: '0px 0px 8px 0px rgba(0,0,0,0.03)' }}
            >
              {isBuilt
                ? <AlertTriangle size={14} style={{ color: '#fff' }} />
                : <Clock size={14} style={{ color: '#fff' }} />}
              <span className="text-xs font-semibold text-white">{isBuilt ? 'Built' : 'Under construction'}</span>
            </div>
          )}

          {/* Energy Impact Box */}
          <div className="p-3 rounded-lg" style={{ backgroundColor: impactInfo.bgTint }}>
            <div className="flex items-center gap-2 mb-3">
              <Thermometer size={18} style={{ color: impactInfo.color }} />
              <span className="text-xs font-semibold" style={{ color: impactInfo.color }}>
                Energy Impact
              </span>
            </div>

            <div className="space-y-2 text-xs mb-3">
              <div className="flex justify-between">
                <span style={{ color: isDark ? '#9ca3af' : '#697487' }}>{isBuilt ? 'Power Now' : 'Planned Power'}</span>
                <span className="font-semibold text-right" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
                  {datacenter.power_capacity_mw.toLocaleString()} MW
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: isDark ? '#9ca3af' : '#697487' }} title="Not a reported figure: power × 8,760 h, assuming full load all year">
                  Annual Electricity (max)
                </span>
                <span className="font-semibold text-right" style={{ color: isDark ? '#e5e7eb' : '#101728' }} data-testid="dc-electricity">
                  {formatNumber(datacenter.power_capacity_mw * 8760)} MWh
                  <span className="block text-[10px] font-normal" style={{ color: isDark ? '#9ca3af' : '#697487' }}>
                    power × 8,760 h (assumes full load)
                  </span>
                </span>
              </div>
              {datacenter.water_use_mgd !== null && (
                <div className="flex justify-between">
                  <span style={{ color: isDark ? '#9ca3af' : '#697487' }}>Water Use (est.)</span>
                  <span className="font-semibold text-right" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
                    {formatNumber(datacenter.water_use_mgd * 1000000)} gal/day
                  </span>
                </div>
              )}
            </div>

            {power && (
              <>
                <div className="h-px w-full mb-3" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#e0e0e0' }} />
                <div className="text-xs flex flex-col gap-2.5" style={{ color: muted }} data-testid="dc-power-source">
                  <div>
                    <div>Power Source</div>
                    <div className="font-semibold" style={{ color: strong }}>{power.headline}</div>
                  </div>
                  <p className="m-0">
                    {power.own ? (
                      <>
                        {power.own.text}.{' '}
                        <a href={power.own.source.url} target="_blank" rel="noopener noreferrer" className="underline">{power.own.source.title}</a>
                      </>
                    ) : 'We found no published supply for this site itself.'}
                  </p>
                  <div>
                    <div className="mb-1">Regional grid mix (average): {power.region}</div>
                    <div className="flex h-2 w-full rounded-full overflow-hidden mb-1.5" aria-hidden="true">
                      {power.shares.map(s => <div key={s.key} style={{ width: `${s.pct}%`, backgroundColor: s.color }} />)}
                    </div>
                    <ul className="list-none p-0 m-0 space-y-0.5">
                      {power.shares.filter(s => s.pct >= 0.5).map(s => (
                        <li key={s.key} className="flex items-baseline gap-1.5">
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                          <span className="flex-1">{s.label}{s.detail && ` (${s.detail})`}</span>
                          <span className="font-semibold" style={{ color: strong }}>{Math.round(s.pct)}%</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            )}

          </div>

          {/* Phones hide the right column, so the dates show here instead */}
          <div className="grid grid-cols-2 gap-3 min-[769px]:hidden" data-testid="dc-dates-mobile">
            {dates.map(renderStat)}
          </div>
        </div>

        {/* RIGHT COLUMN - Supporting Info */}
        <div className="flex-1 flex flex-col gap-3 detail-popup-right-col">
          <div className="grid grid-cols-2 gap-3">
            {stats.map(renderStat)}
            {dates.map(renderStat)}
          </div>

          <div className="px-3 text-[11px]" style={{ color: isDark ? '#9ca3af' : '#697487' }} data-testid="dc-sources">
            <div className="mb-1">Sources</div>
            <ul className="list-none p-0 m-0 space-y-1">
              {datacenter.sources.slice(0, 3).map(source => (
                <li key={source.url} className="line-clamp-1">
                  <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline">{source.title}</a>
                </li>
              ))}
            </ul>
            <p className="mt-2 mb-0">
              Data:{' '}
              <a href="https://epoch.ai/data/data-centers-documentation" target="_blank" rel="noopener noreferrer" className="underline">Epoch AI</a>
              {' '}(CC BY), as of {datacenter.as_of}
            </p>
          </div>

          {onSelect && sameLocation.map(other => (
            <button
              key={other.id}
              onClick={() => onSelect(other)}
              className="mx-3 p-2 rounded-lg text-xs font-semibold text-left border-none"
              style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)', color: isDark ? '#e5e7eb' : '#101728' }}
            >
              Also at this address: {other.name}
            </button>
          ))}
        </div>
      </div>

      {/* Background reading, closed by default so the panel stays short */}
      <div className="mt-3 border-t" style={{ borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' }}>
        <button
          onClick={() => setShowDetails(!showDetails)}
          aria-expanded={showDetails}
          aria-controls="dc-more-details"
          className="w-full flex items-center justify-between pt-3 px-0 pb-0 text-xs font-semibold bg-transparent border-none"
          style={{ color: strong }}
        >
          {showDetails ? 'Fewer details' : 'More details'}
          <ChevronDown size={16} className={`transition-transform ${showDetails ? 'rotate-180' : ''}`} />
        </button>
        {showDetails && (
          <div id="dc-more-details" className="flex flex-col min-[769px]:flex-row gap-2.5 min-[769px]:gap-4 mt-3 max-h-40 overflow-y-auto text-xs" style={{ color: muted }} data-testid="dc-more-details">
            {power && (
              <div className="flex-1 flex flex-col gap-2.5">
                {power.dams && <p className="m-0">Region's largest dams: {power.dams}</p>}
                <p className="m-0">
                  The mix is an average for the region, not this site's own supply.{' '}
                  <a href="https://www.epa.gov/egrid" target="_blank" rel="noopener noreferrer" className="underline">EPA eGRID</a> {GRID_DATA_YEAR}
                </p>
              </div>
            )}
            <p className="flex-1 m-0">{datacenter.note}</p>
          </div>
        )}
      </div>
    </div>
  )
}
