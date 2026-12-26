"""Independent raw UXML XML/JSON extraction + sparse complex transmission solve.
No CFDEI imports. Explicit port aliases, exact source sections, independently
constructed unsplit pipe and three ideal tee-leg edges. Candidate surface map
must match canonical source alias IDs, edge IDs, typed lengths and orientation.
"""
import argparse,hashlib,json,math
from pathlib import Path
from xml.etree import ElementTree as ET
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
R=Path(__file__).resolve().parent
frozen=json.loads((R/'FROZEN.json').read_bytes()); review=frozen['review'];rho=review['density_kg_m3'];c=review['sound_speed_m_s'];omega=2*np.pi*review['frequency_hz']
def load(path,scope):
    data=path.read_bytes();sha=hashlib.sha256(data).hexdigest()
    tier=next(x['nodes'] for x in frozen['sources'] if x['sha256']==sha)
    root=ET.fromstring(data)
    rows=lambda tag:[json.loads(x.attrib['data']) for x in root.find(tag)]
    anchors={x['id']:x for x in rows('Anchors')};ports={x['id']:x for x in rows('Ports')};components={x['id']:x for x in rows('Components')};segments={x['id']:x for x in rows('Segments')}
    parent={k:k for k in anchors}
    def find(k):
        while parent[k]!=k: parent[k]=parent[parent[k]];k=parent[k]
        return k
    def point(k):return np.array([anchors[k]['point'][t] for t in 'xyz'])
    for p in ports.values():
        s=p['connectsTo']
        if s=='ENDPOINT':continue
        q=ports[s];assert q['connectsTo']==p['id'];a,b=p['anchorId'],q['anchorId'];assert np.linalg.norm(point(a)-point(b))<1e-9;parent[find(a)]=find(b)
    groups={}
    for k in anchors:groups.setdefault(find(k),[]).append(k)
    aliases={k:min(v) for v in groups.values() for k in v}
    sel=set(frozen['smallComponentSelection']) if scope=='FIRST_TEE_CONTROL' else set(k for k,x in components.items() if x['type'] in ('TEE','PIPE'))
    assert scope!='FIRST_TEE_CONTROL' or tier==1000
    edges=[]
    for key in sorted(sel):
        comp=components[key];a=comp['derived']['engineeringGeometry'];od=a['odMm'];wall=a['wallThicknessMm'];assert od>2*wall>0
        area=math.pi*((od-2*wall)*.001)**2/4
        if comp['type']=='PIPE':
            s=segments[comp['segmentIds'][0]];assert s['type']=='PIPE_AXIS';A,B=s['startAnchorId'],s['endAnchorId'];L=np.linalg.norm(point(A)-point(B));assert abs(L-s['length'])<1e-8
            edges.append((s['id'],aliases[A],aliases[B],float(L*.001),area,rho,c))
        elif comp['type']=='TEE':
            assert a['branchOdMm']==od and a['branchWallThicknessMm']==wall
            roles={anchors[k]['role']:k for k in comp['anchorIds']};assert set(roles)=={'EP1','EP2','CP','BP'}
            for role in ('EP1','EP2','BP'):
                A,B=roles['CP'],roles[role];L=np.linalg.norm(point(A)-point(B))
                edges.append((key+':'+role,aliases[A],aliases[B],float(L*.001),area,rho,c))
        else:raise AssertionError('not a pipe or tee')
    ids=sorted({x for e in edges for x in e[1:3]}); ii={id:j for j,id in enumerate(ids)}
    degree={k:0 for k in ids}
    for _,a,b,*_ in edges:degree[a]+=1;degree[b]+=1
    start=aliases[review['rootAnchor']];assert degree[start]==1 and len(ids)==len(edges)+1
    terminals=[k for k in ids if degree[k]==1 and k!=start]; assert len(terminals)==sum(degree[k]>2 for k in ids)+1
    N=len(ids);M=len(edges);Z0=rho*c/edges[0][4];rr=[];cc=[];vv=[];rhs=np.zeros(N+2*M,complex)
    def stamp(r,col,v):rr.append(r);cc.append(col);vv.append(v)
    for j,key in enumerate(ids):
        if key==start:stamp(j,j,1);rhs[j]=complex(*review['rootPressure'])
        elif degree[key]==1:stamp(j,j,1) # uniform explicitly matched passive leaf Z0
    for k,(_,a,b,L,A,_,_) in enumerate(edges):
        ai,bi=ii[a],ii[b];u=N+2*k;v=u+1;theta=omega*L/c;ct,st=np.cos(theta),np.sin(theta);ratio=rho*c/A/Z0
        stamp(u,bi,1);stamp(u,ai,-ct);stamp(u,u,1j*ratio*st)
        stamp(v,v,1);stamp(v,ai,1j*st/ratio);stamp(v,u,-ct)
        if a!=start:stamp(ai,u,1)
        if b!=start:stamp(bi,v,-1)
    mat=coo_matrix((vv,(rr,cc)),shape=(len(rhs),len(rhs))).tocsc();x=spsolve(mat,rhs)
    back=np.linalg.norm(mat@x-rhs,np.inf)/(np.linalg.norm(rhs,np.inf)+np.max(np.asarray(abs(mat).sum(axis=1)))*np.linalg.norm(x,np.inf));assert back<=frozen['gates']['maxIndependentSparseBackwardResidual']
    pressures={k:x[j] for j,k in enumerate(ids)};flows={e[0]:(x[N+2*k]/Z0,x[N+2*k+1]/Z0) for k,e in enumerate(edges)}
    mapping={k:dict(sourceAnchorIds=sorted(groups[find(k)]),pointMm=anchors[k]['point']) for k in ids}
    supportMap={}
    for x in rows('Supports'):
        h=x['hostCandidates'][0]
        if h['componentId'] in sel:supportMap.setdefault(h['segmentId'],[]).append(x['id']+'#0')
    return dict(mapping=mapping,supportMap=supportMap,tier=tier,scope=scope,sourceSha256=sha,ids=ids,edges=edges,degree=degree,start=start,terminals=terminals,pressure=pressures,flows=flows,Z0=Z0,back=float(back),nnz=int(mat.nnz),supportRows=len(rows('Supports')),selectedSupportRows=sum(x['hostCandidates'][0]['componentId'] in sel for x in rows('Supports')))
