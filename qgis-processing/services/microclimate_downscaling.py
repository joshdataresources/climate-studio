"""
Microclimate Downscaling Service

Combines coarse NASA CMIP6 projections (~25km) with high-resolution
Yale YCEO Urban Heat Island data (300m) to produce city-level
temperature projections via statistical downscaling.

Formula: projected_local_temp = CMIP6_regional_anomaly + UHI_spatial_pattern

At zoom < 10:  delegates to standard CMIP6 tiles (current behavior)
At zoom >= 10: blends CMIP6 anomaly with 300m UHI spatial variation
"""

import ee
import logging

from nasa_ee_climate import year_tasmax_c, tasmax_anomaly_c, BASELINE_LABEL

logger = logging.getLogger(__name__)


class MicroclimateDownscalingService:
    """
    Statistical downscaling service that blends coarse climate projections
    with fine-resolution urban heat island spatial patterns.
    """

    # Baseline temperature for anomaly calculation (1986-2005 avg, °C)

    # Scenario mapping (RCP → SSP)
    SCENARIOS = {
        'rcp26': 'ssp126',
        'rcp45': 'ssp245',
        'rcp85': 'ssp585',
    }

    DEFAULT_MODEL = 'ACCESS-CM2'

    # Zoom threshold for switching to downscaled tiles
    DOWNSCALE_ZOOM_THRESHOLD = 10

    def __init__(self, ee_project=None):
        self.ee_project = ee_project
        self.initialized = False
        self._initialize_ee()

    def _initialize_ee(self):
        """Initialize Google Earth Engine"""
        import os
        try:
            sa_key = os.getenv('GOOGLE_APPLICATION_CREDENTIALS')
            sa_email = os.getenv('EE_SERVICE_ACCOUNT')
            if sa_key and sa_email and os.path.exists(sa_key):
                credentials = ee.ServiceAccountCredentials(sa_email, sa_key)
                ee.Initialize(credentials, project=self.ee_project)
                logger.info("Microclimate downscaling service: EE initialized with service account")
            elif self.ee_project:
                ee.Initialize(project=self.ee_project)
                logger.info("Microclimate downscaling service: EE initialized with project")
            else:
                ee.Initialize()
                logger.info("Microclimate downscaling service: EE initialized with defaults")
            self.initialized = True
        except Exception as e:
            logger.error(f"Microclimate downscaling: failed to initialize EE: {e}")
            self.initialized = False

    def should_downscale(self, zoom):
        """Return True if zoom level warrants downscaled tiles."""
        return zoom >= self.DOWNSCALE_ZOOM_THRESHOLD

    def get_downscaled_tile_url(self, year=2050, scenario='rcp45', mode='anomaly'):
        """
        Generate a downscaled tile URL that combines CMIP6 projections
        with Yale YCEO UHI spatial patterns at 300m resolution.

        The resulting tile shows:
        - The CMIP6 regional anomaly as a baseline shift
        - UHI spatial variation at 300m showing parks, downtown, suburbs

        Args:
            year: Projection year (2020-2100)
            scenario: Climate scenario ('rcp26', 'rcp45', 'rcp85')
            mode: 'anomaly' or 'actual'

        Returns:
            Dict with 'tile_fetcher' and 'metadata', or None on failure
        """
        if not self.initialized:
            logger.error("Microclimate downscaling: EE not initialized")
            return None

        try:
            ssp_scenario = self.SCENARIOS.get(scenario, 'ssp245')

            # --- Step 1: Get CMIP6 regional temperature (coarse, ~25km) ---
            cmip6 = year_tasmax_c(self.DEFAULT_MODEL, ssp_scenario, year)

            # --- Step 2: Get UHI spatial pattern (fine, 300m) ---
            # Yale YCEO: nighttime surface UHI intensity (°C difference from rural)
            uhi_pattern = ee.ImageCollection(
                'YALE/YCEO/UHI/Summer_UHI_yearly_pixel/v4'
            ).select('Nighttime').mean()

            # --- Step 3: Statistical downscaling ---
            if mode == 'anomaly':
                # Change vs 1995-2014 from the same model's historical run, per pixel.
                # The present-day urban heat island pattern is not added: it is not a
                # change over time, so adding it to an anomaly overstated the warming
                # in every city. (It used to be added to an anomaly taken against a
                # fixed 14.5 °C global mean, which was not an anomaly at all.)
                downscaled = tasmax_anomaly_c(self.DEFAULT_MODEL, ssp_scenario, year) \
                    .resample('bilinear')

                # Same scale and palette as the regional tiles (nasa_ee_climate).
                vis_params = {
                    'min': 0,
                    'max': 8,
                    'palette': [
                        '#ffffff', '#fefce8', '#fef9c3', '#fef08a', '#fde047', '#facc15',
                        '#f59e0b', '#fb923c', '#f97316', '#ea580c', '#dc2626', '#ef4444',
                        '#dc2626', '#b91c1c', '#991b1b', '#7f1d1d'
                    ]
                }
            else:
                # Actual temperature mode
                # projected_local = CMIP6_actual + UHI_modifier
                downscaled = cmip6.add(uhi_pattern)

                cmip6_resampled = cmip6.resample('bilinear').reproject(
                    crs='EPSG:4326', scale=300
                )
                downscaled = downscaled.unmask(cmip6_resampled)

                # Same scale and palette as the regional tiles (nasa_ee_climate).
                vis_params = {
                    'min': 10,
                    'max': 40,
                    'palette': [
                        '#1e3a8a', '#3b82f6', '#fef08a', '#fb923c', '#ef4444', '#7f1d1d', '#450a0a'
                    ]
                }

            # Reproject to 300m for high-res tile output
            downscaled_300m = downscaled.reproject(
                crs='EPSG:4326', scale=300
            )

            # Generate tile fetcher
            map_id = downscaled_300m.getMapId(vis_params)
            tile_fetcher = map_id['tile_fetcher']

            logger.info(
                f"Generated downscaled tile fetcher: year={year}, "
                f"scenario={scenario}, mode={mode}, resolution=300m"
            )

            return {
                'tile_fetcher': tile_fetcher,
                'metadata': {
                    'source': ('NASA NEX-GDDP-CMIP6 (change vs 1995-2014)' if mode == 'anomaly'
                               else 'NASA NEX-GDDP-CMIP6 + Yale YCEO UHI (Statistical Downscaling)'),
                    'baseline': BASELINE_LABEL if mode == 'anomaly' else None,
                    'model': self.DEFAULT_MODEL,
                    'scenario': scenario,
                    'ssp_scenario': ssp_scenario,
                    'year': year,
                    'mode': mode,
                    'resolution': '300m',
                    'method': 'bilinear_resample' if mode == 'anomaly' else 'statistical_downscaling',
                    'components': ({'projection': 'NASA/GDDP-CMIP6 (tasmax), historical baseline'}
                                   if mode == 'anomaly' else {
                        'projection': 'NASA/GDDP-CMIP6 (tasmax)',
                        'spatial_detail': 'YALE/YCEO/UHI/Summer_UHI_yearly_pixel/v4 (Nighttime)',
                    }),
                    'isRealData': True,
                    'dataType': 'tiles',
                }
            }

        except Exception as e:
            logger.error(f"Microclimate downscaling failed: {e}", exc_info=True)
            return None
