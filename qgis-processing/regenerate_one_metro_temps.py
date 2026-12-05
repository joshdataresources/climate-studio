#!/usr/bin/env python3
"""
regenerate_one_metro_temps.py: rebuild one metro's entry in
metro_temperature_projections.json from NASA NEX-GDDP-CMIP6.

regenerate_metro_temps.py walks megaregion-data.json, so a metro that is in the
temperature file but not in that list (Duluth) was never regenerated and kept the
latitude-bucket estimate from generate_temp_estimates.py. This rebuilds a single
entry, by key, from the coordinates already in the file:

  - projections: MetroTemperatureService.generate_metro_projections (4-model
    annual_tmax / annual_tmin / annual_avg) plus compute_extra (heat days,
    seasonal means) for every scenario and decade, as regenerate_metro_temps does
  - baseline_1995_2014: the service's baseline, plus summer_avg / winter_avg /
    days_over_100 / days_over_110 from the historical runs (mean of 1995-2004
    and 2005-2014)

Any Earth Engine failure aborts without writing: no field is kept as an estimate.

  python regenerate_one_metro_temps.py Duluth --dry-run
  python regenerate_one_metro_temps.py Duluth
"""

import os
import sys
import json
import argparse
import logging

import ee
import regenerate_metro_temps as rmt

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "services"))
from metro_temperature_projections import MetroTemperatureService  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
log = logging.getLogger("regen-one")

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPS = os.path.join(HERE, "..", "apps", "climate-studio", "src", "data", "metro_temperature_projections.json")
EE_PROJECT = os.getenv("EARTHENGINE_PROJECT", "josh-geo-the-second")
EXTRA = ("days_over_100", "days_over_110", "summer_avg", "winter_avg")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("key", help="metro key in metro_temperature_projections.json")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    ee.Initialize(project=EE_PROJECT)
    data = json.load(open(TEMPS))
    old = data[args.key]
    lat, lon = old["lat"], old["lon"]
    log.info(f"Regenerating {args.key} ({lat}, {lon})")

    real = MetroTemperatureService(ee_project=EE_PROJECT).generate_metro_projections(
        {"name": old.get("name", args.key), "lat": lat, "lon": lon})
    if not real:
        raise SystemExit("Earth Engine returned no baseline; nothing written")

    for scenario, decades in real["projections"].items():
        if len(decades) != len(MetroTemperatureService.DECADES):
            raise SystemExit(f"{scenario}: only {len(decades)} decades returned; nothing written")
        for decade, vals in decades.items():
            extra = rmt.compute_extra(lat, lon, scenario, int(decade))
            missing = [k for k in EXTRA if k not in extra]
            if missing:
                raise SystemExit(f"{scenario} {decade}: no {missing}; nothing written")
            vals.update(extra)

    a = rmt.compute_extra(lat, lon, "historical", 1995)
    b = rmt.compute_extra(lat, lon, "historical", 2005)
    for k in EXTRA:
        if a.get(k) is None or b.get(k) is None:
            raise SystemExit(f"historical {k} missing; nothing written")
        mean = (a[k] + b[k]) / 2
        real["baseline_1995_2014"][k] = round(mean, 1) if k.endswith("_avg") else round(mean)

    entry = {**old, **real,
             "heat_days_baseline_source": "NASA NEX-GDDP-CMIP6 historical, mean of 1995-2004 and 2005-2014, 4-model mean, 50 km radius"}
    for sc in entry["projections"]:
        for dec, v in sorted(entry["projections"][sc].items()):
            log.info(f"  {sc} {dec}: annual {v['annual_avg']}°F, annual_tmax {v['annual_tmax']}, "
                     f">100F {v['days_over_100']}, models {v['models_used']}")
    log.info(f"  baseline: {entry['baseline_1995_2014']}")
    if args.dry_run:
        return
    data = json.load(open(TEMPS))
    data[args.key] = entry
    with open(TEMPS, "w") as f:
        json.dump(data, f, indent=2)
    log.info(f"Saved {args.key}")


if __name__ == "__main__":
    main()
