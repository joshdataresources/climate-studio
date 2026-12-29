# Tasks: remove invented data from Climate Studio

Every figure the live app shows must come from a real, named source, or be labelled
as a model, or not be shown. Work top to bottom. Each item is done only when its
check passes **and** `npm run test:e2e` exits 0 with both dev servers up
(`localhost:8080`, `localhost:5001`). Commit each item on its own.

Rules for every item:
- New assertions go in a test file under `tests/`, written like the existing suites
  (`tests/lib/browser.mjs`, `createReporter`, real app, no mocks), and that file is
  added to the `test:e2e` script in `package.json`.
- If an item needs data that cannot be fetched or computed (Earth Engine down, script
  fails), stop and report it. Do not substitute estimates.
- Where a value has no real source, hide it or show "—" / "No data". Never invent a default.

Source of findings: an audit of the files reachable from `apps/climate-studio/src/main.tsx`
on 2026-12-05. Paths below are relative to `apps/climate-studio/src/` unless they start
with `qgis-processing/`, `scripts/` or `tests/`.

---

## 0. Baseline

- [x] **Green before starting.** Run `npm run test:e2e` on the current tree.
  - Pass: exit 0. If anything fails, record which suites failed at the top of this
    file and stop. Do not start cleanup on a red suite.

## 1. Quick removals (code only, no data reruns)

- [x] **GRACE demo: no mock fallback.** `components/GRACELayerDemo.tsx` imports
  `data/grace-mock-data.json` and swaps it in when the API fails, and its default URL is
  `localhost:8081`. Remove the import and the fallback, call the real groundwater route
  through the Vite `/api` proxy, and show an error state when the call fails. Delete
  `data/grace-mock-data.json` if nothing else imports it.
  - Pass: new `tests/grace-demo.test.mjs`. (a) Load `/grace-demo` normally: a request to
    `/api/climate/groundwater` returns 200 and the page renders its data. (b) Load it with
    `page.route('**/api/climate/groundwater**', r => r.abort())`: the page shows an error
    message and none of the values from the deleted mock file.
  - Pass: `grep -rn "grace-mock-data\|localhost:8081" apps/climate-studio/src/components/GRACELayerDemo.tsx`
    prints nothing.

- [x] **Groundwater panel: no invented defaults.** `components/panels/GroundwaterDetailsPanel.tsx:310`
  and `:324` fall back to `'Low (<1 in/yr)'` and `'Very High (Agriculture)'`. Replace both
  fallbacks with `'—'`. (All 72 aquifers have the field today, so no visible change is
  expected now. This stops the defaults showing for any aquifer added later.)
  - Pass: `grep -n "Low (<1 in/yr)\|Very High (Agriculture)" apps/climate-studio/src/components/panels/GroundwaterDetailsPanel.tsx`
    prints nothing, and the existing suites still pass.

- [x] **Design-system page uses the real projection config.** `GlobalControlsDemo` in
  `DesignSystemPage.tsx` (around lines 768-784) still computes sea level 1→10 ft,
  precipitation 800 mm, drought 1.0, soil moisture 60% and temperature = 14.5 + band.
  Make it read `config/climateProjections.ts` exactly as `ClimateProjectionsWidget` does,
  and drop the precipitation, drought and soil-moisture figures.
  - Pass: new `tests/design-system-sourced.test.mjs`. For (2100, rcp45) and (2100, rcp85),
    the demo's sea-level figure equals the main widget's figure for the same inputs
    (3 ft and 5 ft, the NOAA values in `projections-sourced.test.mjs`).
    The demo widget shows no precipitation, drought or soil-moisture figure, and the page
    offers no "Soil Moisture" metric (the real layer has only Precipitation and Drought Index).

- [x] **Sea-level ramp leftovers.** `utils/metroOutlook.ts` (`estimateSeaLevelFeet`, around
  lines 81-85) and `packages/climate-core/src/config/climateLayers.ts` (around lines 116-123)
  still use a linear 1→10 ft ramp labelled "NOAA intermediate". Replace both with
  `seaLevelRiseFeet` / `noaaInundationFeet` from `config/climateProjections.ts`.
  - Pass: `grep -rn "estimateSeaLevelFeet" apps packages --include=*.ts --include=*.tsx`
    shows no linear formula. `node tests/projections-sourced.test.mjs` passes.
    `npm run build:studio` exits 0.