def compare(ref,candidate):
    g=frozen['gates'];r=candidate['result']['engineering_result'];assert candidate['result']['status']=='COMPUTED';assert candidate['sourceSha256']==ref['sourceSha256'];assert candidate['review']==review;assert candidate['selectedSupportStationsCondensed']==ref['selectedSupportRows'];assert candidate['scope']==ref['scope'];assert set(r['nodes'])==set(ref['ids']);assert set(r['edges'])=={e[0] for e in ref['edges']}
    actualMapping={x['id']:{'sourceAnchorIds':x['sourceAnchorIds'],'pointMm':x['pointMm']} for x in candidate['sourceNodeMapping']}
    assert actualMapping==ref['mapping'] and len(actualMapping)==len(candidate['sourceNodeMapping'])
    actualSupport={x['sourceSegmentId']:sorted(x['supportRowIds']) for x in candidate['sourceSupportCondensations']}
    assert actualSupport=={k:sorted(v) for k,v in ref['supportMap'].items()} and candidate['sourceWorkingSupportStationsCondensed']==ref['supportRows']
    for x in candidate['sourceSupportCondensations']:
        assert len(x['sourceWorkingEdges'])==len(x['omittedWorkingStations'])+1
        assert len(x['omittedWorkingStations'])==len(x['supportRowIds'])
    pmax=max(abs(x) for x in ref['pressure'].values());u0=pmax/ref['Z0'];P0=.5*pmax*u0
    p={k:complex(*r['nodes'][k]['pressure_pa']) for k in ref['ids']};flows={k:tuple(complex(*r['edges'][k][x]) for x in ('U_from_m3_s','U_to_m3_s')) for k in r['edges']}
    ep=max(abs(p[k]-ref['pressure'][k])/pmax for k in p);eu=max(abs(a-b)/u0 for k in flows for a,b in zip(flows[k],ref['flows'][k]))
    assert ep<=g['maxNormalizedComplexPressure'] and eu<=g['maxNormalizedComplexSignedFlow']
    out={k:0j for k in p};edgeErr=0;source=load=0.
    for e in ref['edges']:
        id,a,b,L,A,*_=e;actual=r['edges'][id];assert actual['orientation']==[a,b] and abs(actual['length_m']-L)<1e-9 and abs(actual['characteristic_Z_pa_s_per_m3']-rho*c/A)<1e-7
        u,v=flows[id];out[a]+=u;out[b]-=v;edgeErr=max(edgeErr,abs(.5*np.real(p[a]*np.conj(u)-p[b]*np.conj(v)))/P0)
    bal=0
    for k,v in p.items():
        actual=r['nodes'][k];loadflow=v/ref['Z0'] if k in ref['terminals'] else 0j
        if k==ref['start']:supply=out[k];assert actual['kind']=='prescribed_pressure' and abs(v-complex(*review['rootPressure']))<1e-7
        else:supply=0j;assert actual['kind']==('impedance' if k in ref['terminals'] else 'junction')
        bal=max(bal,abs(out[k]+loadflow-supply)/u0);source+=.5*np.real(v*np.conj(supply));load+=.5*np.real(v*np.conj(loadflow))
    gp=abs(source-load)/P0
    assert bal<=g['maxNormalizedJunctionFlow'] and edgeErr<=g['maxNormalizedEdgePower'] and gp<=g['maxNormalizedGlobalPower']
    return dict(tier=ref['tier'],scope=ref['scope'],sourceSha256=ref['sourceSha256'],nodes=len(p),reaches=len(flows),trueBranches=sum(v>2 for v in ref['degree'].values()),explicitPassiveLeaves=len(ref['terminals']),supportRows=ref['supportRows'],selectedSupportRows=ref['selectedSupportRows'],maxPressure=ep,maxSignedFlow=eu,junction=bal,edgePower=edgeErr,globalPower=gp,independentSparseBackwardResidual=ref['back'],independentSparseNonzeros=ref['nnz'],sourcePowerW=source,loadPowerW=load)
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('sources',type=Path);ap.add_argument('receipts',type=Path);args=ap.parse_args()
    rows=[]
    for n,scope in [(1000,'FIRST_TEE_CONTROL'),(1000,'FULL_EXACT_BATCH'),(5000,'FULL_EXACT_BATCH'),(10000,'FULL_EXACT_BATCH')]:
        ref=load(args.sources/f'authored-{n}.uxml',scope);candidate=json.loads((args.receipts/f'{n}-{scope}.json').read_bytes());rows.append(compare(ref,candidate))
    print(json.dumps({'passed':len(rows),'rows':rows,'engineeringQualified':False},indent=2))
