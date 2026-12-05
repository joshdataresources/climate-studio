// The published projections live in @climate-studio/core so the layer registry
// (which builds tile queries) and the app read one table.
export {
  seaLevelRiseFeet,
  temperatureAnomalyC,
  actualTemperatureC,
  noaaInundationFeet,
  GLOBAL_BASELINE_TEMP_C,
  NOAA_MIN_FEET,
  NOAA_MAX_FEET,
  PROJECTION_SOURCES,
} from '@climate-studio/core'
export type { ScenarioId } from '@climate-studio/core'
