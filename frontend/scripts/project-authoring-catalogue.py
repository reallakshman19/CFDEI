"""Project only explicitly listed, normalized PipeComponentData public artifacts.
Run against a directory of the pinned normalized JSON files, never its raw tree.
Every stored value identifies its source field; missing fields are not filled.
"""
import json, pathlib, sys, collections, hashlib
root=pathlib.Path(sys.argv[1]); out=pathlib.Path(sys.argv[2])
revision='25f7dcf8f389dc99db9e5b8813c8c0c6e2f88232'
rows=[]; hashes={}
def load(file):
 p=root/(file+'.json'); hashes[file]=hashlib.sha256(p.read_bytes()).hexdigest()
 return json.loads(p.read_text())['rows']
def pick(r, group, *keys):
 for k in keys:
  x=r.get(group,{}).get(k) if group else r.get(k)
  if isinstance(x,dict):
   if x.get('basis')!='SOURCE_VALUE': continue
   v=x.get('value')
  else:
   if group or r.get('valueBasis',{}).get(k)!='SOURCE_VALUE': continue
   v=x
  if isinstance(v,(int,float)) and not isinstance(v,bool) and v>0: return [v,(group+'.' if group else '')+k]
 return None
def add(r,file,kind,nps,schedule='',branch='',branchSchedule='',fields={},note=''):
 if r.get('dataStatus')!='READY' or not r.get('id') or not nps: return
 prov=r.get('provenance',{})
 source=r.get('source') or prov.get('source')
 rev=r.get('datasetVersion') or prov.get('datasetVersion')
 loc=r.get('sourceRowNumber') or r.get('sourceRow') or prov.get('sourceRowNumber') or prov.get('sourceRow')
 if not source or not rev or not loc: return
 values={k:v for k,v in fields.items() if v is not None}
 rows.append(dict(id=r['id'],kind=kind,nps=nps,schedule=schedule or '',branchNps=branch or '',branchSchedule=branchSchedule or '',variant=' · '.join(str(r[k]) for k in ['subtype','valveType','endType','reducerType','oletType','classRating','facing'] if r.get(k)),file='data/normalized/'+file+'.json',source=source,sourceRow=loc,version=rev,standard=r.get('standard') or prov.get('standard') or 'Source catalogue',fields=values,note=note))
for r in load('pipes'):
 if r.get('unitSystem')!='METRIC': continue
 fields={k:pick(r,'',v) for k,v in [('odMm','odMm'),('wallMm','wallMm'),('weightKgPerM','weightKgPerM')]}
 if not fields['odMm'] or not fields['wallMm'] or not r.get('dn'): continue
 fields['nominalBoreMm']=[r['dn'],'dn']
 add(r,'pipes','PIPE',r['nps'],r.get('schedule'),fields=fields,note='Nominal pipe dimensions; mass per metre is reference only; material/operating properties remain explicit.')
for r in load('fittings'):
 if r.get('unitSystem')!='METRIC': continue
 st=r.get('subtype',''); nps=r.get('nps',''); sch=r.get('schedule','')
 mass=pick(r,'weights','weightKg')
 if st in ('ELBOW_90','ELBOW_45'):
  angle=pick(r,'dimensions','angleDeg'); cut=pick(r,'dimensions','centerToEndMm')
  if angle and cut: add(r,'fittings','ELBOW',nps,sch,fields={'angleDeg':angle,'tangentMm':cut,'dryMassKg':mass},note='Radius derived from exact center-to-end / tan(angle/2); nominal mass reference only for elbow solver.')
 elif st=='CAP':
  length=pick(r,'dimensions','overCapMm')
  if length: add(r,'fittings','CAP',nps,sch,fields={'overallLengthMm':length,'dryMassKg':mass},note='Terminal single-port cap; axial crown geometry only. No structural stiffness inferred.')
 elif st in ('TEE_STRAIGHT','TEE_REDUCING'):
  a,b=(nps.split('x') if 'x' in nps else (nps,nps))
  run=pick(r,'dimensions','centerToEndMm'); branch=pick(r,'dimensions','branchCenterToEndMm')
  if run and branch: add(r,'fittings','TEE',a,sch,b,sch,{'runCenterMm':run,'branchCenterMm':branch,'dryMassKg':mass})
for r in load('reducers-expanded'):
 rt=r.get('reducerType')
 if rt not in ('CONCENTRIC','ECCENTRIC'): continue
 length=pick(r,'dimensions','overallLengthMm')
 if length: add(r,'reducers-expanded','REDUCER' if rt=='CONCENTRIC' else 'ECCENTRIC_REDUCER',r.get('largeNps'),r.get('largeSchedule'),r.get('smallNps'),r.get('smallSchedule'),{('lengthMm' if rt=='CONCENTRIC' else 'axialLengthMm'):length,'dryMassKg':pick(r,'weights','weightKg')},note='' if rt=='CONCENTRIC' else 'Exact source axial length; lateral offset and actual parallel run geometry require explicit authoring. Geometry-only, not qualified modal stiffness.')
