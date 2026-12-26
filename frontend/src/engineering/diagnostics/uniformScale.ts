// R23 diagnostic only. Fixed synthetic single uniform simply-supported beam.
// Analytic sine eigenbasis of the *discrete* Dirichlet second-difference operator;
// EB stiffness is its square. No dense matrix, arbitrary geometry or response engine.
import {bindingSha256,canonicalBinding} from '../../workspace/sourceBindingDigest.ts';
export const SCALE_TIERS=[1000,5000,10000] as const;
export type ScaleTier=typeof SCALE_TIERS[number];
export const SCALE_BENCHMARK=Object.freeze({lengthM:20,odM:.1683,wallM:.00711,youngPa:200e9,metalDensityKgM3:7850,fluidDensityKgM3:998,support:'simply supported ends',plane:'one transverse displacement only'});
export type ScaleInput={freeDof:number;reviewed:boolean;fixture:'R23-synthetic-uniform-pinned'};
export const scaleDigest=(input:ScaleInput)=>bindingSha256(canonicalBinding({input,fixture:SCALE_BENCHMARK,method:'CFDEI-R23-FD-sine/1'}));
export function solveUniformScale(input:ScaleInput){
 if(input.fixture!=='R23-synthetic-uniform-pinned'||input.reviewed!==true)throw Error('Review the fixed synthetic one-span benchmark scope first');
 if(!SCALE_TIERS.includes(input.freeDof as ScaleTier))throw Error('Only declared 1,000 / 5,000 / 10,000 free scalar DOF tiers; no silent mesh truncation');
 const started=performance.now(),n=input.freeDof,L=SCALE_BENCHMARK.lengthM,h=L/(n+1),D=SCALE_BENCHMARK.odM,t=SCALE_BENCHMARK.wallM,b=D-2*t;
 const A=Math.PI*t*(D-t),I=Math.PI/64*(D**2-b**2)*(D**2+b**2),mu=A*SCALE_BENCHMARK.metalDensityKgM3+(Math.PI*b*b/4)*SCALE_BENCHMARK.fluidDensityKgM3;
 // Mass-normalized eigenvectors, one scalar DOF per interior grid point, endpoints zero.
 const vecs=Array.from({length:3},()=>new Float64Array(n+2));
 const modes=vecs.map((q,k)=>{
  const mode=k+1,angle=mode*Math.PI/(n+1),norm=Math.sqrt(2/(mu*L));
  for(let i=1;i<=n;i++)q[i]=norm*Math.sin(i*angle);
  let energy=0,mass=0;for(let i=1;i<=n+1;i++){energy+=(q[i]-q[i-1])**2;mass+=q[i]**2}
  // Compute the eigenvalue from assembled Rayleigh energy, not continuum's frequency.
  const lambda=energy/mass,h2=h*h,lambdaM2=lambda/h2;
  let r2=0;for(let i=1;i<=n;i++){const aq=2*q[i]-q[i-1]-q[i+1];r2+=(aq-lambda*q[i])**2}
  const residual=Math.sqrt(r2/mass)/lambda;
  const frequencyHz=Math.sqrt(SCALE_BENCHMARK.youngPa*I/mu)*lambdaM2/(2*Math.PI);
  if(!Number.isFinite(residual)||residual>5e-6||!Number.isFinite(frequencyHz)||frequencyHz<=0)throw Error('Sparse dimensionless Laplacian eigenpair residual gate failed');
  return {mode,frequencyHz,dimensionlessRayleighEigenvalue:lambda,relativeLaplacianResidual:residual,modeMassKg:mu*h*mass};
 });
 let orthogonality=0;for(let k=0;k<vecs.length;k++)for(let j=0;j<k;j++){let dot=0;for(let i=1;i<=n;i++)dot+=vecs[k][i]*vecs[j][i];orthogonality=Math.max(orthogonality,Math.abs(dot*mu*h));}
 if(orthogonality>1e-9||modes.some(m=>Math.abs(m.modeMassKg-1)>1e-9))throw Error('Discrete mass-orthogonality gate failed');
 const allocatedBytes=vecs.reduce((s,v)=>s+v.byteLength,0),elapsedMs=performance.now()-started;
 if(allocatedBytes>1048576||elapsedMs>5000)throw Error('Frozen diagnostic allocation/time envelope exceeded');
 return {schema:'CFDEI-R23-uniform-scale/1',status:'REVIEW_ONLY' as const,sourceDigest:scaleDigest(input),input:{...input},fixture:SCALE_BENCHMARK,physicalSpanCount:1,physicalSupportCount:2,authoredJoints:null,analysisNodes:n+2,intervals:n+1,freeScalarDof:n,constrainedScalarDof:2,meshStepM:h,steelAreaM2:A,inertiaM4:I,massKgM:mu,totalPhysicalMassKg:mu*L,discreteMassSumKg:mu*h*(n+1),modes,orthogonality,allocatedBytes,elapsedMs,limitations:['Synthetic single straight uniform simply-supported span, one transverse scalar DOF per interior node. Not authored branched geometry.','Sine eigenvectors exactly represent the discrete Dirichlet second-difference operator; Rayleigh eigenvalues give EB squared-operator frequencies. Reported residual is of the normalized Laplacian eigenpair, not a general frame stiffness matrix.','No general sparse eigensolver, junctions, fitting flexibility, shear, damping, axial prestress, contact, dynamic fluid interaction, source binding, load response, or engineering qualification.','Explicit typed-array bytes only, not whole-browser memory. Fixture uses independently reviewed synthetic benchmark values.']};
}
export type UniformScaleReceipt=ReturnType<typeof solveUniformScale>;
