"""Project only explicitly listed, normalized PST-3D public artifacts.
Run against a directory of the pinned normalized JSON files, never its raw tree.
Every stored value identifies its source field; missing fields are not filled.
"""
import collections
import hashlib
import json
import pathlib
import sys

DEFAULT_PST_NORMALIZED = pathlib.Path(r'D:\CodeH\PST-3D\data\normalized')
DEFAULT_OUT = pathlib.Path(__file__).resolve().parents[1] / 'src' / 'engineering' / 'uxml' / 'catalogue' / 'published.json'

root = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PST_NORMALIZED
out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUT
revision = '454dfc8c3337a67bfdd2bebd803efef75b86fcf8'

rows = []
hashes = {}
seen_ids = set()
rejected_internal_duplicates = set()
rtj_ring_map = collections.defaultdict(set)


def load(file):
  p = root / (file + '.json')
  hashes[file] = hashlib.sha256(p.read_bytes()).hexdigest()
  data = json.loads(p.read_text(encoding='utf-8'))['rows']
  seen_in_file = collections.Counter(r.get('id') for r in data if r.get('dataStatus') == 'READY' and r.get('id'))
  for k, cnt in seen_in_file.items():
    if cnt > 1:
      rejected_internal_duplicates.add(k)
  return data


def pick(r, group, *keys):
  vb = r.get('valueBasis') if isinstance(r.get('valueBasis'), dict) else None
  for k in keys:
    x = r.get(group, {}).get(k) if group else r.get(k)
    if isinstance(x, dict):
      if x.get('basis') != 'SOURCE_VALUE':
        continue
      v = x.get('value')
    else:
      if group:
        continue
      if vb is not None:
        if k in vb and vb.get(k) != 'SOURCE_VALUE':
          continue
        if k not in vb and r.get('dataStatus') != 'READY':
          continue
      elif r.get('dataStatus') != 'READY':
        continue
      v = x
    if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
      return [v, (group + '.' if group else '') + k]
  return None


def norm_class(v):
  s = str(v or '').strip()
  if not s:
    return ''
  return s[2:] if s.upper().startswith('CL') else s


def add(r, file, kind, nps, schedule='', branch='', branch_schedule='', fields=None, note='', meta_extra=None):
  fields = fields or {}
  meta_extra = meta_extra or {}
  rid = r.get('id')
  if r.get('dataStatus') != 'READY' or not rid or not nps:
    return
  if rid in rejected_internal_duplicates or rid in seen_ids:
    return
  prov = r.get('provenance', {})
  source = r.get('source') or prov.get('source')
  rev = r.get('datasetVersion') or prov.get('datasetVersion')
  loc = r.get('sourceRowNumber') or r.get('sourceRow') or prov.get('sourceRowNumber') or prov.get('sourceRow')
  if not source or not rev or not loc:
    return
  values = {k: v for k, v in fields.items() if v is not None}
  seen_ids.add(rid)
  subtype = str(meta_extra.get('subtype') or r.get('subtype') or r.get('valveType') or r.get('reducerType') or r.get('oletType') or '').strip()
  end_type = str(meta_extra.get('endType') or r.get('endType') or '').strip()
  class_rating = str(meta_extra.get('classRating') or norm_class(r.get('classRating')) or '').strip()
  facing = str(meta_extra.get('facing') or r.get('facing') or '').strip()
  ring_no = str(meta_extra.get('ringNo') or r.get('ringNo') or '').strip()
  variant = ' · '.join(
      str(x) for x in [
          subtype,
          end_type,
          ('CL' + class_rating if class_rating else ''),
          facing if facing and facing != 'NA' else '',
          ('Ring ' + ring_no if ring_no else ''),
      ] if x
  )
  rows.append(dict(
      id=rid,
      kind=kind,
      nps=str(nps),
      schedule=str(schedule or ''),
      branchNps=str(branch or ''),
      branchSchedule=str(branch_schedule or ''),
      variant=variant,
      file='data/normalized/' + file + '.json',
      source=source,
      sourceRow=loc,
      version=rev,
      standard=r.get('standard') or prov.get('standard') or 'Source catalogue',
      fields=values,
      note=note,
      classRating=class_rating,
      facing=facing,
      subtype=subtype,
      endType=end_type,
      ringNo=ring_no,
  ))


