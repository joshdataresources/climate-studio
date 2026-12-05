// Factory Detail Panel - Compact detail card matching Figma design
import { X, MapPin, Factory as FactoryIcon } from 'lucide-react'
import { useTheme } from '../../contexts/ThemeContext'

export interface SelectedFactory {
  id: string
  name: string
  company: string
  location: {
    city: string
    state: string
    coordinates: { lat: number; lon: number }
  }
  sector: string
  status: string
  investment: {
    total: number
    chips_act_grant?: number
    chips_act_loan?: number
    state_grants?: number
    private: number
  }
  jobs: {
    promised: number
    actual?: number
    construction?: number
  }
  environmental_risk: {
    water_stress?: string
    water_usage_gallons_per_day?: number
    heat_risk?: string
    drought_risk?: string
    wildfire_risk?: string
    water_risk?: string
    flood_risk?: string
    hurricane_risk?: string
    overall_risk_score: number
    climate_projection_2040: string
  }
  ownership: {
    type: string
    country: string
    parent_company?: string
    us_ownership_pct?: number
    state_backed?: boolean
    publicly_traded?: boolean
    major_foreign_investor?: string
  }
  timeline: {
    announced: string
    construction_start?: string
    operational?: string
    expected_operational?: string
    paused?: string
    failed?: string
  }
  incentives?: {
    state_grants?: number
    property_tax_abatement?: number
    infrastructure_investment?: number
    workforce_training?: number
    total_state_local?: number
    cost_per_job?: number
    state_committed?: number
    actual_paid?: number
    clawed_back?: number
  }
  national_security_flags?: string[]
  assessment?: string
  water_source?: string
  proximity_concerns?: {
    military_bases_within_50mi?: string[]
    sensitive_infrastructure?: string[]
  }
  community_impact?: {
    homes_demolished?: number
    land_seized_acres?: number
    environmental_damage?: string
  }
  status_notes?: string
}

interface FactoryDetailPanelProps {
  factory: SelectedFactory
  onClose: () => void
}

export function FactoryDetailPanel({ factory, onClose }: FactoryDetailPanelProps) {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  // Sector display label
  const sectorLabels: Record<string, string> = {
    semiconductor: 'Semiconductor',
    battery: 'Battery',
    electric_vehicle: 'Electric Vehicle',
    data_center: 'Data Center',
    electronics: 'Electronics'
  }

  // Format currency
  const formatCurrency = (amount: number) => {
    if (amount >= 1000000000) {
      return `$${(amount / 1000000000).toFixed(1)}B`
    }
    if (amount >= 1000000) {
      return `$${(amount / 1000000).toFixed(0)}M`
    }
    return `$${amount.toLocaleString()}`
  }

  return (
    <div className="widget-container">
      {/* Header - Figma style: Name as title, company + location as subtitle */}
      <div className="flex items-start justify-between pb-3">
        <div className="flex-1">
          <h2 className="text-[15px] font-bold mb-1" style={{ color: isDark ? '#fff' : '#000' }}>
            {factory.name}
          </h2>
          <div className="flex items-center gap-3 text-xs" style={{ color: isDark ? '#9ca3af' : '#6b7280' }}>
            <span className="inline-flex items-center gap-1">
              <FactoryIcon size={14} />
              {factory.company}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} />
              {factory.location.city}, {factory.location.state}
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
        {/* LEFT COLUMN - Warning & Environmental */}
        <div className="flex-1 flex flex-col gap-3">
          {/* Climate risk. factories-expanded.json carries an environmental_risk block
              (risk score, heat/drought/wildfire/water risk, water stress) for every site,
              but none of it has a source, so it is not shown. */}
          <div
            className="flex flex-col gap-2 items-start p-3 rounded-lg w-full"
            style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)' }}
            data-testid="factory-risk-note"
          >
            <span className="text-xs font-semibold" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
              Climate risk
            </span>
            <p className="m-0 text-xs" style={{ color: isDark ? '#9ca3af' : '#697487' }}>
              No sourced site-level climate-risk assessment is available for this facility.
            </p>
            {factory.water_source && (
              <div className="flex gap-1 items-start w-full text-xs">
                <p className="flex-1 m-0" style={{ color: isDark ? '#9ca3af' : '#697487' }}>Water Access:</p>
                <p className="flex-1 m-0 font-semibold text-right" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
                  {factory.water_source}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN - Supporting Info */}
        <div className="flex-1 flex flex-col gap-3 self-stretch detail-popup-right-col">
          {/* Top Row */}
          <div className="flex flex-1 gap-3 items-center w-full">
            <div
              className="flex-1 flex gap-3 h-full items-start p-3 border-t border-solid"
              style={{
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'
              }}
            >
              <div className="flex flex-col gap-1 items-start">
                <p className="m-0 text-[11px] font-normal" style={{ color: isDark ? '#9ca3af' : '#697487' }}>
                  Industry
                </p>
                <p className="m-0 text-xs font-semibold text-center" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
                  {sectorLabels[factory.sector] || factory.sector}
                </p>
              </div>
            </div>

            <div
              className="flex-1 flex gap-3 h-full items-start p-3 border-t border-solid"
              style={{
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'
              }}
            >
              <div className="flex flex-col gap-1 items-start">
                <p className="m-0 text-[11px] font-normal" style={{ color: isDark ? '#9ca3af' : '#697487' }}>
                  Established
                </p>
                <p className="m-0 text-xs font-semibold text-center" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
                  {factory.timeline.announced ? new Date(factory.timeline.announced).getFullYear() : 'N/A'}
                </p>
              </div>
            </div>
          </div>

          {/* Bottom Row */}
          <div className="flex flex-1 gap-3 items-center w-full">
            <div
              className="flex-1 flex gap-3 h-full items-start p-3 border-t border-solid"
              style={{
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'
              }}
            >
              <div className="flex flex-col gap-1 items-start">
                <p className="m-0 text-[11px] font-normal" style={{ color: isDark ? '#9ca3af' : '#697487' }}>
                  Investment
                </p>
                <p className="m-0 text-xs font-semibold text-center" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
                  {formatCurrency(factory.investment.total)}
                </p>
              </div>
            </div>

            <div
              className="flex-1 flex gap-3 h-full items-start p-3 border-t border-solid"
              style={{
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'
              }}
            >
              <div className="flex flex-col gap-1 items-start">
                <p className="m-0 text-[11px] font-normal" style={{ color: isDark ? '#9ca3af' : '#697487' }}>
                  Employees
                </p>
                <p className="m-0 text-xs font-semibold text-center" style={{ color: isDark ? '#e5e7eb' : '#101728' }}>
                  {factory.jobs.promised.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
