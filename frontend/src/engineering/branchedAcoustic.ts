import {number,integer,type FieldValues,type EngineeringResult} from "./values.ts";
import {zeros} from "./linear.ts";
type GraphNode={id:string;condition:"junction"|"open"|"rigid"};
type Edge={from:string;to:string;length_m:number;area_m2:number;density_kg_m3:number;sound_m_s:number;elements:number};
export type AcousticGraph={nodes:GraphNode[];edges:Edge[]};
export const GRAPH_QUALITY={version:"R01-pressure-eigen/1",tolerance:1e-14,residual:1e-6,orthogonality:1e-8,meshChange:.01,maxDofs:360} as const;
const invalid=(why:string):never=>{throw Error("NUMERICAL_INVALID: "+why);};
const finitePositive=(x:number)=>Number.isFinite(x)&&x>0;
const dot=(a:ArrayLike<number>,b:ArrayLike<number>)=>{let y=0;for(let i=0;i<a.length;i++)y+=a[i]*b[i];return y;};
const norm=(a:ArrayLike<number>)=>Math.hypot(...Array.from(a));
// Mass-lumped P1 pressure FEM on a metric graph. Shared pressure at the
// junction enforces variational volume-flow conservation.
function solve(graph:AcousticGraph,count:number,tol:number,maxSweeps:number,refinement:number){
 const nodes=graph.nodes,edges=graph.edges,ids=new Map<string,number>();
 for(let i=0;i<nodes.length;i++){const n=nodes[i];if(!n||typeof n.id!=="string"||!n.id||ids.has(n.id)||!["junction","open","rigid"].includes(n.condition))throw Error("Invalid or duplicate acoustic node");ids.set(n.id,i);}
 const degree=nodes.map(()=>0),adj=nodes.map(()=>new Set<number>());let nAll=nodes.length;
 let n=nodes.filter(x=>x.condition!=="open").length;
 for(const e of edges){const a=ids.get(e?.from),b=ids.get(e?.to);if(a===undefined||b===undefined||a===b||![e.length_m,e.area_m2,e.density_kg_m3,e.sound_m_s].every(x=>typeof x==="number"&&finitePositive(x))||!Number.isSafeInteger(e.elements)||e.elements<1)throw Error("Invalid acoustic edge");
  n+=e.elements*refinement-1;if(!Number.isSafeInteger(n)||n>GRAPH_QUALITY.maxDofs)invalid("Requested mesh and 2× refinement must each fit 360 free pressure DOFs");
  degree[a]++;degree[b]++;adj[a].add(b);adj[b].add(a);
 }
 if(nodes.some((v,i)=>degree[i]===0||(v.condition==="junction"&&degree[i]<2)||(v.condition==="rigid"&&degree[i]!==1)))throw Error("Junction/rigid end degree inconsistent with graph");
 const seen=new Set([0]),queue=[0];while(queue.length){for(const v of adj[queue.pop()!])if(!seen.has(v)){seen.add(v);queue.push(v);}}if(seen.size!==nodes.length)throw Error("Acoustic network is disconnected");
 const closed=!nodes.some(v=>v.condition==="open"),start=closed?1:0;
 if(n-start<count)invalid("Requested positive mode count exceeds available pressure DOFs");
 const discretized:{ids:number[];edge:Edge}[]=[];
 for(const e of edges){const path=[ids.get(e.from)!];for(let j=1;j<e.elements*refinement;j++)path.push(nAll++);path.push(ids.get(e.to)!);discretized.push({ids:path,edge:e});}
 const free=new Int32Array(nAll).fill(-1);let index=0;
 for(let i=0;i<nAll;i++)if(i>=nodes.length||nodes[i].condition!=="open")free[i]=index++;
 const k=Array.from({length:n},()=>zeros(n)),mass=zeros(n);
 for(const {ids:path,edge:e} of discretized){const h=e.length_m/(e.elements*refinement),ke=e.area_m2/e.density_kg_m3/h,me=e.area_m2/e.density_kg_m3*h/2/e.sound_m_s/e.sound_m_s;
  if(![h,ke,me].every(finitePositive))invalid("Nonfinite or nonpositive element coefficient");
  for(let i=1;i<path.length;i++){const a=free[path[i-1]],b=free[path[i]];if(a>=0){k[a][a]+=ke;mass[a]+=me;}if(b>=0){k[b][b]+=ke;mass[b]+=me;}if(a>=0&&b>=0){k[a][b]-=ke;k[b][a]-=ke;}}
 }
 if(!mass.every(finitePositive)||!k.every(r=>r.every(Number.isFinite)))invalid("Nonfinite assembled stiffness or nonpositive mass");
 const scale=Math.max(...k.map((r,i)=>r[i]/mass[i]));if(!finitePositive(scale))invalid("Invalid mass-scaled operator");
 const roots=Float64Array.from(mass,Math.sqrt);
 const B=k.map((r,i)=>Float64Array.from(r,(v,j)=>v/Math.sqrt(scale)/roots[i]/Math.sqrt(scale)/roots[j]));
 if(!B.every((r,i)=>finitePositive(r[i])&&r.every(Number.isFinite)))invalid("Nonfinite mass-scaled operator");
 // Symmetrize roundoff only. Retain unmodified matrix for residual checks.
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const v=(B[i][j]+B[j][i])/2;B[i][j]=B[j][i]=v;}
 const A=B.map(r=>r.slice()),V=Array.from({length:n},(_,i)=>Float64Array.from({length:n},(_,j)=>i===j?1:0));let off=Infinity,sweeps=0;
 for(;sweeps<maxSweeps;){
  sweeps++;
  for(let p=0;p<n;p++)for(let q=p+1;q<n;q++){const x=A[p][q];if(Math.abs(x)<=tol)continue;
   const tau=(A[q][q]-A[p][p])/(2*x),t=(tau>=0?1:-1)/(Math.abs(tau)+Math.hypot(1,tau)),c=1/Math.hypot(1,t),s=t*c;
   const pp=A[p][p],qq=A[q][q];A[p][p]=pp-t*x;A[q][q]=qq+t*x;A[p][q]=A[q][p]=0;
   for(let i=0;i<n;i++){if(i!==p&&i!==q){const a=A[i][p],b=A[i][q];A[i][p]=A[p][i]=c*a-s*b;A[i][q]=A[q][i]=s*a+c*b;}
    const a=V[i][p],b=V[i][q];V[i][p]=c*a-s*b;V[i][q]=s*a+c*b;}
  }
  off=0;for(let p=0;p<n;p++)for(let q=p+1;q<n;q++)off=Math.max(off,Math.abs(A[p][q]));
  if(!Number.isFinite(off))invalid("Nonfinite Jacobi iteration");if(off<=tol)break;
 }
 if(!(off<=tol))invalid("Graph eigensolve did not converge; increase sweeps");
 const eig=A.map((r,i)=>r[i]);if(!eig.every(Number.isFinite))invalid("Nonfinite eigenspectrum");
 const sorted=Array.from({length:n},(_,i)=>i).sort((a,b)=>eig[a]-eig[b]);
 const vector=(j:number)=>Float64Array.from({length:n},(_,i)=>V[i][j]);
 let nullResidual=0,orthogonality=0;
 const basis:Float64Array[]=[];
 if(closed){const j=sorted[0],z=vector(j),rootNorm=norm(roots),constant=Float64Array.from(roots,x=>x/rootNorm);nullResidual=norm(B.map(r=>dot(r,z)));
  if(!Number.isFinite(nullResidual)||!finitePositive(rootNorm)||Math.abs(dot(z,z)-1)>GRAPH_QUALITY.orthogonality||Math.abs(eig[j])>1e-10||nullResidual>1e-10||Math.abs(1-Math.abs(dot(z,constant)))>GRAPH_QUALITY.orthogonality)invalid("Closed graph constant-pressure zero mode invalid");
  basis.push(z);
 }
 // A numerically indistinguishable positive/negative/null eigenvalue is not a frequency.
 if(!(eig[sorted[start]]>1e-12))invalid("Positive pressure modes not separated from numerical zero");
 const frequencies:number[]=[],residuals:number[]=[],physicalResiduals:number[]=[];
 for(const j of sorted.slice(start,start+count)){
  const theta=eig[j],x=vector(j),y=Float64Array.from(B,r=>dot(r,x)),r=Float64Array.from(y,(v,i)=>v-theta*x[i]);
  orthogonality=Math.max(orthogonality,Math.abs(dot(x,x)-1),...basis.map(v=>Math.abs(dot(x,v))));basis.push(x);
  const relative=norm(r)/(norm(y)+Math.abs(theta)*norm(x));
  // Legacy generalized residual ||Kp-lambda Mp||/||Kp||, computed
  // in the scaled system to avoid squaring dimensional quantities.
  const maxRoot=Math.max(...roots),physical=norm(r.map((v,i)=>v*(roots[i]/maxRoot)))/norm(y.map((v,i)=>v*(roots[i]/maxRoot)));
  const f=Math.sqrt(theta)*Math.sqrt(scale)/(2*Math.PI);
  if(!finitePositive(f)||!Number.isFinite(relative)||relative>GRAPH_QUALITY.residual||!Number.isFinite(physical)||physical>GRAPH_QUALITY.residual||!Number.isFinite(orthogonality)||orthogonality>GRAPH_QUALITY.orthogonality)invalid("Pressure eigenmode residual, orthogonality or frequency failed");
  frequencies.push(f);residuals.push(relative);physicalResiduals.push(physical);
 }
 return {n,closed,frequencies,residual:Math.max(...residuals),physicalResidual:Math.max(...physicalResiduals),orthogonality,nullResidual,sweeps};
}
export function graphModes(graph:AcousticGraph,count:number,tol:number,maxSweeps:number):EngineeringResult {
 if(!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.edges)||!graph.nodes.length||!graph.edges.length)throw Error("Graph requires nodes and edges");
 if(!Number.isSafeInteger(count)||count<1||count>16||!finitePositive(tol)||!Number.isSafeInteger(maxSweeps)||maxSweeps<1||maxSweeps>150)invalid("Invalid numerical controls");
 const effective=Math.min(tol,GRAPH_QUALITY.tolerance);
 // Bound before either assembly; both meshes must be independently solvable.
 const refinedDofs=graph.nodes.filter(n=>n?.condition!=="open").length+graph.edges.reduce((s,e)=>s+2*(e?.elements??NaN)-1,0);
 if(refinedDofs>GRAPH_QUALITY.maxDofs)invalid("Requested mesh and 2× refinement must each fit 360 free pressure DOFs");
 const coarse=solve(graph,count,effective,maxSweeps,1),fine=solve(graph,count,effective,maxSweeps,2);
 const change=Math.max(...coarse.frequencies.map((f,i)=>Math.abs(f/fine.frequencies[i]-1)));
 if(!Number.isFinite(change)||change>GRAPH_QUALITY.meshChange)invalid("Requested modes fail 1% mesh refinement agreement; increase resolution or reduce mode count");
 const values:EngineeringResult["values"]={nodes:graph.nodes.length,edges:graph.edges.length,pressure_dofs:coarse.n,refined_pressure_dofs:fine.n,zero_modes:coarse.closed?1:0,fundamental_hz:coarse.frequencies[0],maximum_eigen_residual:Math.max(coarse.physicalResidual,fine.physicalResidual),maximum_scaled_eigen_residual:Math.max(coarse.residual,fine.residual),maximum_orthogonality_error:Math.max(coarse.orthogonality,fine.orthogonality),maximum_null_residual:Math.max(coarse.nullResidual,fine.nullResidual),maximum_relative_mesh_change:change,requested_tolerance:tol,effective_tolerance:effective,sweeps:coarse.sweeps,refined_sweeps:fine.sweeps,positive_modes:count,numerical_quality:GRAPH_QUALITY.version};
 coarse.frequencies.forEach((f,i)=>values["mode_"+(i+1)+"_hz"]=f);
 return {values,warnings:["Lossless metric-graph P1 pressure FEM, lumped acoustic mass, natural junction volume-flow conservation; frequency only, no lock-in or fatigue inference.","Numerical checks passed on requested and doubled mesh; not physical or operating engineering qualification.",...(effective<tol?["Requested eigen tolerance tightened by solver to "+effective+"."]:[])],series:[{label:"Branch network modes (Hz)",x:coarse.frequencies.map((_,i)=>i+1),y:coarse.frequencies}]};
}
export function validGraphNumerics(result:EngineeringResult,count:number,tol:number):boolean{
 const v=result.values,within=(x:unknown,max:number)=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=max;
 if(!Number.isSafeInteger(count)||count<1||count>16||!finitePositive(tol)||v.numerical_quality!==GRAPH_QUALITY.version||v.positive_modes!==count||v.requested_tolerance!==tol||v.effective_tolerance!==Math.min(tol,GRAPH_QUALITY.tolerance)||!within(v.maximum_eigen_residual,GRAPH_QUALITY.residual)||!within(v.maximum_scaled_eigen_residual,GRAPH_QUALITY.residual)||!within(v.maximum_orthogonality_error,GRAPH_QUALITY.orthogonality)||!within(v.maximum_null_residual,1e-10)||!within(v.maximum_relative_mesh_change,GRAPH_QUALITY.meshChange)||v.lof!==undefined||v.frequency_ratio!==undefined||v.excitation_hz!==undefined||![0,1].includes(Number(v.zero_modes))||typeof v.pressure_dofs!=="number"||!Number.isSafeInteger(v.pressure_dofs)||v.pressure_dofs-Number(v.zero_modes)<count||typeof v.refined_pressure_dofs!=="number"||!Number.isSafeInteger(v.refined_pressure_dofs)||v.refined_pressure_dofs<=v.pressure_dofs||v.refined_pressure_dofs>GRAPH_QUALITY.maxDofs)return false;
 for(let i=1;i<=count;i++){const f=v["mode_"+i+"_hz"];if(typeof f!=="number"||!finitePositive(f)||(i>1&&f<Number(v["mode_"+(i-1)+"_hz"])))return false;}
 return v.fundamental_hz===v.mode_1_hz&&Object.keys(v).filter(k=>/^mode_\d+_hz$/.test(k)).length===count;
}
export function branchedAcoustic(v:FieldValues){let g:AcousticGraph;try{g=JSON.parse(String(v.graph_json));}catch{throw Error("Invalid graph JSON");}return graphModes(g,integer(v,"modes",1,16),number(v,"tolerance",0,true),integer(v,"sweeps",1,150));}