- [x] **"Actual Temp." uses a cited baseline.** `components/ClimateProjectionsWidget.tsx:34`
  adds an uncited `15.0` °C to an anomaly measured against 1850-1900. Replace it with the
  1850-1900 global mean from a named dataset (for example Berkeley Earth or HadCRUT5), and
  add that dataset to the panel's source line. If you cannot confirm a published value,
  remove the "Actual Temp." tile instead.
  - Pass: extend `tests/projections-sourced.test.mjs`. At (2100, rcp85), the Actual Temp.
    shown equals the shown anomaly plus the cited constant (±0.1 °C), and the source line
    names the dataset. If you removed the tile, assert that "Actual Temp." is absent.

## 2. Labels that overstate the data

- [x] **River Flow layer is not "live".** The `flow_status` and `flow_projections` values in
  `data/rivers-with-projections.json` and `data/enhanced-water-infrastructure.json` come from
  hand-picked decline rates in `scripts/fetch-river-flow-projections.py` (`REGIONAL_DECLINE_RATES`).
  The layer is still labelled "Live River Flow (USGS), real-time" (`climateLayers.ts:140-147`)
  and "Source: Natural Earth / USGS" (`ClimateStudioView.tsx` around line 4543), and the file
  metadata says CMIP6. Relabel the layer as an illustrative scenario model, with a one-line
  caveat naming the method. Correct the metadata `source` fields. Remove the
  `/api/usgs/streamflow` reference, since Flask does not serve it.
  - Pass: new `tests/river-flow-labelled.test.mjs`. With the River Flow layer on, the layer
    card and legend contain no "Live", "real-time" or "CMIP6", and they do contain the
    caveat text. The JSON `source` fields no longer say CMIP6:
    `grep -n CMIP6 apps/climate-studio/src/data/rivers-with-projections.json` prints nothing.

- [x] **Aquifers layer labelled as a model.** The volumes in `data/aquifers.json` are straight-line
  projections with no source, yet the card says "Source: USGS" (`ClimateStudioView.tsx`
  around line 4727) and `formatVolume` shows a stored volume as "gal/yr". Change the source
  line to "Boundaries: USGS. Volumes: illustrative depletion model". Mark the panel's
  "% of 2025 Capacity", Volume and Baseline as modelled. Fix the unit to "gal".
  - Pass: new `tests/aquifers-labelled.test.mjs`. Turn on Aquifers and click a High Plains
    polygon. The panel shows "illustrative" (or "model"), and no volume string ends in
    "gal/yr". The layer card no longer reads exactly "Source: USGS".

- [x] **Factory and data-centre risk figures.** `factories-expanded.json` `environmental_risk`
  has no source for any of its 36 factories. Marker colour uses `overall_risk_score || 5`
  (`ClimateStudioView.tsx` around line 3604). Hide the risk block in
  `FactoryDetailPanel.tsx` (around lines 208-236) and colour markers one neutral colour.
  In `AIDataCenterDetailPanel.tsx` (around line 200), label annual electricity as
  "capacity × 8760 h (assumes full load)" or remove it.
  - Pass: new `tests/facility-panels.test.mjs`. Open a factory panel: no "Risk Score" or
    "2040" projection text. All factory markers share one colour (read the layer paint
    property through the map instance). Open a data-centre panel: the electricity figure
    is absent or carries the "full load" note.

- [x] **No silent scenario substitution.** The metro card maps `rcp26`→`ssp126` and
  `rcp60`→`ssp370` (`ClimateStudioView.tsx` around lines 6683-6690). Neither exists in the
  data, so it silently shows SSP2-4.5. The dashboard builds "RCP 2.6" by scaling with
  `LOW_SCENARIO_WARMING_RATIO` (`utils/metroChartData.ts` around lines 264-298). Show
  "Not available for this scenario" on the card, and either label the dashboard series
  "scaled estimate from SSP2-4.5" or drop it.
  - *Correction found while doing this:* that substitution code computed a value nothing
    read. The card that renders is `MetroMapCard`, which ignores the selected scenario and
    always shows SSP5-8.5 data. So the card now names SSP5-8.5 and flags any other selection.
  - Pass: new `tests/scenario-honesty.test.mjs`. With the scenario set to RCP 2.6, the Phoenix
    metro card names SSP5-8.5 and shows the not-available note. Under RCP 8.5 it shows no note.
    On `/dashboard`, the low option is labelled a scaled estimate, and selecting it shows how
    it was derived.