for r in load('flanges'):
 if r.get('unitSystem')!='METRIC': continue
 if r.get('subtype')=='BLIND':
  length=pick(r,'','blindThicknessMm')
  if length: add(r,'flanges','BLIND_FLANGE',r.get('nps'),fields={'overallLengthMm':length,'flangeOdMm':pick(r,'','flangeOdMm'),'flangeBoltCircleMm':pick(r,'','pcdMm'),'flangeBoltCount':pick(r,'','boltCount'),'dryMassKg':pick(r,'','weightKg')},note='Terminal blind flange body thickness; bolt-hole diameter and gasket compression not inferred.')
  continue
 if r.get('subtype')!='WN': continue
 length=pick(r,'','wnLengthMm')
 if length: add(r,'flanges','FLANGE',r.get('nps'),fields={**{k:pick(r,'',v) for k,v in [('flangeOdMm','flangeOdMm'),('flangeThicknessMm','flangeThicknessMm'),('flangeHubEndOdMm','weldDiaMm'),('flangeBoltCircleMm','pcdMm'),('flangeBoltCount','boltCount'),('dryMassKg','weightKg')]},'lengthMm':length},note='Exact WN flange overall length; bore, hub length and bolt-hole dimensions not inferred from bolt size.')
for r in load('valves'):
 # Only explicitly matched facing/end style, never choose a different pressure rating or end style.
 facing=r.get('facing')
 if r.get('endType')=='FLANGED' and facing=='RF': length=pick(r,'dimensions','faceToFaceRfMm','faceToFaceMm'); mass=pick(r,'weights','rfRtjKg','weightKg')
 elif r.get('endType')=='FLANGED' and facing=='RTJ': length=pick(r,'dimensions','faceToFaceRtjMm'); mass=pick(r,'weights','rfRtjKg','weightKg')
 elif r.get('endType')=='WAFER' and facing=='NA': length=pick(r,'dimensions','faceToFaceMm'); mass=pick(r,'weights','waferKg')
 else: continue
 if length: add(r,'valves','VALVE',r.get('nps'),fields={'faceToFaceMm':length,'valveOverallHeightMm':pick(r,'dimensions','overallHeightMm','heightMm'),'valveHandwheelDiaMm':pick(r,'dimensions','handwheelDiaMm'),'dryMassKg':mass},note='Catalogue face-to-face and approximate source mass; actual pressure rating and installed mass require review.')
for r in load('olets-weldolet'):
 length=pick(r,'dimensions','heightAMm')
 if length: add(r,'olets-weldolet','OLET',r.get('nps'),r.get('scheduleOrRating','').removeprefix('SCH'),fields={'oletHeightMm':length,'oletOdMm':pick(r,'dimensions','odMm'),'oletHoleMm':pick(r,'dimensions','holeMm'),'dryMassKg':pick(r,'weights','weightKg')},note='Branch NPS and weight only; exact host OD/station and actual host-fitting compatibility require review.')
# Gasket public inventory has no dimensional READY rows. Do not infer any.
gaskets=load('gaskets')
groups=collections.defaultdict(list)
for row in rows: groups[row['id']].append(row)
result=[v[0] for v in groups.values() if len(v)==1] # even identical duplicate records are not silently selected
result.sort(key=lambda r:(r['kind'],r['id']))

meta={'schema':'CFDEI-author-catalogue/1','commit':revision,'sourceHashes':hashes,'rejectedDuplicateIds':sorted(k for k,v in groups.items() if len(v)>1),'gasketInventoryStatuses':sorted(set(r.get('dataStatus') for r in gaskets))}
families=collections.defaultdict(list)
for row in result: families[row['kind']].append(row)
meta['counts']={k:len(v) for k,v in families.items()};meta['chunks']=[]
for kind,rs in families.items():
 for i in range(0,len(rs),250):
  name=f'{kind.lower()}-{i//250}.json';meta['chunks'].append(name)
  shared=[];indexes={};data=[]
  for r in rs[i:i+250]:
   m=[r[k] for k in ['kind','file','source','version','standard','note','variant','schedule','branchSchedule']]
   key=tuple(m)
   if key not in indexes:indexes[key]=len(shared);shared.append(m)
   data.append([indexes[key],r['id'],r['nps'],r['branchNps'],r['sourceRow'],r['fields']])
  (out.parent/name).write_text(json.dumps({'meta':shared,'data':data},separators=(',',':'))+'\n')
out.write_text(json.dumps(meta,separators=(',',':'))+'\n')
print(meta['counts'], 'duplicates excluded',len(meta['rejectedDuplicateIds']))
