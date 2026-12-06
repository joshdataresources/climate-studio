#!/usr/bin/env python3
"""
backfill_2095_heat_days.py: fix the 2095 day counts in metro_temperature_projections.json.

NEX-GDDP-CMIP6 daily data ends in 2100, so the "2095 decade" is 2095-2100 (6 years).
The scripts that filled days_over_100 / days_over_110 divided the decade's total by 10,
which undercounted 2095 by about 40% (Phoenix SSP5-8.5: 163 days in 2085, 99 in 2095).

For every metro and scenario this recomputes the 2095 days_over_100 / days_over_110
with regenerate_metro_temps.compute_extra (now divided by the real year count) and
records day_count_years = 6 on the row. Other fields are left unchanged: they are
means, which the short decade does not bias. Resumable.

  python backfill_2095_heat_days.py --dry-run --only Phoenix
  python backfill_2095_heat_days.py
"""

import os
import json
import argparse
import logging

import ee

from regenerate_metro_temps import compute_extra, DATA_END_YEAR

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
log = logging.getLogger("2095-heat-days")

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPS = os.path.join(HERE, "..", "apps", "climate-studio", "src", "data", "metro_temperature_projections.json")
PROGRESS = os.path.join(HERE, "heat_days_2095_progress.json")
EE_PROJECT = os.getenv("EARTHENGINE_PROJECT", "josh-geo-the-second")
DECADE = 2095
NYEARS = DATA_END_YEAR - DECADE + 1
FIELDS = ("days_over_100", "days_over_110")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", default=None)
    args = ap.parse_args()

    ee.Initialize(project=EE_PROJECT)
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
        results = {}
        for scenario, decades in m.get("projections", {}).items():
            if str(DECADE) not in decades:
                continue
            extra = compute_extra(m["lat"], m["lon"], scenario, DECADE)
            if not all(f in extra for f in FIELDS):
                log.error(f"[{i}/{len(names)}] {name} {scenario}: FAILED (missing {FIELDS})")
                failed.append(f"{name}/{scenario}")
                results = None
                break
            old = decades[str(DECADE)]
            log.info(f"[{i}/{len(names)}] {name} {scenario}: "
                     + ", ".join(f"{f} {old.get(f)} -> {extra[f]}" for f in FIELDS))
            results[scenario] = {f: extra[f] for f in FIELDS}
        if results is None or args.dry_run:
            continue
        data = json.load(open(TEMPS))
        for scenario, vals in results.items():
            row = data[name]["projections"][scenario][str(DECADE)]
            row.update(vals)
            row["day_count_years"] = NYEARS
        with open(TEMPS, "w") as f:
            json.dump(data, f, indent=2)
        done.add(name)
        if not args.only:
            with open(PROGRESS, "w") as f:
                json.dump(sorted(done), f)

    if failed:
        log.error(f"{len(failed)} failed: {failed}")
        raise SystemExit(1)
    log.info("Done.")


if __name__ == "__main__":
    main()