- [x] **Wet Bulb layer: no invented extent or scenario.** The circle radii (25-156 km,
  `ClimateStudioView.tsx` around lines 3330-3340) come from made-up thresholds, and the layer
  offers a scenario control (`climateLayers.ts` around line 407) although the data is
  SSP5-8.5 only. Use a fixed marker size, encode event count by colour only, remove the
  scenario control, and state "SSP5-8.5" on the card.
  - Pass: new `tests/wet-bulb-layer.test.mjs`. With the layer on, its `circle-radius` paint
    property is a constant. Its card has no scenario selector and contains "SSP5-8.5".

## 3. Data reruns (real computation, needs the Flask/Earth Engine stack)

- [x] **Recompute days-over-95°F baselines for the 34 original metros.**
  `data/expanded_wet_bulb_projections.json` `baseline_1995_2014` holds hand-made values for
  these metros. For example, Miami is 52 and Houston 96, against CMIP6 2025 values of 9 and 66.
  Run `qgis-processing/backfill_wetbulb.py` (it uses `rwb.compute_decade(..., 1995,
  scenario="historical")`) for those metros. Until the rerun is done, hide the "vs 1995"
  delta in `components/MetroMapCard.tsx`.
  - Pass: the script exits 0. For every metro, `baseline_1995_2014.days_over_95F` now comes
    from the script; record the before and after values for Miami and Houston in the
    commit message. New `tests/wetbulb-baseline.test.mjs`: the Miami card's delta equals
    (2025 value − file baseline). No metro card shows a delta beyond ±40 days unless the
    file values give that delta.

- [x] **Days >100°F / >110°F baselines are real or absent.** 51 of 52 metros have no
  `days_over_100` baseline, so `utils/metroChartData.ts` (around lines 335-344 and 567)
  falls back to a 2025 SSP5-8.5 value, to the 95°F threshold, or to 0, and labels the
  result "1995-2014 baseline". Compute a historical decade with
  `regenerate_metro_temps.py` `compute_extra`. Where that cannot be done, show "No baseline".
  - Pass: no code path in `metroChartData.ts` uses a 2025 or 95°F value as a baseline.
    New `tests/heat-days-baseline.test.mjs`: for one metro with a computed baseline the
    caption matches the file, and for one metro without a baseline the dashboard shows
    "No baseline" and draws no dashed baseline line.

- [x] **Regenerate Duluth temperatures.** Duluth's entry in
  `data/metro_temperature_projections.json` (and `qgis-processing/metro_temperature_projections.json`)
  is a latitude-bucket estimate with perfectly linear projections, and it has no
  days-over-100 fields. Rerun `qgis-processing/regenerate_metro_temps.py` (or
  `add_city.py`) for Duluth.
  - Pass: the script exits 0. Duluth's decade-to-decade changes are not all equal.
    `models_used` reflects the models actually used. The days-over-100 fields exist.
    New `tests/duluth-data.test.mjs`: the Duluth metro card shows temperatures equal to
    the new file values.

- [x] **Temperature anomaly layer is a real anomaly.** *(Found while working on
  "Actual Temp.". It was not in the original audit.)* `qgis-processing/services/nasa_ee_climate.py`
  (around line 101) and `services/microclimate_downscaling.py` compute "anomaly" as the
  year's mean daily maximum temperature (`tasmax`, one model) minus a fixed
  `BASELINE_TEMP_C = 14.5`, a global mean. That inflates every warm region by
  many degrees. Compute it per pixel against the same model's `historical`
  1995-2014 `tasmax` mean from `NASA/GDDP-CMIP6`, and state the baseline in the layer's
  description and legend.
  - Pass: new `tests/temperature-anomaly.test.mjs`. Call the tile-URL endpoint for
    anomaly mode, then sample one Earth Engine value (through a small debug or sample
    route, or `ee` in a script) at Phoenix and at Duluth for 2050 SSP2-4.5. Both lie
    between 0 and 5 °C. Before the fix, Phoenix reads above 15 °C. The legend or description
    names "1995-2014". `grep -n "BASELINE_TEMP_C" qgis-processing/services/nasa_ee_climate.py qgis-processing/services/microclimate_downscaling.py`
    shows no subtraction of the constant.

## 4. Close-out

