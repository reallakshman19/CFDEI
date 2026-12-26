"""Independent reference check of USER SOURCE vs NEWLY AUTHORED UXML and actual
browser receipts. Source file is read-only; no geometry is authored here.
"""
import json, math, sys, xml.etree.ElementTree as ET
import numpy as np
def raw(path):
 root=ET.parse(path).getroot()
 return {name:[json.loads(e.attrib['data']) for e in root.find(name)] for name in ['Components','Anchors','Supports']}
def coords(p):return tuple(float(p[k]) for k in 'xyz')
def key(c,anchors,scale=1):
 return (c['normalizedType'],tuple(sorted(tuple(round(scale*x,6) for x in coords(anchors[a]['point'])) for a in c['anchorIds'])))
def close(a,b,tol=1e-7):
 assert math.isclose(float(a),float(b),rel_tol=tol,abs_tol=tol),(a,b)
def compare_dims(a,b,prefix=''):
 count=0
 for k,v in a.items():
  if isinstance(v,dict):
   assert k in b,(prefix,k,'missing nested dimensions')
   count+=compare_dims(v,b[k],prefix+'.'+k)
   if k in ['axis','normal']:assert np.allclose(coords(v),coords(b[k]),atol=1e-9)
  elif k.endswith('Mm') and isinstance(v,(int,float)) and not isinstance(v,bool):
   assert k in b,(prefix,k,'missing length dimension')
   close(b[k],2*v);count+=1
  elif k in ['flangeBoltCount','flangeMatingFace']:
   assert b.get(k)==v,(prefix,k,v,b.get(k))
 return count
