import {exampleFitNetwork,fitNetworkKey,type NetworkModalDraft,type NetworkModalReceipt} from "./fitNetworkCandidate.ts";
import type {LocalDraft} from "../engineering/project.ts";
import {newCaseContext} from "../engineering/casePresentation.ts";
import {sha256} from "./catalog.ts";
export const fitModalBenchmarks=[
 {id:"CV03-FIT-2SPAN-DRY",label:"Two equal continuous 4 m spans · three pins",kind:"two-span",beta:Math.PI,length:4,fluidDensity:0},
 {id:"CV03-FIT-PIN-PIN",label:"8 m simply supported beam · two pins",kind:"pin-pin",beta:Math.PI,length:8,fluidDensity:0},
 {id:"CV03-FIT-CANTILEVER",label:"8 m cantilever · left clamp, free right",kind:"cantilever",beta:1.875104068711961,length:8,fluidDensity:0},
 {id:"CV03-FIT-FIXED-FIXED",label:"8 m clamped beam · two clamps",kind:"fixed-fixed",beta:4.730040744862704,length:8,fluidDensity:0},
 {id:"CV03-FIT-2SPAN-WET",label:"Two equal continuous 4 m spans · filled 1000 kg/m³",kind:"two-span",beta:Math.PI,length:4,fluidDensity:1000}
] as const;
export type FitModalBenchmarkId=typeof fitModalBenchmarks[number]["id"];
const E=200e9,OD=.1,ID=.09,rho=7850,A=Math.PI*(OD**2-ID**2)/4,I=Math.PI*(OD**4-ID**4)/64;
export function fitModalBenchmark(id:string,documentId:string){
 const ref=fitModalBenchmarks.find(x=>x.id===id);if(!ref)throw Error("Unknown FIT modal benchmark");
 let draft=exampleFitNetwork(documentId);
 const omit=ref.kind==="cantilever"?["S1","S2"]:ref.kind==="two-span"?[]:["S1"];
 const clamp=ref.kind==="fixed-fixed"||ref.kind==="cantilever";
 draft={...draft,caseId:ref.id,reviewed:false,graph:{...draft.graph,attachments:draft.graph.attachments.filter(a=>!omit.includes(a.id)).map(a=>clamp?{...a,label:a.id==="S0"?"Left clamp":"Right clamp"}:a)},restraints:draft.restraints.filter(r=>!omit.includes(r.id)).map(r=>clamp?{...r,condition:"clamp" as const}:r)};
 if(ref.fluidDensity){draft={...draft,mass:"filled",properties:{...draft.properties,fluidDensity:{value:String(ref.fluidDensity),basis:"Declared analytical water-density control; not measured plant fluid"}},massBasis:"Declared homogeneous filled-pipe analytical added mass control"};}
 const mass=rho*A+ref.fluidDensity*Math.PI*ID**2/4,expectedHz=ref.beta**2/(2*Math.PI*ref.length**2)*Math.sqrt(E*I/mass);
 return {ref,draft,expectedHz,massKgM:mass,relativeTolerance:2e-5,source:"Independent closed-form uniform Euler–Bernoulli beam frequency using declared analytical geometry; synthetic controlled inputs, not plant or code evidence",formula:"f = beta²/(2π L²) sqrt(EI/m); two equal continuous spans use the antisymmetric sine mode with intermediate displacement zero"};
}
export function fitModalValidation(d:NetworkModalDraft,r:NetworkModalReceipt|null,runId:string|null){
 const ref=fitModalBenchmarks.find(x=>x.id===d.caseId);if(!ref)return null;
 const b=fitModalBenchmark(ref.id,d.graph.documentId),expectedKey=fitNetworkKey({...b.draft,reviewed:true}),actualKey=fitNetworkKey({...d,reviewed:true});
 const matching=expectedKey===actualKey,current=!!r&&r.canonicalInput===fitNetworkKey(d),actual=current?r!.result.solution.modeHz:null;
 const diff=matching&&actual!==null?actual-b.expectedHz:null,limit=b.relativeTolerance*b.expectedHz;
 return {schema:"CFDEI-fit-modal-validation/1",benchmark_id:ref.id,case_id:d.graph.documentId,operating_case_id:d.caseId,run_id:current?runId:null,input_sha256:current?r!.inputSha256:null,result_sha256:current?r!.resultSha256:null,method_class:"FEA · 1D Euler–Bernoulli beam FEM",method_revision:"CFDEI-fit-network-modal-receipt/1 · existing kernel",source:b.source,formula:b.formula,expected_inputs:JSON.parse(expectedKey),actual_inputs:JSON.parse(fitNetworkKey(d)),receipt:current?r:null,status:!matching?"REFERENCE_INPUT_CHANGED":!current?"NOT_RUN":Math.abs(diff!)<=limit?"REFERENCE_MATCH":"REFERENCE_DISCREPANCY",
  comparison:{quantity:"First transverse natural frequency",unit:"Hz",expected:b.expectedHz,actual,signedError:diff,absoluteError:diff===null?null:Math.abs(diff),relativeError:diff===null?null:diff/b.expectedHz,absoluteTolerance:limit,relativeTolerance:b.relativeTolerance},warnings:["Analytical frequency control only; engineering LOF, stress, fatigue and 3D frame qualification remain unassessed."],engineering_qualified:false};
}
// Explicit snapshot of the reviewed physical edge, not live binding or
// automatic modal-frequency adoption. No process values are inferred.
export async function fitEdgeScreeningDraft(d:NetworkModalDraft,edgeId:string):Promise<{key:string;draft:LocalDraft}>{
 const edge=d.graph.edges.find(x=>x.id===edgeId),review=d.edges.find(x=>x.id===edgeId);const od=Number(d.properties.od.value),wall=Number(d.properties.wall.value);
 if(!edge||edge.lengthM===null||edge.lengthM<=0||!review?.basis.trim()||!d.properties.od.basis.trim()||!d.properties.wall.basis.trim()||!Number.isFinite(od)||!Number.isFinite(wall)||wall<=0||od<=2*wall)throw Error("Declare and review edge length, OD and wall before transferring");
 // Validate explicit metric endpoint coordinates against the selected edge;
 // graph drawing length cannot authorize a physical span.
 const a=d.coords.find(c=>c.id===edge.from),b=d.coords.find(c=>c.id===edge.to);
 if(!a?.basis.trim()||!b?.basis.trim()||[...a.xyz,...b.xyz].some(x=>!x.trim()||!Number.isFinite(Number(x))))throw Error("Review metric endpoint coordinates before transferring");
 const measured=Math.hypot(...b.xyz.map((v,i)=>Number(v)-Number(a.xyz[i])));
 if(Math.abs(measured-edge.lengthM)>1e-7*Math.max(1,edge.lengthM))throw Error("Endpoint separation contradicts declared edge length");
 const key=fitNetworkKey(d),digest=await sha256(key);
 const source="Reviewed modal graph snapshot "+d.graph.documentId+" · "+edgeId+" · SHA256 "+digest;
 return {key,draft:{method:"FIT",inputs:{units:"SI",od_m:od,wall_m:wall,id_m:od-2*wall,span_m:edge.lengthM,source},inputOrigin:source+"; geometry snapshot only, no operating fluid/support-frequency adoption",caseContext:newCaseContext(edgeId+" screening")}};
}