- [x] **Full sweep.** Run `npm run test:e2e` and `npm run build:studio`, and repeat the
  invented-data audit over the files reachable from `main.tsx` (with a subagent).
  - Pass: both commands exit 0. The audit finds none of the items above still live. Any
    new finding is added below as an unchecked item rather than fixed silently.
  - Result (2026-12-05): 21 suites green, build passes. The re-audit confirmed all 14
    items above are gone from live code, and found the new items in section 5.

## 5. Found by the close-out audit

Same rules as above. Each item was checked against the code and data before it was added.

- [x] **Seasonal baselines are latitude buckets.** 46 of 52 metros in
  `data/metro_temperature_projections.json` carry one of three `baseline_1995_2014`
  summer/winter pairs from `qgis-processing/generate_temp_estimates.py` (75/35 ×26,
  85/55 ×14, 68/28 ×6). Four have none. This gives San Francisco a winter Δ of
  +19.8 °F and Los Angeles a summer Δ of −11.5 °F, in `LocationCityMetricsGrid.tsx`
  and the dashed lines on the Summer and Winter charts. It also distorts the RCP 2.6
  scaling. Compute JJA/DJF baselines from the historical runs with `compute_extra`,
  as was done for Duluth.
  - Pass: no two metros share an identical (summer_avg, winter_avg) baseline pair. Every
    metro names the historical source. A dashboard tile for San Francisco shows a winter Δ
    under 8 °F for 2055 SSP2-4.5.

- [x] **Days >100°F chart follows the selected scenario.** `buildDaysOver100Series` and
  `buildMultiCityDaysOver100Series` (`utils/metroChartData.ts`) prefer the SSP5-8.5-only
  wet-bulb file. Houston 2055 under SSP2-4.5 plots 44 days while the tile beside it shows 30.
  Use the temperature file's `days_over_100` for the selected scenario.
  - Pass: for Houston 2055 SSP2-4.5, the chart point equals the tile value. Under SSP5-8.5 the
    chart uses SSP5-8.5 values.

- [x] **One baseline model set.** The baseline `avg_annual` / `avg_summer_max` /
  `avg_winter_min` come from ACCESS-CM2 alone (`services/metro_temperature_projections.py`
  `get_baseline_temperatures`), but the projections average 4 models. Also,
  `avg_summer_max` / `avg_winter_min` are all-year means of daily max/min, mislabelled as
  summer and winter, and they feed `resolveSummerBaseline` / `resolveWinterBaseline`.
  Recompute the baseline with the 4 models and rename the fields. Remove them from the
  seasonal fallback chain, and remove its `?? 0`.
  - Pass: the baseline names its 4 models. No field called `*_summer_*` holds an all-year
    value. `resolveSummerBaseline` has no annual or `0` fallback.

- [x] **River-model citations match the model.** `utils/cityReport.ts:475` and
  `dashboard/ResilienceLeaderboard.tsx:229` cite USGS / Bureau of Reclamation / EPA / CMIP6
  for river flow, and `MetroMapCard.tsx` says "literature-parameterized declines". The data
  says it is an illustrative model. Use the same wording as the River Flow layer.
  - Pass: no live text cites USGS, BuRec, EPA or CMIP6 for river flow. The report, the
    leaderboard and the card say "illustrative river model".

- [x] **Canals & Aqueducts layer (on by default) is labelled as the model.** Canal risk
  colours come from the illustrative river model × 1.5, and missing data becomes
  'natural' / low. The card says "Source: USBR / MWD". Use the river model's label and caveat,
  and show missing data as missing.
  - Pass: the card and legend say "illustrative model". A canal with no projection is
    not coloured low-risk.

- [x] **Dashboard wet-bulb figures say SSP5-8.5.** Peak humidity and wet-bulb events in
  `LocationCompareView.tsx` (where `?? 0` turns missing into "0%"), the Wet Bulb Events
  charts, the bubble chart and the resilience leaderboard are all SSP5-8.5 whatever
  scenario is selected.
  - Pass: each of those titles or sources says SSP5-8.5. Missing values show "—".

- [x] **Sea-level display.** `ClimateProjectionsWidget.tsx:104` prints the raw float
  (for example "~1.2000000000000002ft"), and the widget's "Temp. Anomaly" doesn't say it is
  vs 1850-1900. Round to 0.1 ft and name the baseline.
  - Pass: the widget shows one decimal place across a year sweep, and states "vs 1850–1900".