def main():
 original,authored,ref_path,new_path=sys.argv[1:5]
 A=raw(original);B=raw(authored);aa={x['id']:x for x in A['Anchors']};bb={x['id']:x for x in B['Anchors']}
 by_key={key(c,bb):c for c in B['Components']}
 assert len(A['Components'])==len(B['Components'])==36 and len(by_key)==36
 counts={};dimensions=0;mass_count=0;support_ids={}
 for a in A['Components']:
  b=by_key.pop(key(a,aa,2));ty=a['normalizedType'];counts[ty]=counts.get(ty,0)+1
  ad=a.get('derived',{}).get('engineeringGeometry',{});bd=b.get('derived',{}).get('engineeringGeometry',{})
  dimensions+=compare_dims(ad,bd,ty)
  if ty!='SUPPORT' and a.get('bore') is not None:close(b['bore'],2*a['bore'])
  if ty=='TEE' and a.get('branchBore') is not None:close(b['branchBore'],2*a['branchBore'])
  attr=a.get('rawAttributes',{});new=b.get('rawAttributes',{})
  if ty=='ELBOW':close(new['BEND-RADIUS-MM'],2*float(attr['BEND-RADIUS-MM']));close(new['ANGLE'],float(attr['ANGLE']));dimensions+=1
  oldmass=a.get('derived',{}).get('dimensions',{}).get('weightKg')
  if isinstance(oldmass,(int,float)):close(b['derived']['dimensions']['weightKg'],8*oldmass);mass_count+=1
  if ty=='PIPE':
   for k in ['INSULATION-THICKNESS','CORROSION-ALLOWANCE']:close(new[k],2*attr[k]);dimensions+=1
   for k in ['MATERIAL-DENSITY-KG-M3','FLUID-DENSITY-KG-M3','INSULATION-DENSITY-KG-M3','PRESSURE-1','TEMPERATURE-1']:close(new[k],attr[k])
  if ty=='SUPPORT':support_ids[a['id']]=b['id']
 assert not by_key
 assert len(A['Supports'])==len(B['Supports'])==11
 new_support={s['componentId']:s for s in B['Supports']};support_rows=0
 for s in A['Supports']:
  b=new_support[support_ids[s['componentId']]];close(b['hostCandidates'][0]['stationMm'],2*s['hostCandidates'][0]['stationMm'])
  old_rows=[s['restraint']]+s['restraint'].get('additionalRestraints',[]);new_rows=[b['restraint']]+b['restraint'].get('additionalRestraints',[]);assert len(old_rows)==len(new_rows)
  for x,y in zip(old_rows,new_rows):
   support_rows+=1
   for k in ['kind','frame','direction','unilateral']:assert x.get(k)==y.get(k),(s['id'],k,x.get(k),y.get(k))
   for k in ['gap','stiffness','springRateNPerMm']:
    if x.get(k) is None:assert y.get(k) is None,(s['id'],k,'missing quantity inferred')
    else:close(y[k],2*x[k])
 assert support_rows==12
 ref=json.load(open(ref_path));new=json.load(open(new_path));r=ref['scenario'];n=new['scenario'];rn={x['id']:x for x in r['nodes']};nn={x['id']:x for x in n['nodes']};assert set(rn)==set(nn)
 for id,x in rn.items():assert np.allclose(np.asarray(coords(nn[id]['xyzM'])),2*np.asarray(coords(x['xyzM'])),rtol=1e-9,atol=1e-9)
 rm={m['id']:m for m in r['members']};nm={m['id']:m for m in n['members']};assert set(rm)==set(nm)
 for id,x in rm.items():
  y=nm[id];assert x['kind']==y['kind'] and x['from']==y['from'] and x['to']==y['to']
  if x['kind']=='rigid':close(y['massKg'],x['massKg']*8)
  else:
   for prop,factor in [('E',1),('G',1),('A',4),('I',16),('J',16),('massKgM',4),('torsionalInertiaKgM',16)]:close(y[prop],x[prop]*factor)
   if x['kind']=='arc':
    for p in ['Iy','Iz']:close(y[p],16*x[p])
    close(y['radiusM'],2*x['radiusM']);close(y['sweepRad'],x['sweepRad']);assert np.allclose(coords(y['centerM']),2*np.asarray(coords(x['centerM'])),atol=1e-9);assert np.allclose(coords(y['normal']),coords(x['normal']),atol=1e-9)
 rs={s['nodeId']:s for s in r['supports']};ns={s['nodeId']:s for s in n['supports']};assert set(rs)==set(ns)
 for id,x in rs.items():
  y=ns[id];assert x['fixed']==y['fixed'];assert np.allclose(y['springs'],np.array(x['springs'])*[2,2,2,8,8,8])
  ds=x.get('directional',[]);dt=y.get('directional',[]);assert len(ds)==len(dt)
  for a,b in zip(ds,dt):
   assert a['condition']==b['condition'];assert np.allclose(coords(a['direction']),coords(b['direction']),atol=1e-9)
   if a['condition']=='spring':close(b['stiffnessNPerM'],2*a['stiffnessNPerM'])
 ratios=[];masses=[]
 for a,b in zip(ref['result']['levels'],new['result']['levels']):
  assert a['subdivisions']==b['subdivisions'] and a['freeDofs']==b['freeDofs']
  close(b['totalMassKg'],8*a['totalMassKg']);masses.append(b['totalMassKg']/a['totalMassKg'])
  for i,(x,y) in enumerate(zip(a['modes'],b['modes'])):
   ratio=y['modeHz']/x['modeHz'];close(ratio,.5,1e-6);ratios.append({'subdivisions':a['subdivisions'],'mode':i+1,'originalHz':x['modeHz'],'authoredHz':y['modeHz'],'ratio':ratio})
 print(json.dumps({'sourceComponentCounts':counts,'scaledSourceDimensionFields':dimensions,'scaledDeclaredFittingMasses':mass_count,'supportStations':11,'supportRows':support_rows,'analysisNodes':len(nn),'analysisMembers':len(nm),'ratios':ratios,'massRatios':masses,'engineeringQualified':False,'scope':'Explicit synthetic similarity, not operating validation'},indent=2))
if __name__=='__main__':main()
