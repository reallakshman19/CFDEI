import source from "../../qualification/fip/source-crosswalk.json" with {type:"json"};
import {exampleFip,fipKey,prepareFip,currentFip,type FipDraft,type FipMethod,type Receipt} from "./fipNetwork.ts";
export const fipClasses:Record<FipMethod,string>={FIP_EI:"Empirical EI 2008 T2.6 correlation + analytical quarter-wave",FIP:"Analytical 1D transfer matrix / numerical root search",BRANCH_ACOUSTIC:"FEA · 1D metric acoustic FEM"};
const analytic=[
 {id:"CV04-FIP-OPEN-RIGID",label:"1 m open–rigid branch · quarter-wave",method:"FIP",kind:"branch",length:1,mouth:"open",terminal:"rigid",expected:[85,255,425]},
 {id:"CV04-FIP-RIGID-RIGID",label:"1 m rigid–rigid branch · half-wave",method:"FIP",kind:"branch",length:1,mouth:"rigid",terminal:"rigid",expected:[170,340,510]},
 {id:"CV04-FIP-OPEN-OPEN",label:"1 m open–open branch · half-wave",method:"FIP",kind:"branch",length:1,mouth:"open",terminal:"open",expected:[170,340,510]},
 {id:"CV04-FIP-2M",label:"2 m open–rigid branch · length sensitivity",method:"FIP",kind:"branch",length:2,mouth:"open",terminal:"rigid",expected:[42.5,127.5,212.5]},
 {id:"CV04-FIP-STAR",label:"Three equal open arms · branch FEM multiplicity",method:"BRANCH_ACOUSTIC",kind:"star",length:1,mouth:"open",terminal:"open",expected:[85,170,170]}
] as const;
type Metric={quantity:string;key:string;value:number;unit:string;relativeTolerance?:number;absoluteTolerance?:number};
const quantityKey:Record<string,string>={"Deadleg pulsation LOF":"lof","Critical sidebranch diameter":"critical_diameter_mm","Reynolds number":"reynolds","Strouhal number S":"strouhal","Excitation frequency Fv":"excitation_hz","Acoustic natural frequency Fs":"acoustic_hz","Fv / Fs":"frequency_ratio","Sound speed":"sound_m_s","Main line velocity":"velocity_m_s"};
const srcRows=source.records.filter(r=>r.inputsSI!=null);
export const fipBenchmarkOptions=[...srcRows.map(r=>({id:"CV04-SRC-"+r.id,label:r.id+(r.inputsSI?.length_m==null||r.inputsSI?.sound_m_s==null||r.inputsSI?.viscosity_pa_s==null?" · incomplete source":" · source control"),method:"FIP_EI" as const})),...analytic];
export const fipHeldSourceCases=source.records.filter(r=>!r.inputsSI).map(r=>r.id);
export function fipBenchmark(id:string,documentId:string){
 const s=srcRows.find(r=>"CV04-SRC-"+r.id===id),a=analytic.find(r=>r.id===id);
 if(s){
  const x=s.inputsSI!,d=exampleFip(documentId),text=(x:number|null)=>x===null?"":String(x);
  const basis="Existing 3D_Converters source crosswalk "+s.id+" · "+s.basis+" · "+s.sourceSha256;
  const draft:FipDraft={...d,graph:{...d.graph,edges:d.graph.edges.map(e=>e.id==="B1"?{...e,lengthM:x.length_m}:e)},edges:d.edges.map(e=>({...e,idM:text(e.id==="B1"?x.diameter_m:x.main_id_m),sound:text(x.sound_m_s),density:text(x.density_kg_m3),basis:e.id==="B1"?basis:basis+" · main reach schematic 1 m, not a source main length or plant geometry"})),settings:{...d.settings,caseName:id,basis,reviewed:false,flowBasis:x.mass_kg_s===null?"velocity":"mass",velocity:text(x.velocity_m_s),mass:text(x.mass_kg_s),viscosity:text(x.viscosity_pa_s)},sourceNote:basis+" · Source-mapped branch inputs only. Main-reach lengths are explicit schematic fixture assumptions unused by this EI correlation. Missing values remain blank."};
  const metrics:Metric[]=s.expectedChecks.map(e=>{if(typeof e.value!=="number"||!Number.isFinite(e.value)||typeof e.tolerance!=="number"||!Number.isFinite(e.tolerance))throw Error("Invalid numerical source expectation");return {quantity:e.quantity,key:quantityKey[e.quantity]??e.quantity,value:e.value,unit:e.unit,relativeTolerance:e.tolerance};});
  return {id,label:s.id,method:"FIP_EI" as FipMethod,draft,metrics,source:{basis:s.basis,commit:source.sourceCommit,manifestSha256:source.manifestSha256,sourceSha256:s.sourceSha256,sourceCase:s.id},incomplete:x.length_m===null||x.sound_m_s===null||x.viscosity_pa_s===null};
 }
 if(!a)throw Error("Unknown FIP benchmark");
 const d=exampleFip(documentId,a.kind);const basis="Independent analytical c = 340 m/s, declared ideal lossless boundary geometry; not plant data";
 const draft:FipDraft={...d,graph:{...d.graph,edges:d.graph.edges.map(e=>e.id==="B1"?{...e,lengthM:a.length}:e)},nodes:d.nodes.map(n=>n.id==="E"?{...n,condition:a.terminal}:n),settings:{...d.settings,caseName:id,basis,reviewed:false,mouthCondition:a.mouth},sourceNote:basis};
 const metrics:Metric[]=a.expected.map((value,i)=>({quantity:"Acoustic mode "+(i+1),key:"mode_"+(i+1)+"_hz",value,unit:"Hz",absoluteTolerance:a.method==="BRANCH_ACOUSTIC"?.7:1e-6}));
 return {id,label:a.label,method:a.method as FipMethod,draft,metrics,source:{basis:"ANALYTICAL_CONTROL",formula:a.kind==="star"?"Three equal open arms: symmetric c/(4L); two antisymmetric c/(2L) modes":a.mouth===a.terminal?"f_n = n c/(2L)":"f_n = (2n−1)c/(4L)"},incomplete:false};
}
// Physical declaration and source basis are invariant to presentation-only
// operations and the review checkbox/revision stamps. A modified input is not
// a source replay, even if a solver happens to return a similar result.
function refKey(d:FipDraft){const k=JSON.parse(fipKey(d)),g=JSON.parse(k.graph);delete k.revision;delete g.engineeringRevision;k.graph=g;k.settings.reviewed=false;return JSON.stringify(k);}
export function fipNetworkValidation(d:FipDraft,method:FipMethod,r:Receipt|null,runId:string|null){
 if(!fipBenchmarkOptions.some(b=>b.id===d.settings.caseName))return null;
 const b=fipBenchmark(d.settings.caseName,d.graph.documentId),matching=method===b.method&&refKey(d)===refKey(b.draft);
 const current=!!r&&r.request.method===method&&currentFip(d,r),v=current?r!.result.values:null,request=current?r!.request.values:null;
 const actual=(key:string)=>key==="critical_diameter_mm"?(typeof v?.critical_diameter_m==="number"?v.critical_diameter_m*1000:null):key==="sound_m_s"||key==="velocity_m_s"?request?.[key]??null:v?.[key]??null;
 const rows=b.metrics.map(m=>{const raw=actual(m.key),value=typeof raw==="number"?raw:null,delta=matching&&value!==null?value-m.value:null,tolerance=m.absoluteTolerance??(m.relativeTolerance??0)*Math.max(Math.abs(m.value),1e-12);return {...m,actual:value,signedError:delta,absoluteError:delta===null?null:Math.abs(delta),relativeError:delta===null?null:delta/Math.max(Math.abs(m.value),1e-12),tolerance,status:!matching?"NOT_COMPARABLE":delta===null?"NOT_RUN_OR_UNASSESSED":Math.abs(delta)<=tolerance?"MATCH":"SOURCE_DISCREPANCY"}});
 const status=!matching?"REFERENCE_INPUT_OR_METHOD_CHANGED":b.incomplete?"SOURCE_INPUT_INCOMPLETE":!current?"NOT_RUN":rows.some(r=>r.status==="SOURCE_DISCREPANCY")?"SOURCE_DISCREPANCY":rows.some(r=>r.status!=="MATCH")?"UNASSESSED":"REFERENCE_MATCH";
 return {schema:"CFDEI-fip-benchmark-validation/1",benchmark_id:b.id,case_id:d.graph.documentId,run_id:current?runId:null,method,method_class:fipClasses[method],source:b.source,reference_draft:b.draft,actual_draft:d,receipt:current?r:null,input_sha256:current?r!.inputSha256:null,status,comparisons:rows,known_unresolved_source:source.line7,warnings:["Reference replay only; not qualified plant or lock-in amplitude. Missing source values and legacy disagreements remain explicit."],engineering_qualified:false};
}
