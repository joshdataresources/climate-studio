#!/usr/bin/env python3
"""
backfill_wetbulb_baselines.py: recompute the 1995-2014 baseline block of
expanded_wet_bulb_projections.json from the CMIP6 historical runs.

The 34 original metros carried hand-entered baselines (round numbers that
contradict the file's own CMIP6 values: Miami 52 days over 95°F in 1995-2014 vs
9 in 2025). The 18 backfilled later used one decade (1995-2004) under a
1995-2014 label. This replaces every metro's baseline_1995_2014 with the mean of
the 1995-2004 and 2005-2014 historical decades, using the same models, region
and thresholds as the projections (regenerate_wet_bulb.compute_decade).

Only baseline_1995_2014 is touched; projections and every other field stay as
they are. Resumable: finished metros are recorded in a progress file.

  python backfill_wetbulb_baselines.py --dry-run --only "Miami, FL"
  python backfill_wetbulb_baselines.py
"""

import os
import json
import argparse
import logging

import ee
import regenerate_wet_bulb as rwb

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
log = logging.getLogger("baselines")

HERE = os.path.dirname(os.path.abspath(__file__))
WETBULB = os.path.join(HERE, "..", "apps", "climate-studio", "src", "data",
                       "expanded_wet_bulb_projections.json")
PROGRESS = os.path.join(HERE, "wetbulb_baselines_progress.json")
EE_PROJECT = os.getenv("EARTHENGINE_PROJECT", "josh-geo-the-second")

FIELDS = ("avg_summer_humidity", "wet_bulb_events", "days_over_95F")
SOURCE = ("NASA NEX-GDDP-CMIP6 historical, mean of 1995-2004 and 2005-2014, "
          "4-model mean (ACCESS-CM2, CMCC-ESM2, MIROC6, MRI-ESM2-0), 50 km radius")


def baseline(lat, lon):
    """1995-2014 per-year means from the two historical decades. Raises if either
    decade comes back without a field, rather than filling it in."""
    a = rwb.compute_decade(lat, lon, 1995, scenario="historical")
    b = rwb.compute_decade(lat, lon, 2005, scenario="historical")
    out = {}
    for k in FIELDS:
        if a.get(k) is None or b.get(k) is None:
            raise ValueError(f"Earth Engine returned no {k} (1995: {a.get(k)}, 2005: {b.get(k)})")
        out[k] = round((a[k] + b[k]) / 2)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="compute and print, write nothing")
    ap.add_argument("--only", default=None, help="one metro key, e.g. 'Miami, FL'")
    args = ap.parse_args()

    ee.Initialize(project=EE_PROJECT)
    log.info(f"Earth Engine ready ({EE_PROJECT})")

    data = json.load(open(WETBULB))
    done = set()
    if os.path.exists(PROGRESS) and not args.dry_run:
        done = set(json.load(open(PROGRESS)))

    names = [args.only] if args.only else list(data.keys())
    failed = []
    for i, name in enumerate(names, 1):
        if name in done:
            continue
        city = data[name]
        old = city.get("baseline_1995_2014", {})
        try:
            new = baseline(city["lat"], city["lon"])
        except Exception as e:  # noqa: BLE001
            log.error(f"[{i}/{len(names)}] {name}: FAILED {type(e).__name__}: {e}")
            failed.append(name)
            continue
        log.info(f"[{i}/{len(names)}] {name}: days>95F {old.get('days_over_95F')} -> {new['days_over_95F']}, "
                 f"wb events {old.get('wet_bulb_events')} -> {new['wet_bulb_events']}, "
                 f"humidity {old.get('avg_summer_humidity')} -> {new['avg_summer_humidity']}")
        if args.dry_run:
            continue
        # Source sits beside the block: baseline_1995_2014 stays numbers-only.
        city["baseline_1995_2014"] = {**old, **new}
        city["baseline_source"] = SOURCE
        with open(WETBULB, "w") as f:
            json.dump(data, f, indent=2)
        done.add(name)
        with open(PROGRESS, "w") as f:
            json.dump(sorted(done), f)

    if failed:
        log.error(f"{len(failed)} metro(s) failed: {failed}")
        raise SystemExit(1)
    log.info("Done.")


if __name__ == "__main__":
    main()