# 1. Pipes (consolidated master first, then expansion/wave fallbacks)
for fn in ['pipes', 'pipes-expanded', 'pipes-sch80-wave2', 'pipes-sch80-wave3', 'pipes-sch80-wave4']:
  for r in load(fn):
    if r.get('unitSystem') != 'METRIC':
      continue
    fields = {k: pick(r, '', v) for k, v in [('odMm', 'odMm'), ('wallMm', 'wallMm'), ('weightKgPerM', 'weightKgPerM')]}
    if not fields['odMm'] or not fields['wallMm'] or not r.get('dn'):
      continue
    if fields['odMm'][0] <= 2 * fields['wallMm'][0]:
      continue
    fields['nominalBoreMm'] = [r['dn'], 'dn']
    add(r, fn, 'PIPE', r['nps'], r.get('schedule'), fields=fields,
        note='Nominal pipe dimensions; mass per metre is reference only; material/operating properties remain explicit.')

# 2. Butt-weld & forged fittings (elbows, tees, crosses, couplings, caps)
for fn in ['fittings', 'fittings-forged-expanded']:
  for r in load(fn):
    if r.get('unitSystem') != 'METRIC':
      continue
    st = r.get('subtype', '')
    nps = r.get('nps', '')
    sch = r.get('schedule', '')
    mass = pick(r, 'weights', 'weightKg')
    class_hint = sch if str(r.get('endType', '')).upper() in ('THREADED', 'SOCKET_WELD') else ''
    if st in ('ELBOW_90', 'ELBOW_45'):
      angle = pick(r, 'dimensions', 'angleDeg') or ([90 if st == 'ELBOW_90' else 45, 'subtype'])
      cut = pick(r, 'dimensions', 'centerToEndMm')
      if angle and cut:
        add(r, fn, 'ELBOW', nps, sch,
            fields={'angleDeg': angle, 'tangentMm': cut, 'dryMassKg': mass},
            note='Radius derived from exact center-to-end / tan(angle/2); nominal mass reference only for elbow solver.',
            meta_extra={'classRating': class_hint})
    elif st == 'CAP':
      length = pick(r, 'dimensions', 'overCapMm', 'centerToEndMm')
      if length:
        add(r, fn, 'CAP', nps, sch,
            fields={'overallLengthMm': length, 'bodyOdMm': pick(r, 'dimensions', 'odMm'), 'dryMassKg': mass},
            note='Terminal single-port cap; axial crown geometry only. No structural stiffness inferred.',
            meta_extra={'classRating': class_hint})
    elif st in ('TEE_STRAIGHT', 'TEE_REDUCING'):
      a, b = (nps.split('x') if 'x' in nps else (nps, nps))
      run = pick(r, 'dimensions', 'centerToEndMm')
      branch = pick(r, 'dimensions', 'branchCenterToEndMm') or (run if st == 'TEE_STRAIGHT' else None)
      if run and branch:
        add(r, fn, 'TEE', a, sch, b, sch,
            {'runCenterMm': run, 'branchCenterMm': branch, 'dryMassKg': mass},
            meta_extra={'classRating': class_hint})
    elif st == 'CROSS':
      run = pick(r, 'dimensions', 'centerToEndMm')
      branch = pick(r, 'dimensions', 'branchCenterToEndMm') or run
      if run and branch:
        add(r, fn, 'CROSS', nps, sch, nps, sch,
            {'runCenterMm': run, 'branchCenterMm': branch, 'bodyOdMm': pick(r, 'dimensions', 'odMm'), 'dryMassKg': mass},
            note='Geometry-only 4-port cross fitting; center-to-end dimensions preserved, stiffness/SIF not inferred.',
            meta_extra={'classRating': class_hint})
    elif st in ('COUPLING', 'HALF_COUPLING'):
      length = pick(r, 'dimensions', 'centerToEndMm')
      if length:
        add(r, fn, 'COUPLING', nps, sch,
            fields={'overallLengthMm': length, 'bodyOdMm': pick(r, 'dimensions', 'odMm'), 'dryMassKg': mass},
            note='Forged coupling / half-coupling nominal length and OD; stiffness not qualified.',
            meta_extra={'classRating': class_hint})

