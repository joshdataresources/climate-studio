// Contexts
export { ClimateProvider, useClimate } from './contexts/ClimateContext';
export type { ClimateControlsState } from './contexts/ClimateContext';

// Config
export { climateLayers, getClimateLayer } from './config/climateLayers';
export * from './config/climateProjections';
export type { ClimateLayerId, ClimateLayerDefinition, ClimateFetchContext } from './config/climateLayers';

// Types
export type { LatLngBoundsLiteral } from './types/geography';

// Styles - Import this in your app's main CSS file
// Example: @import '@climate-studio/core/styles/globals.css';
