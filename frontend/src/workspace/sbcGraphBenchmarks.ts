import source from "../../qualification/sbc/source-crosswalk.json" with {type:"json"};
import {exampleSbc,sbcKey,currentSbc,type SbcDraft,type SbcMethod,type SbcType,type Receipt} from "./sbcTopology.ts";
const types:Record<string,Exclude<SbcType,"">>={EI_D5_TYPE1:"TYPE_1",EI_D6_TYPE2:"TYPE_2",EI_D7_TYPE3:"TYPE_3",EI_D8_TYPE4:"TYPE_4",HAND_T1_CLASS_1500:"TYPE_1"};
const beam=[{id:"CV06-SBC-BEAM-POS",label:"Uniform cantilever +10 N",L:.2,F:10,mass:1},{id:"CV06-SBC-BEAM-NEG",label:"Uniform cantilever −10 N",L:.2,F:-10,mass:1},{id:"CV06-SBC-BEAM-LONG",label:"Uniform cantilever 0.4 m",L:.4,F:10,mass:0}];
export const sbcBenchmarkOptions=[...source.rows.filter(r=>r.id in types).map(r=>({id:"CV06-"+r.id,label:r.id+(r.supplied?" · supplied scores":" · held Type 3 discrepancy"),method:"manual" as SbcMethod})),...beam.map(b=>({id:b.id,label:b.label,method:"beam" as SbcMethod}))];
export const sbcHeldSourceIds=source.rows.filter(r=>!(r.id in types)).map(r=>r.id);
export function sbcBenchmark(id:string,documentId:string){
 const a=source.rows.find(r=>"CV06-"+r.id===id&&r.id in types),b=beam.find(r=>r.id===id);
 if(a){
 const d=exampleSbc(documentId,types[a.id]),x=a.supplied,basis="Source "+a.id+" pinned crosswalk; only supplied scalar scores, illustrative topology and section not source geometry; parent contract synthetic replay not authenticated assessment";
 const draft:SbcDraft={...d,nodes:d.nodes.map(n=>n.role==="parent"?{...n,assessmentId:"REFERENCE-"+a.id+"-"+n.lineId,assessmentScenario:id,sourceSha:a.sha256,parentLof:x?String(x.main_lof):"",assessmentBasis:"synthetic-fixture"}:n),settings:{...d.settings,scenario:id,operatingBasis:basis,geometryScore:x?String(x.geometry_score):"",locationScore:x?String(x.location_score):"",scoreBasis:basis,confirmed:false},sourceNote:basis};
 return {id,method:"manual" as SbcMethod,draft,expected:a.computedExpected??[],held:!x,source:{case:a.id,sha256:a.sha256,commit:source.commit,scope:a.scope,projectPath:a.projectPath}};
 }
 if(!b)throw Error("Unknown SBC benchmark");
 const d=exampleSbc(documentId,"TYPE_1"),D=.02,bore=.014,E=2e11,rho=7800,A=Math.PI*(D*D-bore*bore)/4,I=Math.PI*(D**4-bore**4)/64,k=3*E*I/b.L**3;
 const basis="Independent analytical nominal uniform fixed cantilever; synthetic geometry, not weld or fatigue assessment";
 const draft:SbcDraft={...d,graph:{...d.graph,edges:d.graph.edges.map(e=>e.id==="E1"?{...e,lengthM:b.L}:e)},settings:{...d.settings,scenario:id,tipMass:String(b.mass),force:String(b.F),beamBasis:basis,confirmed:false},sourceNote:basis};
 return {id,method:"beam" as SbcMethod,draft,expected:[{key:"nominal_stress_pa",value:b.F*b.L*D/(2*I),tolerance:1e-7},{key:"tip_displacement_m",value:b.F/k,tolerance:1e-12},{key:"first_rayleigh_hz",value:Math.sqrt(k/(b.mass+33/140*rho*A*b.L))/(2*Math.PI),tolerance:1e-7},...(b.mass===0?[{key:"fundamental_hz",value:1.875104068711961**2*Math.sqrt(E*I/(rho*A))/(2*Math.PI*b.L**2),tolerance:1e-6}]:[])],held:false,source:{basis,formula:"I=π(OD⁴−ID⁴)/64; k=3EI/L³; σ=FLD/(2I); δ=F/k; f=√[k/(m+33ρAL/140)]/2π"}};
}
const key=(d:SbcDraft)=>{const k=JSON.parse(sbcKey(d));const g=JSON.parse(k.graph);delete k.revision;delete g.engineeringRevision;k.graph=g;k.settings.confirmed=false;return JSON.stringify(k)};
export function sbcBenchmarkValidation(d:SbcDraft,method:SbcMethod,r:Receipt|null,runId:string|null){
 if(!sbcBenchmarkOptions.some(b=>b.id===d.settings.scenario))return null;
 const b=sbcBenchmark(d.settings.scenario,d.graph.documentId),match=method===b.method&&key(b.draft)===key(d),current=!!r&&r.request.kind===method&&currentSbc(d,r);
 const rows=b.expected.map(x=>{const raw=current?r!.result.values[x.key]:null,actual=typeof raw==="number"?raw:null,delta=actual===null?null:actual-x.value;return {quantity:x.key,expected:x.value,actual,signedError:delta,tolerance:x.tolerance,status:!match?"NOT_COMPARABLE":delta===null?"NOT_RUN":Math.abs(delta)<=x.tolerance?"MATCH":"SOURCE_DISCREPANCY"}});
 return {schema:"CFDEI-sbc-graph-validation/1",benchmark_id:b.id,case_id:d.graph.documentId,run_id:current?runId:null,method:method==="manual"?"Arithmetic of externally supplied empirical-screening scores (not EI solver)":"Analytical exact uniform cantilever eigenvalue + historical Rayleigh (not FEA)",source:b.source,reference_draft:b.draft,actual_draft:d,receipt:current?r:null,input_sha256:current?r!.inputSha256:null,status:!match?"REFERENCE_INPUT_CHANGED":b.held?"SOURCE_DISCREPANCY_HELD":!current?"NOT_RUN":rows.every(x=>x.status==="MATCH")?"REFERENCE_MATCH":"SOURCE_DISCREPANCY",comparisons:rows,engineeringQualified:false,engineeringLof:null,knownD7:source.type3Discrepancy};
}