# 3. Reducers (master + waves; skip explicit UNKNOWN reducerType)
for fn in ['reducers', 'reducers-expanded', 'reducers-sch80-wave2', 'reducers-sch80-wave1']:
  for r in load(fn):
    rt = r.get('reducerType')
    if rt not in ('CONCENTRIC', 'ECCENTRIC'):
      continue
    length = pick(r, 'dimensions', 'overallLengthMm')
    if length:
      add(r, fn, 'REDUCER' if rt == 'CONCENTRIC' else 'ECCENTRIC_REDUCER',
          r.get('largeNps'), r.get('largeSchedule'), r.get('smallNps'), r.get('smallSchedule'),
          {('lengthMm' if rt == 'CONCENTRIC' else 'axialLengthMm'): length, 'dryMassKg': pick(r, 'weights', 'weightKg')},
          note='' if rt == 'CONCENTRIC' else 'Exact source axial length; lateral offset and actual parallel run geometry require explicit authoring. Geometry-only, not qualified modal stiffness.')

# 4. Flanges (ASME B16.5 WN / BLIND / SO + B16.47 large series + CL400..CL2500 + RTJ)
for fn in [
    'flanges', 'flanges-expanded', 'flanges-cl400-expanded',
    'flanges-cl600-wave2', 'flanges-cl600-wave3', 'flanges-cl900-expanded',
    'flanges-cl1500-expanded', 'flanges-cl2500-expanded', 'flanges-rtj-expanded',
    'flanges-large-expanded',
]:
  for r in load(fn):
    if r.get('unitSystem') != 'METRIC':
      continue
    if r.get('ringNo') and r.get('nps') and r.get('classRating'):
      ring = str(r['ringNo']).strip()
      ring_key = ring if ring.upper().startswith('R') else 'R-' + ring
      rtj_ring_map[ring_key].add((str(r['nps']), norm_class(r['classRating'])))
    st = r.get('subtype')
    if st == 'BLIND':
      length = pick(r, '', 'blindThicknessMm')
      if length:
        add(r, fn, 'BLIND_FLANGE', r.get('nps'),
            fields={
                'overallLengthMm': length,
                'flangeOdMm': pick(r, '', 'flangeOdMm'),
                'flangeBoltCircleMm': pick(r, '', 'pcdMm'),
                'flangeBoltCount': pick(r, '', 'boltCount'),
                'dryMassKg': pick(r, '', 'weightKg'),
            },
            note='Terminal blind flange body thickness; bolt-hole diameter and gasket compression not inferred.')
    elif st == 'WN':
      length = pick(r, '', 'wnLengthMm')
      if length:
        add(r, fn, 'FLANGE', r.get('nps'),
            fields={
                **{k: pick(r, '', v) for k, v in [
                    ('flangeOdMm', 'flangeOdMm'),
                    ('flangeThicknessMm', 'flangeThicknessMm'),
                    ('flangeHubBaseOdMm', 'hubXMm'),
                    ('flangeHubEndOdMm', 'weldDiaMm'),
                    ('flangeBoltCircleMm', 'pcdMm'),
                    ('flangeBoltCount', 'boltCount'),
                    ('dryMassKg', 'weightKg'),
                ]},
                'lengthMm': length,
            },
            note='Exact WN flange overall length; bore and bolt-hole dimensions not inferred from bolt size.')
    elif st == 'SO':
      thk = pick(r, '', 'flangeThicknessMm')
      if thk:
        add(r, fn, 'FLANGE', r.get('nps'),
            fields={
                'flangeOdMm': pick(r, '', 'flangeOdMm'),
                'flangeThicknessMm': thk,
                'flangeBoreMm': pick(r, '', 'soBoreMm'),
                'flangeHubBaseOdMm': pick(r, '', 'hubXMm'),
                'flangeBoltCircleMm': pick(r, '', 'pcdMm'),
                'flangeBoltCount': pick(r, '', 'boltCount'),
                'dryMassKg': pick(r, '', 'weightKg'),
            },
            note='Exact slip-on flange thickness, bore and bolt circle; pipe-overlap axial length not inferred.')

