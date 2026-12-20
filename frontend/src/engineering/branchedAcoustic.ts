import {number,integer,type FieldValues,type EngineeringResult} from "./values.ts";
import {zeros} from "./linear.ts";
type GraphNode={id:string;condition:"junction"|"open"|"rigid"};
type Edge={from:string;to:string;length_m:number;area_m2:number;density_kg_m3:number;sound_m_s:number;elements:number};
export type AcousticGraph={nodes:GraphNode[];edges:Edge[]};
// Mass-lumped P1 pressure finite elements on a metric graph. At a junction,
// pressure is shared and the variational equations enforce summed volume flow.
export function graphModes(graph:AcousticGraph,count:number,tol:number,maxSweeps:number):EngineeringResult {
 if(!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.edges)||!graph.nodes.length||!graph.edges.length)throw Error("Graph requires nodes and edges");
 const nodes=graph.nodes,edges=graph.edges,ids=new Map<string,number>();
 for(let i=0;i<nodes.length;i++){const n=nodes[i];if(!n||typeof n.id!=="string"||!n.id||ids.has(n.id)||!["junction","open","rigid"].includes(n.condition))throw Error("Invalid or duplicate acoustic node");ids.set(n.id,i);}
 const degree=nodes.map(()=>0),adj=nodes.map(()=>new Set<number>());let nAll=nodes.length;
 const discretized:{ids:number[];edge:Edge}[]=[];
 for(const e of edges){const a=ids.get(e?.from),b=ids.get(e?.to);if(a===undefined||b===undefined||a===b||![e.length_m,e.area_m2,e.density_kg_m3,e.sound_m_s].every(x=>typeof x==="number"&&Number.isFinite(x)&&x>0)||!Number.isInteger(e.elements)||e.elements<1)throw Error("Invalid acoustic edge");
  degree[a]++;degree[b]++;adj[a].add(b);adj[b].add(a);const path=[a];for(let j=1;j<e.elements;j++)path.push(nAll++);path.push(b);discretized.push({ids:path,edge:e});}
 if(nodes.some((n,i)=>degree[i]===0||(n.condition==="junction"&&degree[i]<2)||(n.condition==="rigid"&&degree[i]!==1)))throw Error("Junction/rigid end degree inconsistent with graph");
 let seen=new Set([0]),queue=[0];while(queue.length){for(const v of adj[queue.pop()!])if(!seen.has(v)){seen.add(v);queue.push(v);}}if(seen.size!==nodes.length)throw Error("Acoustic network is disconnected");
 const free=new Int32Array(nAll).fill(-1);let n=0;
 for(let i=0;i<nAll;i++)if(i>=nodes.length||nodes[i].condition!=="open")free[i]=n++;
 if(n<1)throw Error("No free pressure degrees of freedom; refine edges");
 // Dense eigensolve is explicitly scoped, not an unlimited graph backend.
 if(n>360)throw Error("Graph has more than 360 free pressure DOFs; use fewer elements for this dense prototype");
 const k=Array.from({length:n},()=>zeros(n)),mass=zeros(n);
 for(const {ids:path,edge:e} of discretized){const h=e.length_m/e.elements,ke=e.area_m2/(e.density_kg_m3*h),me=e.area_m2*h/(2*e.density_kg_m3*e.sound_m_s**2);
  for(let i=1;i<path.length;i++){const a=free[path[i-1]],b=free[path[i]];if(a>=0){k[a][a]+=ke;mass[a]+=me;}if(b>=0){k[b][b]+=ke;mass[b]+=me;}if(a>=0&&b>=0){k[a][b]-=ke;k[b][a]-=ke;}}
 }
 const scale=Math.max(...k.map((r,i)=>r[i]/mass[i]));const A=k.map((r,i)=>Float64Array.from(r,(v,j)=>v/Math.sqrt(mass[i]*mass[j])/scale));
 const V=Array.from({length:n},(_,i)=>Float64Array.from({length:n},(_,j)=>i===j?1:0));let off=Infinity,sweeps=0;
 for(;sweeps<maxSweeps;sweeps++){
  off=0;for(let p=0;p<n;p++)for(let q=p+1;q<n;q++){const x=A[p][q];off=Math.max(off,Math.abs(x));if(Math.abs(x)<=tol)continue;
   const tau=(A[q][q]-A[p][p])/(2*x),t=(tau>=0?1:-1)/(Math.abs(tau)+Math.hypot(1,tau)),c=1/Math.hypot(1,t),s=t*c;
   const pp=A[p][p],qq=A[q][q];A[p][p]=pp-t*x;A[q][q]=qq+t*x;A[p][q]=A[q][p]=0;
   for(let i=0;i<n;i++){if(i!==p&&i!==q){const a=A[i][p],b=A[i][q];A[i][p]=A[p][i]=c*a-s*b;A[i][q]=A[q][i]=s*a+c*b;}
    const a=V[i][p],b=V[i][q];V[i][p]=c*a-s*b;V[i][q]=s*a+c*b;}
  }if(off<=tol)break;
 }
 if(off>tol)throw Error("Graph eigensolve did not converge; increase sweeps or reduce resolution");
 const closed=!nodes.some(n=>n.condition==="open"),sorted=Array.from({length:n},(_,i)=>i).sort((a,b)=>A[a][a]-A[b][b]);
 const start=closed?1:0;if(closed&&Math.abs(A[sorted[0]][sorted[0]])>Math.max(1e-10,100*tol))throw Error("Closed graph did not recover constant pressure mode");
 const chosen=sorted.slice(start,start+count);if(!chosen.length)throw Error("No positive-frequency modes");
 const frequencies=chosen.map(j=>Math.sqrt(Math.max(0,A[j][j]*scale))/(2*Math.PI));
 const residuals=chosen.map(j=>{const lam=A[j][j]*scale,x=Float64Array.from({length:n},(_,i)=>V[i][j]/Math.sqrt(mass[i]));let r2=0,k2=0;for(let i=0;i<n;i++){let y=0;for(let a=0;a<n;a++)y+=k[i][a]*x[a];r2+=(y-lam*mass[i]*x[i])**2;k2+=y*y;}return Math.sqrt(r2/Math.max(k2,1e-30));});
 const values:EngineeringResult["values"]={nodes:nodes.length,edges:edges.length,pressure_dofs:n,zero_modes:closed?1:0,fundamental_hz:frequencies[0],maximum_eigen_residual:Math.max(...residuals),sweeps:sweeps+1};frequencies.forEach((f,i)=>values["mode_"+(i+1)+"_hz"]=f);
 return {values,warnings:["Lossless metric-graph P1 pressure FEM, lumped acoustic mass, natural junction volume-flow conservation; frequency only, no lock-in or fatigue inference.",...(chosen.length<count?["Available positive modes fewer than requested."]:[])],series:[{label:"Branch network modes (Hz)",x:frequencies.map((_,i)=>i+1),y:frequencies}]};
}
export function branchedAcoustic(v:FieldValues){let g:AcousticGraph;try{g=JSON.parse(String(v.graph_json));}catch{throw Error("Invalid graph JSON");}return graphModes(g,integer(v,"modes",1,16),number(v,"tolerance",0,true),integer(v,"sweeps",1,150));}
