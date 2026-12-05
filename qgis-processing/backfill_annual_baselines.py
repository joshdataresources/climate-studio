#!/usr/bin/env python3
"""
backfill_annual_baselines.py: give metro_temperature_projections.json one
consistent set of models.

The 1995-2014 all-year baseline (avg_annual and the mean daily max / min) came
from ACCESS-CM2 alone, while every projection averages 4 models, so each
"temperature anomaly" mixed real warming with the difference between models. The
max / min fields were also named avg_summer_max / avg_winter_min although they are
all-year means.

For every metro this:
  - recomputes the baseline with MetroTemperatureService.get_baseline_temperatures
    (the same 4 models and method as the projections, historical runs, mean of
    1995-2004 and 2005-2014) into avg_annual / avg_annual_tmax / avg_annual_tmin,
  - removes avg_summer_max / avg_winter_min,
  - renames the projections' summer_max / winter_min to annual_tmax / annual_tmin
    (same values; only the name was wrong).
A metro whose baseline cannot be computed with all 4 models is reported and left
unchanged. Resumable.

  python backfill_annual_baselines.py --dry-run --only Phoenix
  python backfill_annual_baselines.py
"""

import os
import sys
import json
import argparse
import logging

import ee

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "services"))
from metro_temperature_projections import MetroTemperatureService  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
log = logging.getLogger("annual-baselines")

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPS = os.path.join(HERE, "..", "apps", "climate-studio", "src", "data", "metro_temperature_projections.json")
PROGRESS = os.path.join(HERE, "annual_baselines_progress.json")
EE_PROJECT = os.getenv("EARTHENGINE_PROJECT", "josh-geo-the-second")
SOURCE = ("NASA NEX-GDDP-CMIP6 historical, mean of 1995-2004 and 2005-2014, "
          "4-model mean (ACCESS-CM2, CMCC-ESM2, MIROC6, MRI-ESM2-0), 50 km radius")
RENAMES = {"summer_max": "annual_tmax", "winter_min": "annual_tmin"}


def rename_projection_fields(entry):
    for decades in entry.get("projections", {}).values():
        for row in decades.values():
            for old, new in RENAMES.items():
                if old in row:
                    row[new] = row.pop(old)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", default=None)
    args = ap.parse_args()

    ee.Initialize(project=EE_PROJECT)
    service = MetroTemperatureService(ee_project=EE_PROJECT)
    data = json.load(open(TEMPS))
    done = set()
    if os.path.exists(PROGRESS) and not args.dry_run and not args.only:
        done = set(json.load(open(PROGRESS)))

    names = [args.only] if args.only else list(data.keys())
    failed = []
    for i, name in enumerate(names, 1):
        if name in done:
            continue
        m = data[name]
        old = m.get("baseline_1995_2014", {})
        new = service.get_baseline_temperatures(m["lat"], m["lon"])
        if not new:
            log.error(f"[{i}/{len(names)}] {name}: FAILED (incomplete 4-model historical baseline)")
            failed.append(name)
            continue
        log.info(f"[{i}/{len(names)}] {name}: avg_annual {old.get('avg_annual')} -> {new['avg_annual']}, "
                 f"tmax {old.get('avg_summer_max', old.get('avg_annual_tmax'))} -> {new['avg_annual_tmax']}, "
                 f"tmin {old.get('avg_winter_min', old.get('avg_annual_tmin'))} -> {new['avg_annual_tmin']}")
        if args.dry_run:
            continue
        data = json.load(open(TEMPS))
        entry = data[name]
        base = entry.setdefault("baseline_1995_2014", {})
        base.pop("avg_summer_max", None)
        base.pop("avg_winter_min", None)
        base.update(new)
        entry["annual_baseline_source"] = SOURCE
        rename_projection_fields(entry)
        with open(TEMPS, "w") as f:
            json.dump(data, f, indent=2)
        done.add(name)
        if not args.only:
            with open(PROGRESS, "w") as f:
                json.dump(sorted(done), f)

    if failed:
        log.error(f"{len(failed)} metro(s) failed: {failed}")
        raise SystemExit(1)
    log.info("Done.")


if __name__ == "__main__":
    main()
