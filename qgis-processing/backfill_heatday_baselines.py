#!/usr/bin/env python3
"""
backfill_heatday_baselines.py: add real 1995-2014 days-over-100°F and
days-over-110°F baselines to metro_temperature_projections.json.

Only Phoenix had them. For every other metro the dashboard fell back to the 2025
SSP5-8.5 value, the 95°F count, or 0, and labelled the result "1995-2014
baseline". This computes them from the CMIP6 historical runs with the same models,
region and thresholds as the projections (regenerate_metro_temps.compute_extra):
the mean of the 1995-2004 and 2005-2014 decades.

Only baseline_1995_2014.days_over_100 / days_over_110 are written. A metro whose
Earth Engine call fails is reported and left without a baseline (the dashboard
then says "No baseline"). Nothing is estimated.

  python backfill_heatday_baselines.py --dry-run --only Phoenix
  python backfill_heatday_baselines.py
  python backfill_heatday_baselines.py --only Duluth   # after regenerating Duluth
"""

import os
import json
import argparse
import logging

import ee
import regenerate_metro_temps as rmt

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
log = logging.getLogger("heatday-baselines")

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPS = os.path.join(HERE, "..", "apps", "climate-studio", "src", "data",
                     "metro_temperature_projections.json")
PROGRESS = os.path.join(HERE, "heatday_baselines_progress.json")
EE_PROJECT = os.getenv("EARTHENGINE_PROJECT", "josh-geo-the-second")
HEAT_FIELDS = ("days_over_100", "days_over_110")
# JJA / DJF means of daily mean temperature, °F. These replace the latitude-bucket
# values generate_temp_estimates.py wrote (75/35, 85/55, 68/28) that the full regen
# never overwrote. Opt in with --seasonal.
SEASONAL_FIELDS = ("summer_avg", "winter_avg")
SOURCE = ("NASA NEX-GDDP-CMIP6 historical, mean of 1995-2004 and 2005-2014, "
          "4-model mean, 50 km radius")


def baseline(lat, lon, fields):
    a = rmt.compute_extra(lat, lon, "historical", 1995)
    b = rmt.compute_extra(lat, lon, "historical", 2005)
    out = {}
    for k in fields:
        if a.get(k) is None or b.get(k) is None:
            raise ValueError(f"Earth Engine returned no {k} (1995: {a.get(k)}, 2005: {b.get(k)})")
        mean = (a[k] + b[k]) / 2
        out[k] = round(mean, 1) if k in SEASONAL_FIELDS else round(mean)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", default=None, help="one metro key, e.g. Phoenix")
    ap.add_argument("--seasonal", action="store_true", help="also write summer_avg / winter_avg")
    args = ap.parse_args()
    fields = HEAT_FIELDS + (SEASONAL_FIELDS if args.seasonal else ())
    progress = PROGRESS.replace(".json", "_seasonal.json") if args.seasonal else PROGRESS

    ee.Initialize(project=EE_PROJECT)
    log.info(f"Earth Engine ready ({EE_PROJECT})")

    data = json.load(open(TEMPS))
    done = set()
    if os.path.exists(progress) and not args.dry_run and not args.only:
        done = set(json.load(open(progress)))

    names = [args.only] if args.only else list(data.keys())
    failed = []
    for i, name in enumerate(names, 1):
        if name in done:
            continue
        m = data[name]
        old = m.get("baseline_1995_2014", {})
        try:
            new = baseline(m["lat"], m["lon"], fields)
        except Exception as e:  # noqa: BLE001
            log.error(f"[{i}/{len(names)}] {name}: FAILED {type(e).__name__}: {e}")
            failed.append(name)
            continue
        log.info(f"[{i}/{len(names)}] {name}: " + ", ".join(f"{k} {old.get(k)} -> {new[k]}" for k in fields))
        if args.dry_run:
            continue
        # Re-read before writing so a concurrent edit of another metro is not lost.
        data = json.load(open(TEMPS))
        # Source sits beside the block: baseline_1995_2014 stays numbers-only.
        data[name].setdefault("baseline_1995_2014", {}).update(new)
        data[name]["heat_days_baseline_source"] = SOURCE
        if args.seasonal:
            data[name]["seasonal_baseline_source"] = SOURCE
        with open(TEMPS, "w") as f:
            json.dump(data, f, indent=2)
        done.add(name)
        if not args.only:
            with open(progress, "w") as f:
                json.dump(sorted(done), f)

    if failed:
        log.error(f"{len(failed)} metro(s) failed: {failed}")
        raise SystemExit(1)
    log.info("Done.")


if __name__ == "__main__":
    main()
