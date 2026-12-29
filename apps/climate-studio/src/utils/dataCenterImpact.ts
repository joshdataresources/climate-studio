/** Impact level of a data centre by whole-site power. The map ring and the detail panel both use this. */
export const DATA_CENTER_IMPACT = [
  { minMw: 1000, color: '#ff3636', bgTint: 'rgba(255, 57, 57, 0.1)', label: 'Critical Impact' },
  { minMw: 500, color: '#e97b35', bgTint: 'rgba(233, 123, 53, 0.1)', label: 'High Impact' },
  { minMw: 200, color: '#eab308', bgTint: 'rgba(234, 179, 8, 0.1)', label: 'Moderate Impact' },
  { minMw: 0, color: '#22c55e', bgTint: 'rgba(34, 197, 94, 0.1)', label: 'Low Impact' },
] as const

export const dataCenterImpact = (mw: number) =>
  DATA_CENTER_IMPACT.find(level => mw >= level.minMw) ?? DATA_CENTER_IMPACT[3]
