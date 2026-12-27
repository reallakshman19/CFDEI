import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import fitWorkerUrl from '../engineering/fitNetworkCandidateWorker.ts?worker&url';
import {beginBrowserRun} from '../engineering/browserRuns';
import type {GeometryDraft} from '../engineering/uxml/model';
import type {SpatialTopology} from '../workspace/sourceSpatialTopology';
import type {CommonModel} from '../workspace/commonSourceModel';
import type {CommonOperatingDraft} from '../workspace/commonOperatingEvidence';
import type {NetworkModalReceipt} from '../workspace/fitNetworkCandidate';
import {canonicalBinding} from '../workspace/sourceBindingDigest';
import {canvasCommonEvidence,completeCommonFit,currentCommonFit,prepareCommonFit,type FitPrepared,type FitPlaneReview,type CommonFitResult,type CommonCanvasEvidence,type FitBuildIdentity} from '../workspace/commonFitAdapter';

const err=(e:unknown)=>e instanceof Error?e.message:String(e);
const fmt=(x:number)=>Number(x.toPrecision(8)).toString();
const download=(name:string,data:unknown)=>{const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000)};
async function verifyFitWorkerBuild():Promise<FitBuildIdentity>{
 const url=new URL(fitWorkerUrl,window.location.href),base=new URL(import.meta.env.BASE_URL,window.location.origin);
 if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))throw Error('FIT worker is not part of this same-origin packed build');
 const workerAsset=url.pathname.slice(base.pathname.length);
 if(!/^assets\/fitNetworkCandidateWorker-[\w-]+\.js$/.test(workerAsset))throw Error('FIT diagnostic needs a packed, manifest-identified worker build');
 const manifestResponse=await fetch(new URL('cfdei-offline-build.json',base),{cache:'no-store'});if(!manifestResponse.ok)throw Error('Packed build manifest unavailable; numerical result remains unassessed');
 const manifest=await manifestResponse.json(),expected=manifest?.entries?.[workerAsset],buildId=manifest?.version;
 if(typeof expected!=='string'||!(/^[a-f0-9]{64}$/).test(expected)||typeof buildId!=='string')throw Error('Exact FIT worker manifest entry missing');
 const workerResponse=await fetch(url,{cache:'no-store'});if(!workerResponse.ok)throw Error('Exact FIT worker asset unavailable');
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await workerResponse.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');
 if(actual!==expected)throw Error('FIT worker bytes differ from the packed manifest; no diagnostic is admitted');
 return {buildId,workerAsset,workerSha256:actual};
}
export default function CommonFitDiagnosticPanel({draft,model,source,working,blocked,onEvidence}:{draft:CommonOperatingDraft;model:CommonModel;source:GeometryDraft;working?:SpatialTopology;blocked:boolean;onEvidence?:(e:CommonCanvasEvidence|null)=>void}){
 const [plane,P]=useState<FitPlaneReview>({plane:['','',''],basis:'',reviewed:false}),[prepared,Prep]=useState<FitPrepared|null>(null),[result,R]=useState<CommonFitResult|null>(null),[error,E]=useState(''),[busy,B]=useState(false),[progress,PG]=useState('');
 const generation=useRef(0),worker=useRef<Worker|null>(null),release=useRef<(()=>void)|null>(null);const key=useMemo(()=>canonicalBinding({draft,identity:model.identity,plane,blocked}),[draft,model.identity,plane,blocked]),latest=useRef({key,draft,model,source,working,plane,blocked});latest.current={key,draft,model,source,working,plane,blocked};
 const stop=()=>{generation.current++;worker.current?.terminate();worker.current=null;release.current?.();release.current=null;B(false);PG('')};
 const approvalKey=useMemo(()=>canonicalBinding({identity:model.identity,caseId:draft.activeCaseId,revision:draft.revision}),[model.identity,draft.activeCaseId,draft.revision]),oldApprovalKey=useRef(approvalKey),oldKey=useRef(key);
 useLayoutEffect(()=>{if(oldApprovalKey.current!==approvalKey){oldApprovalKey.current=approvalKey;P(v=>v.reviewed?{...v,reviewed:false}:v)}},[approvalKey]);
 useLayoutEffect(()=>{if(oldKey.current!==key){oldKey.current=key;stop();Prep(null);R(null);E('')}},[key]);
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();release.current?.()},[]);
 const stillCurrent=prepared&&!blocked&&oldKey.current===key?prepared:null;
 const current=useMemo(()=>currentCommonFit(draft,model,stillCurrent,result),[draft,model,stillCurrent,result]);
 const evidence=useMemo(()=>canvasCommonEvidence(draft,model,stillCurrent,current,blocked||oldKey.current!==key),[draft,model,stillCurrent,current,blocked,key]);
 // Publish before paint; source spatial renderer independently compares its
 // own exact graph/working revision. No numerical result in geometry advisories.
 useLayoutEffect(()=>{onEvidence?.(evidence);return()=>onEvidence?.(null)},[evidence,onEvidence]);
 const edit=(patch:Partial<FitPlaneReview>)=>{stop();Prep(null);R(null);E('');P(x=>({...x,...patch,reviewed:patch.reviewed??false}))};
 async function preview(){
  stop();R(null);Prep(null);E('');const token=++generation.current,start=latest.current;B(true);PG('Verifying actual packed worker asset SHA-256');
  try{const build=await verifyFitWorkerBuild();if(token!==generation.current||latest.current.key!==start.key)return;Prep(prepareCommonFit(start.draft,start.model,start.source,start.working,start.plane,build))}
  catch(e){if(token===generation.current)E(err(e))}
  finally{if(token===generation.current){B(false);PG('')}}
 }
 function run(){
  if(!stillCurrent||blocked||busy)return;
  const started=stillCurrent,start=latest.current,token=++generation.current;R(null);E('');B(true);PG('Running exact reviewed FIT route in existing local worker');
  const finish=()=>{worker.current?.terminate();worker.current=null;release.current?.();release.current=null;B(false);PG('')};
  try{const w=new Worker(fitWorkerUrl,{type:'module'});worker.current=w;release.current=beginBrowserRun();
   w.onmessage=(ev:MessageEvent<{id:number;progress?:{completed:number;total:number};receipt?:NetworkModalReceipt;error?:string}>)=>{
    if(ev.data.id!==token||token!==generation.current||latest.current.key!==start.key)return;
    if(ev.data.progress){PG('Mesh '+ev.data.progress.completed+' / '+ev.data.progress.total);return}
    try{if(ev.data.error||!ev.data.receipt)throw Error(ev.data.error||'Missing actual worker receipt');
     const x=latest.current,now=prepareCommonFit(x.draft,x.model,x.source,x.working,x.plane,started.build);R(completeCommonFit(x.draft,x.model,now,started,ev.data.receipt))
    }catch(e){E(err(e));R(null)}finally{finish()}
   };
   w.onerror=e=>{if(token===generation.current){E(e.message);R(null);finish()}};
   w.postMessage({id:token,draft:started.draft})
  }catch(e){finish();E(err(e))}
 }
 return <details className="engineering-receipt" aria-label="Shared FIT result diagnostic" data-common-fit-panel>
  <summary>Shared case results · bounded FIT diagnostic {current?'— current':stillCurrent?'— preview ready':''}</summary>
  <p>Actual existing one-plane, uniform straight Euler–Bernoulli first mode. Explicit common operating, material, engagement and terminal declarations only. Global route frequency, not a per-member frequency, LOF, pressure, design result or 3D frame. Other mechanisms remain not assessed in this common results layer.</p>
  <fieldset className="v2-source-fields" disabled={blocked||busy}><legend>Explicit equivalent bending plane and authority</legend>
   {(['X','Y','Z'] as const).map((axis,i)=><label key={axis}>Plane direction {axis}<input aria-label={'Common FIT plane '+axis} value={plane.plane[i]} onChange={e=>{const v=[...plane.plane] as FitPlaneReview['plane'];v[i]=e.target.value;edit({plane:v})}}/></label>)}
   <label className="v2-full">Physical review basis<input aria-label="Common FIT plane basis" value={plane.basis} onChange={e=>edit({basis:e.target.value})}/></label>
   <label className="v2-full"><input type="checkbox" aria-label="Review common FIT diagnostic" checked={plane.reviewed} onChange={e=>edit({reviewed:e.target.checked})}/> Explicitly review one transverse plane, equivalent bilateral translation / free rotation at directional fixed supports, clamp/free terminals, uniform net section and bounded dry/filled mass; no inferred engagement or repaired continuity.</label>
  </fieldset>
  <div className="local-actions"><button disabled={blocked||busy||!plane.reviewed} onClick={()=>void preview()}>Preview shared FIT request</button><button disabled={blocked||busy||!stillCurrent} onClick={run}>Run shared FIT diagnostic</button><button disabled={!busy} onClick={()=>{stop();Prep(null);R(null)}}>Cancel shared FIT diagnostic</button><button disabled={!current} onClick={()=>{if(current)download('cfdei-common-fit-diagnostic.json',current)}}>Export shared FIT diagnostic receipt</button></div>
  {progress&&<p role="status">{progress}</p>}{error&&<p role="alert">{error}</p>}
  {stillCurrent&&<section data-common-fit-preview aria-label="Exact FIT request preview"><strong>Reviewed common case {stillCurrent.binding.caseId}</strong><p>{stillCurrent.edgeJoins.length} exact pipe member intervals, {stillCurrent.draft.restraints.length} equivalent reviewed restraints; {stillCurrent.draft.mass} mass. Source {stillCurrent.binding.sourceSha256.slice(0,12)} · working {stillCurrent.binding.geometrySha256.slice(0,12)} · input {stillCurrent.binding.inputSha256.slice(0,12)}.</p><p>Solver and actual build: <code>{stillCurrent.binding.solverVersion}</code> · {stillCurrent.build.buildId}.</p><details><summary>Exact source member joins and request input</summary><pre className="r15-json">{JSON.stringify(stillCurrent.edgeJoins,null,2)}</pre><pre className="r15-json">{JSON.stringify(stillCurrent.draft,null,2)}</pre></details></section>}
  {current&&<section data-common-fit-current="yes" aria-label="Current shared FIT diagnostic result"><strong>DIAGNOSTIC ONLY · {fmt(current.workerReceipt.result.solution.modeHz)} Hz</strong><p>Global first transverse mode of this reviewed route; residual {fmt(current.workerReceipt.result.solution.residual)}, refinement change {fmt(current.workerReceipt.result.solution.convergence*100)}%. Engineering LOF not assessed. Select Shared case result → FIT on the source canvas to highlight exactly the represented member intervals.</p><p>Case {current.binding.caseId} · receipt <code>{current.receipt.outputSha256}</code></p></section>}
  {!current&&<p data-common-fit-status="NOT_ASSESSED">No current diagnostic result; source geometry and input evidence are not engineering results.</p>}
 </details>;
}