// Support-only mitigation comparison: both immutable receipts are retained.
// The method will not compare different material, mass, route or plane as a
// support effect. First frequency only, never an amplitude or fatigue claim.
export function fitSupportComparison(baseline:NetworkModalReceipt,current:NetworkModalReceipt){
 const physical=(r:NetworkModalReceipt)=>{
  const a=JSON.parse(r.canonicalInput),g=typeof a.graph==="string"?JSON.parse(a.graph):a.graph;
  return {documentId:g.documentId,caseId:a.caseId,frame:a.frame,plane:a.plane,properties:a.properties,mass:a.mass,massBasis:a.massBasis,coords:a.coords,edgeReview:a.edges,nodes:g.nodes,edges:g.edges};
 };
 const compatible=JSON.stringify(physical(baseline))===JSON.stringify(physical(current));
 const a=baseline.result.solution.modeHz,b=current.result.solution.modeHz,delta=compatible?b-a:null;
 return {schema:"CFDEI-fit-support-comparison/1",method_class:"FEA · 1D Euler–Bernoulli beam FEM",scope:"Support-only first transverse frequency comparison. No causal stress/LOF/forced amplitude or engineering acceptance.",compatible,status:compatible?"COMPARABLE":"DIFFERENT_PHYSICAL_ROUTE_OR_OPERATING_BASIS",baseline,current,firstMode:{unit:"Hz",baseline:a,current:b,signedDelta:delta,relativeDelta:delta===null?null:delta/a},engineering_qualified:false};
}
