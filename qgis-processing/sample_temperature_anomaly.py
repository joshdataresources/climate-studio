#!/usr/bin/env python3
"""
sample_temperature_anomaly.py: print, as JSON, the Future Temperature Anomaly
layer's value at named points, computed exactly as the tiles are
(services/nasa_ee_climate.tasmax_anomaly_c). Used by tests/temperature-anomaly.test.mjs.

  python sample_temperature_anomaly.py 2050 ssp245
"""
import os
import sys
import json

import ee

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'services'))
from nasa_ee_climate import NASAEEClimateService, tasmax_anomaly_c  # noqa: E402

POINTS = {'Phoenix': (-112.07, 33.45), 'Duluth': (-92.10, 46.79)}


def main():
    year, ssp = int(sys.argv[1]), sys.argv[2]
    ee.Initialize(project=os.getenv('EARTHENGINE_PROJECT', 'josh-geo-the-second'))
    img = tasmax_anomaly_c(NASAEEClimateService.DEFAULT_MODEL, ssp, year).rename('a')
    out = {}
    for name, (lon, lat) in POINTS.items():
        v = img.reduceRegion(ee.Reducer.mean(), ee.Geometry.Point([lon, lat]), 27830).get('a').getInfo()
        out[name] = round(v, 2) if v is not None else None
    print(json.dumps(out))


if __name__ == '__main__':
    main()