- [x] **Small mislabels.** Topographic relief says "USGS National Elevation Dataset" (and
  links Copernicus) but uses SRTM `USGS/SRTMGL1_003`. Metro Weather says "NOAA / NASA"
  but is NEX-GDDP-CMIP6 SSP5-8.5, FEMA NRI and utility portfolios. The design-system
  page hard-codes "+4.8°C" (IPCC SSP5-8.5 long-term is 4.4). The factory "Climate Risk
  Low/Medium/High" filter refers to a score that no longer exists. The metro card says
  "vs 1995" instead of "vs 1995–2014".
  - Pass: each corrected string is asserted in one new test, and the factory risk filter is gone.

### 6. Charts page and report (review of 2026-12-05)

- [x] **2095 decade undercount.** The 2095 decade (2095–2104) runs past the end of
  NEX-GDDP-CMIP6 (2100), but day counts are averaged as if 10 years existed, so every
  day-count metric drops ~40% in 2095 (Phoenix days >100°F: 163 in 2085, 99 in 2095).
  Average over the years that exist and recompute the 2095 values from CMIP6.
  - Pass: for every metro, scenario and day-count metric, 2095 is computed over the
    available years (recorded in the file), and the Charts page no longer drops at 2095.

- [x] **Default scenario SSP5-8.5.** (Asked for on 2026-12-05.) The app opened on
  RCP 4.5 while the leaderboard, trajectory, wet-bulb data and report use SSP5-8.5 only.
  - Pass: the map and dashboard open on RCP 8.5 / SSP5-8.5; a scenario in a shared link still wins.

- [x] **One scenario and year for the whole page.** The selector says RCP 4.5, but the
  leaderboard, trajectory and humidity/wet-bulb columns use SSP5-8.5, and the report opens
  at 2025 while the page is set to 2030. Make them follow the selector, or label what
  can't (wet-bulb exists only for SSP5-8.5). Use SSP names throughout.
  - Pass: switching scenario/year changes the leaderboard and report, or each fixed part
    names its scenario; the report opens on the dashboard's scenario and year.

- [x] **Honest axes.** Days Over 100°F goes to −12; several charts start far above zero.
  - Pass: no count axis goes below 0, and the trajectory chart shows the compared cities.

- [x] **Remove repeated charts.** Two aquifer charts of the same model, Precipitation plus a
  Drought Index derived from it, and three wet-bulb views (one all zeros).
  - Pass: one chart per dataset, asserted in a test.

- [x] **Report water wording.** "40% follows river flow. The rest (55% reservoir + 40%
  imported + 5% groundwater)" reads as 140%.
  - Pass: the shares in the sentence sum to 100% of total supply for every metro.

---

### Not in this list (deliberately)

Added after the close-out audit (each needs a product or method decision, not a data fix):
- Water-score health constants (desal 92, recycled 90, `AQUIFER_HEALTH`, `SOURCE_DEFAULT`)
  and data-centre impact thresholds and `grid_strain`.
- "Actual temperature" map mode adds nighttime surface UHI to daytime max air temperature.
- Single-year, single-model precipitation and temperature values shown as decade values.
  This needs multi-year windows, which is a change of method.
- `noaaInundationFeet` clamps 2025 to a 1 ft layer, and global-mean rise drives local
  inundation layers.
- The stale `qgis-processing/metro_temperature_projections.json` served by an uncalled route.

- Drought index: three different arbitrary formulas
  (`useDashboardPrecipitationCharts.ts`, `services/precipitation_drought.py`). The UI
  already says it is derived from precipitation. Unifying them is a design decision.
- Wildfire uses FEMA's exposure-driven risk percentile rather than the loss rate.
- Heat score: checked 2026-12-20, no change. An earlier note here said it counts only
  humid heat; that was wrong. Half is peak wet-bulb, half is days with a high above 95°F,
  and Phoenix scores worst of the 52 metros in 2025 and 2055. Days over 100°F correlate 0.94 with
  days over 95°F, so adding them would mostly count the same heat twice.
- Resilience-score heuristics (`utils/resilienceScore.ts`, `utils/cityReport.ts`): these
  are documented weighting constants rather than fake measurements. They need a product
  call before changing.
- Topographic relief reports `success: true` with source "Simulated" when Earth Engine is
  down (`qgis-processing/services/topographic_relief.py`). No fake pixels are drawn, and
  it cannot be tested end to end without taking Earth Engine down.
- Dead files and Flask routes the frontend never calls (simulated sea-level, humidity and
  urban-expansion paths; `DeckGLMap`, `MegaregionLayer` and others). Delete them in a
  separate cleanup, not one figure at a time.
