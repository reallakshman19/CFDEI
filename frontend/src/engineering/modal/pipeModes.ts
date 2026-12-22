// Bounded uniform circular Euler–Bernoulli beam, one selected bending plane.
// All numerical coordinates are nondimensional x/L and DOFs [w,L*theta].
// Physical stiffness EI/L^3 and consistent mass m' L are factored out;
// lambda_phys = lambda_nd EI/(m' L^4). No SVG or native solver dependency.
import {zeros,dot,multiply} from "../linear.ts";
import type {EngineeringReview} from "../geometry/supportMapping.ts";
export const PIPE_MODAL_REVISION="FIT-pipe-EB/1";
export const RESIDUAL_LIMIT=1e-6,CONVERGENCE_LIMIT=.01;
export type Vector={x:number;y:number;z:number};
export type ModalRestraint={id:string;stationM:number;condition:"pin"|"clamp"|"spring";stiffnessNPerM?:number;basis:string;source:"manual"|"UXML-review";sourceReview?:EngineeringReview};
export type ModalScenario={
 schema:"CFDEI-pipe-modal-scenario/1";geometryId:string;geometryRevision:number;scenarioRevision:number;
 span:{segmentId:string;startStationM:number;endStationM:number;lengthM:number;sourceDigest?:string;tangent:Vector};
 plane:Vector;sectionSI:{odM:number;wallM:number};materialSI:{youngPa:number;metalDensityKgM3:number};
 massBasis:{kind:"dry"|"filled";fluidDensityKgM3?:number};restraintsSI:ModalRestraint[];
 mesh:{maxElements:32|64};engagement:"explicit-equivalent-bilateral";
};
export type ModalLevel={elements:number;freeDofs:number;modeHz:number;residual:number;sweeps:number;nodesM:number[];normalizedDisplacement:number[]};
export type ModalSolution={solverRevision:typeof PIPE_MODAL_REVISION;modeHz:number;section:{idM:number;areaM2:number;inertiaM4:number};mass:{metalKgM:number;fluidKgM:number;totalKgM:number};mesh:ModalLevel[];residual:number;convergence:number;warnings:string[]};
export type ModalReceipt={schema:"CFDEI-pipe-modal-receipt/1";runId:string;scenario:ModalScenario;scenarioKey:string;solverRevision:typeof PIPE_MODAL_REVISION;status:"completed"|"unassessed"|"cancelled";solution?:ModalSolution;reason?:string;solveMs?:number};
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const positive=(x:unknown)=>finite(x)&&x>0;
const norm=(x:Vector)=>Math.hypot(x.x,x.y,x.z);
const product=(a:Vector,b:Vector)=>a.x*b.x+a.y*b.y+a.z*b.z;
const reject=(m:string):never=>{throw Error("PIPE_MODAL_UNASSESSED: "+m);};
function axis(v:Vector){if(!v||![v.x,v.y,v.z].every(finite)||Math.abs(norm(v)-1)>1e-7)reject("Provide a normalized explicit tangent and transverse plane direction");}
export function validateScenario(s:ModalScenario){
 if(!s||s.schema!=="CFDEI-pipe-modal-scenario/1"||s.engagement!=="explicit-equivalent-bilateral"||!s.geometryId||!Number.isSafeInteger(s.geometryRevision)||s.geometryRevision<0||!Number.isSafeInteger(s.scenarioRevision)||s.scenarioRevision<0)reject("Current geometry/scenario revision and explicit equivalent operating basis are required");
 const {lengthM:L,startStationM:a,endStationM:b,tangent}=s.span, {odM:D,wallM:t}=s.sectionSI,{youngPa:E,metalDensityKgM3:rho}=s.materialSI;
 if(!s.span.segmentId||!positive(L)||!finite(a)||a<0||!finite(b)||Math.abs(b-a-L)>1e-8*Math.max(L,1)||!positive(D)||!positive(t)||D<=2*t||!positive(E)||!positive(rho))reject("Require positive physical length, circular OD, wall, Young modulus and metal density");
 // Numerical envelope, not a material catalogue or code qualification.
 if(L<.001||L>1000||D<.0001||D>10||t/D<1e-5||E<1e6||E>1e13||rho<1||rho>1e5)reject("Dimensions or material outside bounded numerical domain");
 axis(tangent);axis(s.plane);if(Math.abs(product(tangent,s.plane))>1e-7)reject("Selected transverse displacement must be perpendicular to pipe tangent");
 if(!["dry","filled"].includes(s.massBasis.kind)||s.massBasis.kind==="filled"&&(!positive(s.massBasis.fluidDensityKgM3)||s.massBasis.fluidDensityKgM3!>1e5)||s.massBasis.kind==="dry"&&s.massBasis.fluidDensityKgM3!==undefined)reject("Specify dry (no fluid) or filled with explicit positive fluid density");
 if(![32,64].includes(s.mesh.maxElements))reject("Choose 8/16/32 or 8/16/32/64 bounded mesh");
 if(!Array.isArray(s.restraintsSI)||!s.restraintsSI.length||s.restraintsSI.length>9)reject("Enter explicit boundary restraints; at most nine distinct stations");
 const rows=[...s.restraintsSI].sort((a,b)=>a.stationM-b.stationM);
 if(new Set(rows.map(r=>r.id)).size!==rows.length)reject("Duplicate restraint identity");
 for(let i=0;i<rows.length;i++){
   const r=rows[i];
   if(!r.id||!finite(r.stationM)||r.stationM<0||r.stationM>L||!r.basis?.trim()||!["manual","UXML-review"].includes(r.source)||!["pin","clamp","spring"].includes(r.condition))reject("Invalid station, restraint condition or operating basis");
   if(r.condition==="spring"?(!finite(r.stiffnessNPerM)||r.stiffnessNPerM<0):r.stiffnessNPerM!==undefined)reject("Only a spring has an explicit nonnegative stiffness in N/m");
   if(r.source==="UXML-review"){
     const q=r.sourceReview;
     if(!q||q.schema!=="CFDEI-restraint-review/1"||q.geometryId!==s.geometryId||q.geometryRevision!==s.geometryRevision||q.sourceDigest!==s.span.sourceDigest||q.hostId!==s.span.segmentId||Math.abs(q.stationM-s.span.startStationM-r.stationM)>1e-8||Math.abs(product(q.transverse,s.plane)-1)>1e-7||q.engagement!=="approved-equivalent-bilateral"||q.condition!==({pin:"pinned-translation",clamp:"clamped",spring:"bilateral-spring"} as const)[r.condition]||q.stiffnessNPerM!==r.stiffnessNPerM||q.basis!==r.basis)reject("Source restraint requires independent current review matching the selected span, plane and condition");
   }
   if(i&&r.stationM-rows[i-1].stationM<1e-4*L)reject("Coincident/near-coincident restraints: reconcile into one explicit condition at this station");
   if(r.stationM>0&&r.stationM<1e-4*L||r.stationM<L&&L-r.stationM<1e-4*L)reject("Support station too close to endpoint for bounded mesh; use exact endpoint or revise");
 }
 const engaged=rows.filter(r=>r.condition!=="spring"||r.stiffnessNPerM!>0);
 // Rigid translation and rigid rotation span w=a+b*x. A clamp fixes
 // both; otherwise at least two distinct nonzero transverse constraints.
 if(!engaged.some(r=>r.condition==="clamp")&&engaged.length<2)reject("Insufficient independent restraints: rigid translation/rotation remains");
 return rows;
}
const matrix=(n:number)=>Array.from({length:n},()=>zeros(n));
function factor(A:Float64Array[]){
 const n=A.length,L=matrix(n);
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
  let v=A[i][j];for(let k=0;k<j;k++)v-=L[i][k]*L[j][k];
  if(i===j){if(!finite(v)||v<=0)reject("Stiffness is singular or numerically non-positive");L[i][j]=Math.sqrt(v);}
  else L[i][j]=v/L[j][j];
 }
 return L;
}
function forward(L:Float64Array[],rhs:Float64Array){
 const y=zeros(L.length);for(let i=0;i<L.length;i++){let v=rhs[i];for(let j=0;j<i;j++)v-=L[i][j]*y[j];y[i]=v/L[i][i];}return y;
}
function backward(L:Float64Array[],rhs:Float64Array){
 const y=zeros(L.length);for(let i=L.length-1;i>=0;i--){let v=rhs[i];for(let j=i+1;j<L.length;j++)v-=L[j][i]*y[j];y[i]=v/L[i][i];}return y;
}
// For K=LL^T, C=L^-1 M L^-T is symmetric positive definite.
// Its largest eigenvalue is 1/lambda_1; cyclic Jacobi diagonalization
// avoids relying on an initial vector's projection onto the first mode.
function lowest(K:Float64Array[],M:Float64Array[]){
 const n=K.length,L=factor(K),A=matrix(n);
 for(let j=0;j<n;j++){const col=forward(L,Float64Array.from(M,r=>r[j]));for(let i=0;i<n;i++)A[i][j]=col[i];}
 const C=A.map(row=>forward(L,row));
 for(let i=0;i<n;i++)for(let j=0;j<i;j++)C[i][j]=C[j][i]=(C[i][j]+C[j][i])/2;
 const scale=Math.max(...C.map((r,i)=>Math.abs(r[i])));
 if(!positive(scale))reject("Invalid transformed mass matrix");
 for(const row of C)for(let j=0;j<n;j++)row[j]/=scale;
 const V=matrix(n);for(let i=0;i<n;i++)V[i][i]=1;
 let max=Infinity,sweeps=0;
 for(;sweeps<60;sweeps++){
  max=0;
  for(let p=0;p<n;p++)for(let q=p+1;q<n;q++){
   const x=C[p][q];max=Math.max(max,Math.abs(x));if(Math.abs(x)<=1e-14)continue;
   const tau=(C[q][q]-C[p][p])/(2*x),t=(tau>=0?1:-1)/(Math.abs(tau)+Math.hypot(1,tau)),c=1/Math.hypot(1,t),s=t*c;
   C[p][p]-=t*x;C[q][q]+=t*x;C[p][q]=C[q][p]=0;
   for(let i=0;i<n;i++){
    if(i!==p&&i!==q){const a=C[i][p],b=C[i][q];C[i][p]=C[p][i]=c*a-s*b;C[i][q]=C[q][i]=s*a+c*b;}
    const a=V[i][p],b=V[i][q];V[i][p]=c*a-s*b;V[i][q]=s*a+c*b;
   }
  }
  if(max<=1e-14)break;
 }
 if(max>1e-14)reject("Symmetric eigensolve did not converge");
 let j=0;for(let i=1;i<n;i++)if(C[i][i]>C[j][j])j=i;
 const reciprocal=C[j][j]*scale;if(!positive(reciprocal))reject("No positive bending eigenvalue");
 const x=backward(L,Float64Array.from(V,r=>r[j]));
 const mx=multiply(M,x),kx=multiply(K,x),lambda=dot(x,kx)/dot(x,mx);
 const r=Float64Array.from(kx,(v,i)=>v-lambda*mx[i]);
 const residual=Math.sqrt(dot(r,r))/(Math.sqrt(dot(kx,kx))+Math.abs(lambda)*Math.sqrt(dot(mx,mx)));
 if(!positive(lambda)||!finite(residual)||residual>RESIDUAL_LIMIT)reject("Normalized free-DOF eigen residual exceeds "+RESIDUAL_LIMIT+" ("+residual+")");
 if(Math.abs(lambda*reciprocal-1)>1e-6)reject("Reciprocal eigenvalue and Rayleigh quotient disagree");
 return {x,lambda,residual,sweeps:sweeps+1};
}
function initialMesh(L:number,rows:ModalRestraint[]){
 const stations=[0,...rows.map(r=>r.stationM/L).filter(x=>x>0&&x<1),1],intervals=stations.length-1;
 if(intervals>8)reject("More than eight station intervals; refine scope, not mesh cap");
 const counts=Array(intervals).fill(1);
 for(let k=intervals;k<8;k++){let i=0;for(let j=1;j<intervals;j++)if((stations[j+1]-stations[j])/counts[j]>(stations[i+1]-stations[i])/counts[i])i=j;counts[i]++;}
 const nodes=[0];for(let i=0;i<intervals;i++)for(let j=1;j<=counts[i];j++)nodes.push(j===counts[i]?stations[i+1]:stations[i]+(stations[i+1]-stations[i])*j/counts[i]);
 return nodes;
}
function refined(nodes:number[]){return [...nodes.slice(0,-1).flatMap((x,i)=>[x,(x+nodes[i+1])/2]),1];}
function solveLevel(nodes:number[],rows:ModalRestraint[],L:number,EI:number,mass:number):ModalLevel{
 const n=2*nodes.length,K=matrix(n),M=matrix(n),fixed=new Set<number>();
 for(let e=0;e<nodes.length-1;e++){
  const h=nodes[e+1]-nodes[e],h2=h*h,k=1/h**3,m=h/420;
  const ke=[[12,6*h,-12,6*h],[6*h,4*h2,-6*h,2*h2],[-12,-6*h,12,-6*h],[6*h,2*h2,-6*h,4*h2]];
  const me=[[156,22*h,54,-13*h],[22*h,4*h2,13*h,-3*h2],[54,13*h,156,-22*h],[-13*h,-3*h2,-22*h,4*h2]];
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){K[2*e+i][2*e+j]+=k*ke[i][j];M[2*e+i][2*e+j]+=m*me[i][j];}
 }
 for(const row of rows){
  const j=nodes.findIndex(x=>Math.abs(x-row.stationM/L)<=1e-12);
  if(j<0)reject("Mandatory support station missing from mesh");
  if(row.condition==="clamp"){fixed.add(2*j);fixed.add(2*j+1);}
  else if(row.condition==="pin")fixed.add(2*j);
  else{const k=row.stiffnessNPerM!*L**3/EI;if(!finite(k)||k>1e10)reject("Spring exceeds bounded nondimensional stiffness; select explicitly justified pin instead");K[2*j][2*j]+=k;}
 }
 const free=Array.from({length:n},(_,i)=>i).filter(i=>!fixed.has(i));
 if(free.length<1)reject("No free DOFs");
 const sub=(a:Float64Array[])=>free.map(i=>Float64Array.from(free,j=>a[i][j]));
 const mode=lowest(sub(K),sub(M)),u=zeros(n);free.forEach((i,j)=>u[i]=mode.x[j]);
 const disp=nodes.map((_,i)=>u[2*i]);const peak=Math.max(...disp.map(Math.abs));if(!positive(peak))reject("No transverse displacement in first eigenvector");
 const sign=disp.find(x=>Math.abs(x)>peak*.01)!<0?-1:1;
 const hz=Math.sqrt(mode.lambda*EI/(mass*L**4))/(2*Math.PI);if(!positive(hz))reject("Invalid dimensional frequency");
 return {elements:nodes.length-1,freeDofs:free.length,modeHz:hz,residual:mode.residual,sweeps:mode.sweeps,nodesM:nodes.map(x=>x*L),normalizedDisplacement:disp.map(x=>x===0?0:sign*x/peak)};
}
export function pipeModes(s:ModalScenario,progress?:(completed:number,total:number)=>void):ModalSolution{
 const rows=validateScenario(s),{lengthM:L}=s.span,{odM:D,wallM:t}=s.sectionSI,{youngPa:E,metalDensityKgM3:rho}=s.materialSI;
 const d=D-2*t,A=Math.PI*t*(D-t),I=Math.PI*(D-d)*(D+d)*(D*D+d*d)/64,metal=rho*A,fluid=s.massBasis.kind==="filled"?s.massBasis.fluidDensityKgM3!*Math.PI*d*d/4:0,mass=metal+fluid;
 if(![A,I,metal,mass].every(positive))reject("Invalid section/mass");
 const levels:ModalLevel[]=[];let nodes=initialMesh(L,rows);const total=s.mesh.maxElements===64?4:3;
 for(let i=0;i<total;i++){levels.push(solveLevel(nodes,rows,L,E*I,mass));progress?.(i+1,total);nodes=refined(nodes);}
 const changes=levels.slice(1).map((r,i)=>Math.abs(r.modeHz-levels[i].modeHz)/r.modeHz),convergence=Math.max(...changes);
 if(convergence>CONVERGENCE_LIMIT)reject("Mesh convergence >1% across 8/16/32(/64) levels; refine/review support geometry");
 const last=levels[levels.length-1];
 return {solverRevision:PIPE_MODAL_REVISION,modeHz:last.modeHz,section:{idM:d,areaM2:A,inertiaM4:I},mass:{metalKgM:metal,fluidKgM:fluid,totalKgM:mass},mesh:levels,residual:Math.max(...levels.map(x=>x.residual)),convergence,warnings:["Uniform straight circular Euler–Bernoulli bending in one selected plane. No shear/rotary inertia, axial load, pressure stress, local support compliance, damping, gap/contact, preload, friction, elbows, branches or coupled fluid response.",...(L/D<10?["Span/OD <10: shear and three-dimensional effects may be significant; model is a bounded mathematical estimate."]:[])]};
}