# 5. Valves (Flanged RF/RTJ + Wafer + Butterfly Lug)
for fn in ['valves', 'valves-control-expanded', 'valves-expanded', 'valves-globe-expanded', 'valves-wafer-expanded', 'valves-specialty-expanded']:
  for r in load(fn):
    facing = r.get('facing')
    end_type = r.get('endType')
    if end_type == 'FLANGED' and facing == 'RF':
      length = pick(r, 'dimensions', 'faceToFaceRfMm', 'faceToFaceMm')
      mass = pick(r, 'weights', 'rfRtjKg', 'weightKg')
    elif end_type == 'FLANGED' and facing == 'RTJ':
      length = pick(r, 'dimensions', 'faceToFaceRtjMm')
      mass = pick(r, 'weights', 'rfRtjKg', 'weightKg')
    elif end_type == 'WAFER' and facing == 'NA':
      length = pick(r, 'dimensions', 'faceToFaceMm')
      mass = pick(r, 'weights', 'waferKg', 'weightKg')
    elif end_type == 'LUG' and facing == 'RF':
      length = pick(r, 'dimensions', 'faceToFaceMm')
      mass = pick(r, 'weights', 'waferKg', 'weightKg')
    else:
      continue
    if length:
      add(r, fn, 'VALVE', r.get('nps'),
          fields={
              'faceToFaceMm': length,
              'valveOverallHeightMm': pick(r, 'dimensions', 'overallHeightMm', 'heightMm'),
              'valveHandwheelDiaMm': pick(r, 'dimensions', 'handwheelDiaMm'),
              'dryMassKg': mass,
          },
          note='Catalogue face-to-face and approximate source mass; actual pressure rating and installed mass require review.')

# 6. Olets (Weldolet, Sockolet, Thredolet, Elbolet)
for fn in ['olets-weldolet', 'olets-sockolet', 'olets-thredolet', 'olets-elbolet']:
  for r in load(fn):
    length = pick(r, 'dimensions', 'heightAMm')
    rating = str(r.get('scheduleOrRating', '')).removeprefix('SCH')
    if length:
      add(r, fn, 'OLET', r.get('nps'), rating,
          fields={
              'oletHeightMm': length,
              'oletOdMm': pick(r, 'dimensions', 'odMm'),
              'oletHoleMm': pick(r, 'dimensions', 'holeMm'),
              'dryMassKg': pick(r, 'weights', 'weightKg'),
          },
          note='Branch NPS and weight only; exact host OD/station and actual host-fitting compatibility require review.')

