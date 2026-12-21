#!/usr/bin/env python3
"""
Build apps/climate-studio/src/data/ai-datacenters.json: US sites from Epoch AI's
"AI data centers" database (CC BY), https://epoch.ai/data/data-centers-documentation

- Figures are the latest record dated on or before the build date. Later records are
  Epoch AI's projections and are used only for the planned_* and first_power fields.
- "Power (MW)" is whole-site power, including cooling. Epoch also lists IT power.
- Epoch publishes addresses, not coordinates: those come from ai-datacenter-locations.json.
  The build stops if a US site is missing from it.

Usage: python3 scripts/build-ai-datacenters.py
"""
import csv
import io
import json
import re
import urllib.request
from datetime import date
from pathlib import Path

BASE = 'https://epoch.ai/data/data_centers/'
HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'apps/climate-studio/src/data/ai-datacenters.json'
TODAY = date.today().isoformat()


def fetch(name):
    with urllib.request.urlopen(BASE + name, timeout=60) as r:
        return list(csv.DictReader(io.StringIO(r.read().decode('utf-8-sig'))))


def num(text):
    return float(text) if text else None


def tagged(text):
    """'Oracle #confident, Meta #likely' -> [{name, confidence}]"""
    found = []
    for part in filter(None, (p.strip() for p in text.split(','))):
        name, _, tag = part.partition('#')
        found.append({'name': name.strip(), 'confidence': tag.strip() or None})
    return found


def plain(markdown):
    text = re.sub(r'\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)', r'\1', markdown)
    return re.sub(r'\s+', ' ', text).strip()


sites = [s for s in fetch('data_centers.csv') if s['Country'] == 'United States']
timelines = fetch('data_center_timelines.csv')
places = json.loads((HERE / 'ai-datacenter-locations.json').read_text())['sites']
missing = [s['Name'] for s in sites if s['Name'] not in places]
if missing:
    raise SystemExit(f'Add coordinates to ai-datacenter-locations.json for: {missing}')

out = []
for s in sites:
    rows = sorted((t for t in timelines if t['Data center'] == s['Name']), key=lambda t: t['Date'])
    now = [t for t in rows if t['Date'] <= TODAY][-1]
    later = [t for t in rows if t['Date'] > TODAY]
    power = num(now['Power (MW)'])
    final = max(later, key=lambda t: num(t['Power (MW)'])) if later else None
    grows = final and num(final['Power (MW)']) > power
    started = next((t for t in rows if re.search(r'land clear|foundation|under construction', t['Construction status'], re.I)), None)
    powered = next((t for t in rows if num(t['Power (MW)']) > 0), None)
    if started and powered and started['Date'] > powered['Date']:
        started = None  # Work on a later building, not the site's start.
    operating = power > 0
    headline = now if operating else final
    owners = tagged(s['Owner'])
    place = places[s['Name']]
    out.append({
        'id': re.sub(r'[^a-z0-9]+', '-', s['Name'].lower()).strip('-'),
        'name': s['Name'],
        'company': ', '.join(o['name'] for o in owners) or None,
        'owners': owners,
        'users': tagged(s['Users']),
        'location': {
            'address': ' '.join(s['Address'].split()) or None,
            'city': place['city'],
            'state': place['state'],
            'coordinates': {'lat': place['lat'], 'lon': place['lon']},
            'approximate': place['approximate'],
        },
        'status': 'operational' if operating else 'under_construction',
        'as_of': now['Date'],
        # Running today, or planned if nothing is running yet.
        'power_capacity_mw': round(num(headline['Power (MW)'])),
        'planned_power_mw': round(num(final['Power (MW)'])) if grows else None,
        'planned_date': final['Date'] if grows else None,
        'capital_cost_usd': round(num(headline['Total capital cost (2025 USD billions)']) * 1e9),
        'h100_equivalents': round(num(headline['H100 equivalents'])) if headline['H100 equivalents'] else None,
        'buildings_operating': int(float(now['Buildings operational'])) if now['Buildings operational'] else None,
        'water_use_mgd': num(now['Water use (MGD)']) if operating else None,
        'chip_types': [c.strip() for c in (s['Current chip types'] or s['All chip types']).split(',') if c.strip()],
        'construction_start': started['Date'] if started else None,
        'first_power': powered['Date'] if powered else None,
        'note': plain(now['Construction status']),
        'sources': [{'title': t.strip(), 'url': u} for t, u in re.findall(r'\[([^\]]+)\]\((https?://[^\s]+?)\)(?=[\s,.;)]|$)', s['Selected Sources'])],
    })

out.sort(key=lambda d: -d['power_capacity_mw'])
operating = [d for d in out if d['status'] == 'operational']
OUT.write_text(json.dumps({
    'metadata': {
        'source': 'Epoch AI, "AI data centers"',
        'source_url': 'https://epoch.ai/data/data-centers-documentation',
        'license': 'Creative Commons Attribution (CC BY)',
        'changes': 'US sites only; one record per site; coordinates added',
        'coordinates': '© OpenStreetMap contributors (ODbL), US Census geocoder, Epoch AI links',
        'retrieved': TODAY,
        'total_datacenters': len(out),
        'operating': len(operating),
        'operating_power_mw': sum(d['power_capacity_mw'] for d in operating),
    },
    'datacenters': out,
}, indent=2, ensure_ascii=False) + '\n')
print(f'{len(out)} US sites, {len(operating)} operating')
