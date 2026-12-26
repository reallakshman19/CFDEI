/** Explicit uniform-reach, lossless, linear liquid acoustic network. Not a nonlinear surge solver. */
export const mocRevision='R16-lossless-CFL1/1' as const;
export type Point={tS:number;value:number};
export type Reach={id:string;from:string;to:string;lengthM:number;areaM2:number;densityKgM3:number;waveSpeedMS:number;initialFlowM3S:number};
export type Node={id:string;kind:'reservoir'|'outflow'|'junction';history:Point[]};
export type MocRequest={schema:'CFDEI-lossless-MOC/1';caseId:string;reviewed:true;basis:string;propertyBasis:string;boundaryBasis:string;phase:'single-phase-liquid';pressureDatum:'absolute';vaporPressurePa:number;uncertaintyPa:number;initialPressurePa:number;dtS:number;durationS:number;reaches:Reach[];nodes:Node[]};
const obj=(x:unknown):Record<string,unknown>=>{if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Expected explicit object');return x as Record<string,unknown>};
const str=(v:unknown,n:string)=>{if(typeof v!=='string'||!v.trim())throw Error('Missing '+n);return v};
const num=(v:unknown,n:string,positive=false)=>{if(typeof v!=='number'||!Number.isFinite(v)||(positive&&v<=0))throw Error('Invalid explicit '+n);return v};
const exactSteps=(t:number,dt:number)=>{const n=Math.round(t/dt);if(n<1||Math.abs(t/dt-n)>1e-9)throw Error('Exact integer CFL=1 grid and event-grid duration required');return n};
const list=(v:unknown,n:string)=>{if(!Array.isArray(v))throw Error('Missing '+n);return v};
const only=(o:Record<string,unknown>,keys:string[])=>{if(Object.keys(o).some(k=>!keys.includes(k)))throw Error('Unsupported input field: '+Object.keys(o).filter(k=>!keys.includes(k)).join(', '))};
export function readMoc(raw:unknown):MocRequest{
 const o=obj(raw);only(o,['schema','caseId','reviewed','basis','propertyBasis','boundaryBasis','phase','pressureDatum','vaporPressurePa','uncertaintyPa','initialPressurePa','dtS','durationS','reaches','nodes']);
 if(o.schema!=='CFDEI-lossless-MOC/1'||o.reviewed!==true)throw Error('Explicit current MOC review required');
 if(o.phase!=='single-phase-liquid'||o.pressureDatum!=='absolute')throw Error('Explicit single-phase liquid and absolute pressure required');
 const dtS=num(o.dtS,'dtS',true),durationS=num(o.durationS,'durationS',true),total=exactSteps(durationS,dtS);
 const vaporPressurePa=num(o.vaporPressurePa,'vapor pressure',true),uncertaintyPa=num(o.uncertaintyPa,'pressure uncertainty');
 if(uncertaintyPa<0||!Number.isFinite(vaporPressurePa+uncertaintyPa))throw Error('Invalid vapor uncertainty');
 const reaches=list(o.reaches,'reaches').map(v=>{const r=obj(v);only(r,['id','from','to','lengthM','areaM2','densityKgM3','waveSpeedMS','initialFlowM3S']);return {id:str(r.id,'edge id'),from:str(r.from,'from'),to:str(r.to,'to'),lengthM:num(r.lengthM,'length',true),areaM2:num(r.areaM2,'area',true),densityKgM3:num(r.densityKgM3,'density',true),waveSpeedMS:num(r.waveSpeedMS,'wave speed',true),initialFlowM3S:num(r.initialFlowM3S,'initial flow')}});
 if(reaches.length<1||reaches.length>32||new Set(reaches.map(r=>r.id)).size!==reaches.length||reaches.some(r=>r.from===r.to))throw Error('Invalid/duplicate reach or reach count bound');
 const nodes=list(o.nodes,'nodes').map(v=>{const b=obj(v);only(b,['id','kind','history']);if(b.kind!=='reservoir'&&b.kind!=='outflow'&&b.kind!=='junction')throw Error('Explicit supported node role required');const kind:Node["kind"]=b.kind;
 const history=list(b.history,'boundary history').map(h=>{const p=obj(h);only(p,['tS','value']);return {tS:num(p.tS,'event time'),value:num(p.value,'boundary value',kind==='reservoir')}});
 if(kind==='junction'?history.length!==0:!history.length||history.length>1000||history[0].tS!==0||history.some((p,i)=>p.tS<0||p.tS>durationS||Math.abs(p.tS/dtS-Math.round(p.tS/dtS))>1e-9||(i>0&&p.tS<=history[i-1].tS)))throw Error('Explicit increasing grid-aligned boundary history from time zero, or empty junction history');
 return {id:str(b.id,'node id'),kind,history}});
 const nodeIDs=new Set(nodes.map(n=>n.id)),endIDs=new Set(reaches.flatMap(r=>[r.from,r.to]));
 if(nodes.length>64||nodeIDs.size!==nodes.length||nodeIDs.size!==endIDs.size||[...endIDs].some(n=>!nodeIDs.has(n)))throw Error('Every endpoint requires exactly one node declaration');
 const seen=new Set([reaches[0].from]);for(let i=0;i<nodes.length;i++)for(const r of reaches)if(seen.has(r.from)||seen.has(r.to)){seen.add(r.from);seen.add(r.to)}
 if(seen.size!==nodes.length)throw Error('Disconnected reach group');
 for(const n of nodes){const edges=reaches.filter(r=>r.from===n.id||r.to===n.id);if(n.kind==='junction'){if(edges.length<2)throw Error('Junction requires at least two reaches');const flow=edges.reduce((sum,r)=>sum+(r.from===n.id?1:-1)*r.initialFlowM3S,0),scale=edges.reduce((s,r)=>s+Math.abs(r.initialFlowM3S),0);if(Math.abs(flow)>1e-10*Math.max(1e-12,scale))throw Error('Unbalanced initial junction flow')}else if(edges.length!==1)throw Error('Reservoir and outflow must be terminal')}
 const work=reaches.reduce((s,r)=>s+exactSteps(r.lengthM/r.waveSpeedMS,dtS)+1,0)*(total+1);
 if(!Number.isSafeInteger(work)||work>500000||total>3000)throw Error('Bounded full station history work limit exceeded (500000 station samples, 3000 steps)');
 return {schema:'CFDEI-lossless-MOC/1',caseId:str(o.caseId,'case id'),reviewed:true,basis:str(o.basis,'case basis'),propertyBasis:str(o.propertyBasis,'property source'),boundaryBasis:str(o.boundaryBasis,'boundary source'),phase:'single-phase-liquid',pressureDatum:'absolute',vaporPressurePa,uncertaintyPa,initialPressurePa:num(o.initialPressurePa,'initial pressure',true),dtS,durationS,reaches,nodes};
}
export const mocKey=(raw:unknown)=>JSON.stringify(readMoc(raw));
const valueAt=(h:Point[],t:number)=>{for(let i=1;i<h.length;i++)if(t<=h[i].tS){const a=h[i-1],b=h[i];return a.value+(b.value-a.value)*(t-a.tS)/(b.tS-a.tS)}return h[h.length-1].value};
type Sample={tS:number;minPressurePa:number;maxPressurePa:number;minStation:{edgeId:string;index:number};stations:Record<string,{pPa:number[];qM3S:number[]}>;nodes:Record<string,{pressurePa:number;outwardFlowM3S:Record<string,number>;externalOutflowM3S:number;continuityResidualM3S:number|null}>};
export type MocResult={revision:typeof mocRevision;status:'DIAGNOSTIC_ONLY'|'REVIEW_REQUIRED'|'DOMAIN_INVALID';phaseDisposition:string;engineeringQualified:false;loadAdoption:'NOT_AUTHORIZED';governingForceN:null;lof:null;grid:Record<string,{cells:number;dxM:number;impedancePaSM3:number}>;samples:Sample[];guard:null|{sampleS:number;interpolatedBracketS:number;thresholdPa:number;reason:string};maxContinuityResidualM3S:number;maxNormalizedContinuityResidual:number};
export function solveLosslessMoc(raw:unknown):MocResult{
 const r=readMoc(raw),N=exactSteps(r.durationS,r.dtS),grid: MocResult['grid']=Object.create(null);
 const edges=r.reaches.map(e=>{const cells=exactSteps(e.lengthM/e.waveSpeedMS,r.dtS),z=e.densityKgM3*e.waveSpeedMS/e.areaM2;if(!Number.isFinite(z)||z<=0)throw Error('Nonfinite impedance');grid[e.id]={cells,dxM:e.lengthM/cells,impedancePaSM3:z};return {...e,cells,z,p:new Array<number>(cells+1).fill(r.initialPressurePa),q:new Array<number>(cells+1).fill(e.initialFlowM3S)}});
 const ports=r.nodes.map(n=>({...n,ports:edges.flatMap((e,i)=>e.from===n.id?[{i,j:0,s:1}]:e.to===n.id?[{i,j:e.cells,s:-1}]:[])}));
 const out:MocResult={revision:mocRevision,status:'DIAGNOSTIC_ONLY',phaseDisposition:'WITHIN_DECLARED_LIQUID_PHASE_BOUND',engineeringQualified:false,loadAdoption:'NOT_AUTHORIZED',governingForceN:null,lof:null,grid,samples:[],guard:null,maxContinuityResidualM3S:0,maxNormalizedContinuityResidual:0};
 const threshold=r.vaporPressurePa+r.uncertaintyPa;
 if(r.initialPressurePa<=threshold){out.status=r.initialPressurePa<r.vaporPressurePa?'DOMAIN_INVALID':'REVIEW_REQUIRED';out.phaseDisposition='INITIAL_PRESSURE_GUARD';out.guard={sampleS:0,interpolatedBracketS:0,thresholdPa:threshold,reason:'Initial pressure at or below vapor uncertainty threshold; no event calculated'};return out}
 for(let k=0;k<=N;k++){
  const t=k*r.dtS,old=edges.map(e=>({p:e.p.slice(),q:e.q.slice()}));
  const c=edges.map((e,i)=>({plus:old[i].p.map((p,j)=>p+e.z*old[i].q[j]),minus:old[i].p.map((p,j)=>p-e.z*old[i].q[j])}));
  if(k>0)for(let i=0;i<edges.length;i++){const e=edges[i];for(let j=1;j<e.cells;j++){e.p[j]=(c[i].plus[j-1]+c[i].minus[j+1])/2;e.q[j]=(c[i].plus[j-1]-c[i].minus[j+1])/(2*e.z)}}
  const ns:Sample['nodes']=Object.create(null);
  for(const n of ports){const incoming=n.ports.map(p=>p.s===1?c[p.i].minus[k===0?0:1]:c[p.i].plus[k===0?p.j:p.j-1]);const conductance=n.ports.reduce((s,p)=>s+1/edges[p.i].z,0),prescribed=n.kind==='outflow'?valueAt(n.history,t):0;
   const pressure=n.kind==='reservoir'?valueAt(n.history,t):(n.ports.reduce((s,p,i)=>s+incoming[i]/edges[p.i].z,0)-prescribed)/conductance;
   const f:Record<string,number>=Object.create(null);
   for(let i=0;i<n.ports.length;i++){const p=n.ports[i],e=edges[p.i],qout=(pressure-incoming[i])/e.z;e.p[p.j]=pressure;e.q[p.j]=p.s*qout;f[e.id]=qout}
   const sum=Object.values(f).reduce((s,q)=>s+q,0),ext=n.kind==='reservoir'?-sum:prescribed,res=n.kind==='reservoir'?null:sum+ext,scale=Object.values(f).reduce((s,q)=>s+Math.abs(q),Math.abs(ext));
   if(res!==null){out.maxContinuityResidualM3S=Math.max(out.maxContinuityResidualM3S,Math.abs(res));out.maxNormalizedContinuityResidual=Math.max(out.maxNormalizedContinuityResidual,Math.abs(res)/Math.max(1e-12,scale,n.ports.reduce((s,p)=>s+Math.abs(r.initialPressurePa/edges[p.i].z),0)))}
   ns[n.id]={pressurePa:pressure,outwardFlowM3S:f,externalOutflowM3S:ext,continuityResidualM3S:res};
  }
  let min=Infinity,max=-Infinity,loc={edgeId:'',index:0},cross=t;const stations:Sample['stations']=Object.create(null);
  for(let i=0;i<edges.length;i++){const e=edges[i];for(let j=0;j<=e.cells;j++){const p=e.p[j],q=e.q[j];if(!Number.isFinite(p)||!Number.isFinite(q))throw Error('Nonfinite characteristic result');if(p<min){min=p;loc={edgeId:e.id,index:j}}max=Math.max(max,p);if(k&&p<=threshold&&old[i].p[j]>threshold)cross=Math.min(cross,t-r.dtS+r.dtS*(old[i].p[j]-threshold)/(old[i].p[j]-p))}
   stations[e.id]={pPa:e.p.slice(),qM3S:e.q.slice()}}
  if(!Number.isFinite(out.maxNormalizedContinuityResidual)||out.maxNormalizedContinuityResidual>1e-7)throw Error('Junction flow continuity numerical gate failed');
  out.samples.push({tS:t,minPressurePa:min,maxPressurePa:max,minStation:loc,stations,nodes:ns});
  if(min<=threshold){out.status=min<r.vaporPressurePa?'DOMAIN_INVALID':'REVIEW_REQUIRED';out.phaseDisposition='STOPPED_AT_VAPOR_GUARD';out.guard={sampleS:t,interpolatedBracketS:cross,thresholdPa:threshold,reason:'First evaluated crossing; interpolation is diagnostic only, no continuation or load adoption'};break}
 }
 return out;
}
export function exampleMoc(vapor=false):MocRequest{return readMoc({schema:'CFDEI-lossless-MOC/1',caseId:vapor?'SYNTHETIC-R16-VAPOR':'SYNTHETIC-R16-CLOSURE',reviewed:true,basis:'Synthetic uniform linear lossless liquid test only',propertyBasis:'Explicit synthetic constant density and wave speed; no plant inference',boundaryBasis:'Explicit reservoir absolute pressure and terminal outward flow (linear between knots, held after last)',phase:'single-phase-liquid',pressureDatum:'absolute',vaporPressurePa:20000,uncertaintyPa:0,initialPressurePa:vapor?100000:2000000,dtS:.001,durationS:.25,reaches:[{id:'P',from:'R',to:'V',lengthM:100,areaM2:.01,densityKgM3:1000,waveSpeedMS:1000,initialFlowM3S:.01}],nodes:[{id:'R',kind:'reservoir',history:[{tS:0,value:vapor?100000:2000000}]},{id:'V',kind:'outflow',history:vapor?[{tS:0,value:.01},{tS:.01,value:.0091}]:[{tS:0,value:0}]}]})}