# 7. Gaskets (gaskets-expanded READY: SPIRAL_WOUND, FLAT_RING, RTJ)
gaskets_legacy = load('gaskets')
for r in load('gaskets-expanded'):
  st = r.get('subtype', '')
  if st == 'RTJ':
    thk = pick(r, 'dimensions', 'thicknessMm')
    pitch = pick(r, 'dimensions', 'pitchDiaMm')
    width = pick(r, 'dimensions', 'widthMm')
    od = pick(r, 'dimensions', 'outerDiaMm')
    bore = pick(r, 'dimensions', 'innerDiaMm')
    if thk and (pitch or (od and bore)):
      ring_no = str(r.get('ringNo') or r.get('nps') or '')
      add(r, 'gaskets-expanded', 'GASKET', r.get('nps'),
          fields={
              'gasketThicknessMm': thk,
              'gasketPitchDiaMm': pitch,
              'gasketWidthMm': width,
              'gasketOdMm': od,
              'gasketBoreMm': bore,
              'dryMassKg': pick(r, 'weights', 'weightKg'),
          },
          note='RTJ ring-joint gasket dimensions; match by ring number to RTJ flange.',
          meta_extra={'ringNo': ring_no})
  else:
    od = pick(r, 'dimensions', 'outerDiaMm')
    bore = pick(r, 'dimensions', 'innerDiaMm')
    thk = pick(r, 'dimensions', 'thicknessMm')
    if od and bore:
      add(r, 'gaskets-expanded', 'GASKET', r.get('nps'),
          fields={
              'gasketOdMm': od,
              'gasketBoreMm': bore,
              'gasketThicknessMm': thk,
              'gasketLandingIdMm': pick(r, 'dimensions', 'landingIdMm'),
              'gasketLandingOdMm': pick(r, 'dimensions', 'landingOdMm'),
              'dryMassKg': pick(r, 'weights', 'weightKg'),
          },
          note='Flat ring thickness is not stated in ASME B16.21 source and remains un-fabricated.' if st == 'FLAT_RING' else 'Spiral-wound gasket OD, bore and uncompressed thickness.')

# 8. Line blanks (ASME B16.48 FIGURE_8_BLANK)
for r in load('lineblanks-expanded'):
  thk = pick(r, 'dimensions', 'thicknessMm')
  if thk:
    add(r, 'lineblanks-expanded', 'LINE_BLANK', r.get('nps'),
        fields={
            'overallLengthMm': thk,
            'bodyOdMm': pick(r, 'dimensions', 'outerDiaMm'),
            'boreMm': pick(r, 'dimensions', 'innerDiaMm'),
            'centerToCenterMm': pick(r, 'dimensions', 'centerToCenterMm'),
            'webWidthMm': pick(r, 'dimensions', 'webWidthMm'),
            'webThicknessMm': pick(r, 'dimensions', 'webThicknessMm'),
            'dryMassKg': pick(r, 'weights', 'weightKg'),
        },
        note='ASME B16.48 figure-8 spectacle blank overall thickness and OD.')

rows.sort(key=lambda r: (r['kind'], r['id']))

# Clean stale shard files before emitting fresh chunks
for old in out.parent.glob('*-*.json'):
  old.unlink()

meta = {
    'schema': 'CFDEI-author-catalogue/2',
    'commit': revision,
    'sourceHashes': hashes,
    'rejectedDuplicateIds': sorted(rejected_internal_duplicates),
    'gasketInventoryStatuses': sorted({str(r.get('dataStatus')) for r in gaskets_legacy}),
    'rtjRingMap': {k: sorted([list(pair) for pair in v]) for k, v in sorted(rtj_ring_map.items())},
}
families = collections.defaultdict(list)
for row in rows:
  families[row['kind']].append(row)
meta['counts'] = {k: len(v) for k, v in families.items()}
meta['chunks'] = []
for kind, rs in families.items():
  for i in range(0, len(rs), 250):
    name = f'{kind.lower()}-{i//250}.json'
    meta['chunks'].append(name)
    shared = []
    indexes = {}
    data = []
    for r in rs[i:i + 250]:
      m = [
          r[k] for k in [
              'kind', 'file', 'source', 'version', 'standard', 'note',
              'variant', 'schedule', 'branchSchedule',
              'classRating', 'facing', 'subtype', 'endType', 'ringNo',
          ]
      ]
      key = tuple(m)
      if key not in indexes:
        indexes[key] = len(shared)
        shared.append(m)
      data.append([indexes[key], r['id'], r['nps'], r['branchNps'], r['sourceRow'], r['fields']])
    (out.parent / name).write_text(json.dumps({'meta': shared, 'data': data}, separators=(',', ':')) + '\n', encoding='utf-8')
out.write_text(json.dumps(meta, separators=(',', ':')) + '\n', encoding='utf-8')
print(meta['counts'], 'total=', len(rows), 'internal duplicates excluded=', len(meta['rejectedDuplicateIds']))
