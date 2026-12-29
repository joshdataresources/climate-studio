#!/usr/bin/env python3
"""
Build apps/climate-studio/src/data/datacenter-power.json: how each AI data centre is powered.

Two separate things, never merged:
- region: the generation mix of the EPA eGRID subregion the site sits in. An average for
  the whole region, not the site's own supply.
- site: what a published source says about that site (datacenter-power-sources.json).

A plant's whole output counts under its primary fuel, which is how eGRID labels plants, so
shares differ slightly from EPA's own subregion table.

Run after build-ai-datacenters.py. Usage: python3 scripts/build-datacenter-power.py
"""
import collections
import json
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

EPA = 'https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/'
HERE = Path(__file__).resolve().parent
DATA = HERE.parent / 'apps/climate-studio/src/data'

GROUPS = {
    'GAS': 'gas', 'COAL': 'coal', 'OIL': 'other_fossil', 'OFSL': 'other_fossil',
    'HYDRO': 'hydro', 'NUCLEAR': 'nuclear', 'WIND': 'wind_solar', 'SOLAR': 'wind_solar',
    'BIOMASS': 'other', 'GEOTHERMAL': 'other', 'OTHF': 'other',
}
# EPA's subregion names.
NAMES = {
    'AZNM': 'WECC Southwest', 'ERCT': 'ERCOT (Texas)', 'MROW': 'MRO West (Upper Midwest)',
    'NWPP': 'WECC Northwest', 'NYUP': 'NPCC Upstate New York', 'RFCE': 'RFC East (Mid-Atlantic)',
    'RFCM': 'RFC Michigan', 'RFCW': 'RFC West (Ohio Valley)', 'RMPA': 'WECC Rockies',
    'SPNO': 'SPP North (Kansas, Missouri)', 'SPSO': 'SPP South (Oklahoma)',
    'SRMV': 'SERC Mississippi Valley', 'SRSO': 'SERC South (Georgia, Alabama)',
    'SRTV': 'SERC Tennessee Valley', 'SRVC': 'SERC Virginia/Carolina',
}
# eGRID does not name rivers. These are the dams the build can list, by eGRID plant name.
RIVERS = {
    'Grand Coulee': 'Columbia', 'Chief Joseph': 'Columbia', 'John Day': 'Columbia',
    'Robert Moses Niagara': 'Niagara', 'Robert Moses Power Dam': 'St. Lawrence',
    'Hoover Dam': 'Colorado', 'Davis Dam': 'Colorado', 'Parker Dam': 'Colorado',
    'Glen Canyon Dam': 'Colorado', 'Yellowtail': 'Bighorn', 'Flaming Gorge': 'Green',
    'Garrison': 'Missouri', 'Oahe': 'Missouri', 'Fort Randall': 'Missouri',
    'Wilson Dam': 'Tennessee', 'Kentucky Dam': 'Tennessee', 'Pickwick Landing Dam': 'Tennessee',
    'Bull Shoals': 'White', 'Table Rock': 'White', 'Dardanelle': 'Arkansas',
    'Walter Bouldin Dam': 'Coosa', 'Lay Dam': 'Coosa', 'Walter F George': 'Chattahoochee',
}
MIN_HYDRO_PCT = 2  # Below this, naming dams would overstate them.
MIN_DAM_SHARE = 0.05  # Of the region's hydro.


def query(layer, **params):
    params['f'] = 'json'
    with urllib.request.urlopen(f'{EPA}{layer}/FeatureServer/0/query?{urllib.parse.urlencode(params)}', timeout=60) as r:
        body = json.load(r)
    if 'error' in body:
        raise SystemExit(f'{layer}: {body["error"]}')
    return body


def generation(plant):
    try:
        return float(str(plant['Plant_annual_net_generation__MW']).replace(',', ''))
    except ValueError:
        return 0.0  # eGRID leaves it blank for plants that reported none.


FIELDS = 'Data_Year,Plant_name,eGRID_subregion_acronym,Plant_primary_fuel_category,Plant_annual_net_generation__MW'
total = query('eGRID_most_recent', where='1=1', returnCountOnly='true')['count']
with ThreadPoolExecutor(4) as pool:
    pages = pool.map(lambda offset: query(
        'eGRID_most_recent', where='1=1', outFields=FIELDS, returnGeometry='false',
        orderByFields='ObjectId', resultOffset=offset, resultRecordCount=1000), range(0, total, 1000))
    plants = [f['attributes'] for page in pages for f in page['features']]
if len(plants) != total:
    raise SystemExit(f'Expected {total} plants, got {len(plants)}')

sites = json.loads((DATA / 'ai-datacenters.json').read_text())['datacenters']


def subregion(site):
    at = site['location']['coordinates']
    found = query('eGRID2023_Subregions', geometry=f"{at['lon']},{at['lat']}", geometryType='esriGeometryPoint',
                  inSR=4326, spatialRel='esriSpatialRelIntersects', outFields='Subregion', returnGeometry='false')['features']
    if len(found) != 1:
        raise SystemExit(f"{site['name']}: {len(found)} eGRID subregions")
    return found[0]['attributes']['Subregion']


with ThreadPoolExecutor(4) as pool:
    codes = dict(zip((s['id'] for s in sites), pool.map(subregion, sites)))

regions = {}
for code in sorted(set(codes.values())):
    here = [p for p in plants if p['eGRID_subregion_acronym'] == code]
    mwh = collections.Counter()
    dams = collections.Counter()
    for p in here:
        mwh[GROUPS.get(p['Plant_primary_fuel_category'], 'other')] += generation(p)
        if p['Plant_primary_fuel_category'] == 'HYDRO':
            dams[p['Plant_name'].replace(' (AZ)', '').replace(' (NV)', '')] += generation(p)  # Hoover is listed twice.
    # Pumped storage uses more than it makes, so a region's hydro can be below zero.
    mwh = {k: max(0.0, v) for k, v in mwh.items()}
    whole = sum(mwh.values())
    mix = {g: round(100 * mwh.get(g, 0) / whole, 1) for g in dict.fromkeys(GROUPS.values())}
    regions[code] = {
        'name': NAMES[code],
        'mix_pct': mix,
        'largest_dams': [{'name': n.removesuffix(' Dam'), 'river': RIVERS[n]} for n, made in dams.most_common(3)
                         if made >= MIN_DAM_SHARE * sum(dams.values())]
        if mix['hydro'] >= MIN_HYDRO_PCT else [],
    }

own = json.loads((HERE / 'datacenter-power-sources.json').read_text())['sites']
unknown = set(own) - set(codes)
if unknown:
    raise SystemExit(f'datacenter-power-sources.json names sites that do not exist: {unknown}')

(DATA / 'datacenter-power.json').write_text(json.dumps({
    'metadata': {
        'source': 'US EPA eGRID',
        'source_url': 'https://www.epa.gov/egrid',
        'data_year': plants[0]['Data_Year'],
    },
    'regions': regions,
    'sites': {i: {'region': c, 'own': own.get(i)} for i, c in codes.items()},
}, indent=2, ensure_ascii=False) + '\n')
print(f'{len(codes)} sites, {len(regions)} regions, {len(own)} with their own source')
