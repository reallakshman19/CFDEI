// R09 provisional matrix-level diagnostic; no source frame, stress, damping,
// load, fatigue or design authority inferred. SI translational DOFs only.
export type Cx=[number,number];export type Vec=[number,number,number];export type RealMatrix=number[][];export type ComplexMatrix=Cx[][];
export const dynamicRevision='CFDEI-R09-matrix-diagnostic/1';
export const dynamicLimits={dofs:24,frequencySamples:201,timeDofs:12,timeSteps:3000,relativeResidual:1e-8,relativeRefinement:0.01,maxCondition:1e12} as const;
export const dynamicScope='Reviewed small, linear, already-constrained translational matrix diagnostic; not a piping frame, response qualification, stress, fatigue, or design result';
const fail=(s:string):never=>{throw Error(s)},finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const num=(x:unknown,label:string)=>finite(x)?x:fail(label+' finite explicit number required');
const positive=(x:unknown,label:string)=>{const n=num(x,label);if(n<=0)fail(label+' must be positive');return n};
const nonneg=(x:unknown,label:string)=>{const n=num(x,label);if(n<0)fail(label+' must be nonnegative');return n};
const text=(v:unknown,label:string)=>{if(typeof v!=='string'||!v.trim()||v.length>512||/[\x00-\x1f\x7f]/.test(v))fail(label+' explicit text basis required');return String(v).trim()};
const object=(x:unknown,keys:string[],optional:string[]=[]):Record<string,unknown>=>{if(!x||typeof x!=='object'||Array.isArray(x))fail('Explicit object required');const r=x as Record<string,unknown>;if(keys.some(k=>!Object.prototype.hasOwnProperty.call(r,k))||Object.keys(r).some(k=>!keys.includes(k)&&!optional.includes(k)))fail('Unexpected or missing dynamic diagnostic field');return r};
const array=(x:unknown,n:number,label:string)=>{if(!Array.isArray(x)||x.length!==n)fail(label+' explicit array of length '+n+' required');return x as unknown[]};
const re=(x:unknown,n:number,label:string)=>array(x,n,label).map(v=>num(v,label));
const cx=(x:unknown,label:string):Cx=>{const a=re(x,2,label);return [a[0]!,a[1]!]};
const vec=(x:unknown,label:string):Vec=>{const a=re(x,3,label);if(Math.abs(Math.hypot(...a)-1)>1e-10)fail(label+' requires explicit global unit direction');return a as Vec};
const dot=(a:readonly number[],b:readonly number[])=>a.reduce((s,v,i)=>s+v*b[i]!,0);
const rv=(a:number[][],b:number[])=>a.map(r=>dot(r,b));
const z=(r=0,i=0):Cx=>[r,i],add=(a:Cx,b:Cx):Cx=>[a[0]+b[0],a[1]+b[1]],sub=(a:Cx,b:Cx):Cx=>[a[0]-b[0],a[1]-b[1]],scale=(a:Cx,k:number):Cx=>[a[0]*k,a[1]*k],mul=(a:Cx,b:Cx):Cx=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]],conj=(a:Cx):Cx=>[a[0],-a[1]],mag=(a:Cx)=>Math.hypot(...a),div=(a:Cx,b:Cx):Cx=>{const k=Math.max(Math.abs(b[0]),Math.abs(b[1]));if(k===0||!finite(k))fail('Singular dynamic stiffness');const r=b[0]/k,i=b[1]/k,d=r*r+i*i;return [(a[0]/k*r+a[1]/k*i)/d,(a[1]/k*r-a[0]/k*i)/d]};
const magv=(v:Cx[])=>Math.hypot(...v.map(mag)),normInf=(a:ComplexMatrix)=>Math.max(...a.map(r=>r.reduce((s,x)=>s+mag(x),0)));
const cm=(a:RealMatrix)=>a.map(r=>r.map(x=>z(x)));
const cv=(a:ComplexMatrix,b:Cx[])=>a.map(r=>r.reduce((s,x,j)=>add(s,mul(x,b[j]!)),z()));
const mult=(a:ComplexMatrix,b:ComplexMatrix)=>a.map(r=>b[0]!.map((_,j)=>r.reduce((s,x,k)=>add(s,mul(x,b[k]![j]!)),z())));
const adj=(a:ComplexMatrix)=>a[0]!.map((_,j)=>a.map(r=>conj(r[j]!)));
const finiteCx=(a:ComplexMatrix,label:string)=>{if(a.some(r=>r.some(x=>!finite(x[0])||!finite(x[1]))))fail(label+' nonfinite');return a};
const matrix=(raw:unknown,n:number,label:string)=>array(raw,n,label).map(r=>re(r,n,label));
const spectral=(raw:unknown,n:number,label:string)=>array(raw,n,label).map(r=>array(r,n,label).map(v=>cx(v,label)));

// Hermitian PSD with rank-bearing pivots, never repair an indefinite input.
// A roundoff-sized zero remaining block is permitted only for damping/PSD.
function checkedHermitian(a:ComplexMatrix,label:string,strict:boolean){
 const n=a.length,scale0=normInf(a);
 if(scale0===0){if(strict)fail(label+' must be positive definite');return;}
 if(!finite(scale0))fail(label+' nonfinite norm');
 for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(mag(sub(a[i]![j]!,conj(a[j]![i]!)))>1e-10*scale0)fail(label+' must be Hermitian/symmetric');
 const b=a.map(r=>r.map(q=>[q[0]/scale0,q[1]/scale0] as Cx));const eps=1e-12;
 for(let k=0;k<n;k++){
  let p=k;for(let i=k+1;i<n;i++)if(b[i]![i]![0]>b[p]![p]![0])p=i;
  if(p!==k){[b[k],b[p]]=[b[p]!,b[k]!];for(let i=0;i<n;i++)[b[i]![k],b[i]![p]]=[b[i]![p]!,b[i]![k]!]}
  const d=b[k]![k]![0];
  if(d < -eps||strict&&d<=eps)fail(label+(strict?' must be positive definite (review constrained DOFs)':' must be positive semidefinite'));
  if(d<=eps){
   for(let i=k;i<n;i++)for(let j=k;j<n;j++)if(mag(b[i]![j]!)>eps*8)fail(label+' indefinite covariance/matrix');
   return;
  }
  for(let i=k+1;i<n;i++)for(let j=k+1;j<n;j++)b[i]![j]=sub(b[i]![j]!,scale(mul(b[i]![k]!,conj(b[j]![k]!)),1/d));
 }
}
export function checkCovariance(a:ComplexMatrix,label='Cross PSD'){
 if(!Array.isArray(a)||!a.length||a.length>dynamicLimits.dofs)fail(label+' invalid bounded matrix');
 const n=a.length,r=spectral(a,n,label);checkedHermitian(r,label,false);return r;
}
function realSym(a:RealMatrix,label:string,strict:boolean){checkedHermitian(cm(a),label,strict)}
// Dense partial-pivot inverse, bounded by model size; equation residual
// and norm condition estimated from original D and computed inverse.
function inverse(a:ComplexMatrix){
 const n=a.length,s=normInf(a);if(!finite(s)||s<=0)fail('NUMERICAL_INVALID: singular stiffness');
 const b=a.map((r,i)=>[...r.map(x=>scale(x,1/s)),...Array.from({length:n},(_,j)=>z(i===j?1:0))]);
 for(let k=0;k<n;k++){
  let p=k;for(let i=k+1;i<n;i++)if(mag(b[i]![k]!)>mag(b[p]![k]!))p=i;
  if(mag(b[p]![k]!)<1e-15)fail('NUMERICAL_INVALID: singular dynamic stiffness');
  if(p!==k)[b[k],b[p]]=[b[p]!,b[k]!];const pivot=b[k]![k]!;
  for(let j=k;j<2*n;j++)b[k]![j]=div(b[k]![j]!,pivot);
  for(let i=0;i<n;i++)if(i!==k){const f=b[i]![k]!;for(let j=k;j<2*n;j++)b[i]![j]=sub(b[i]![j]!,mul(f,b[k]![j]!))}
 }
 const H=finiteCx(b.map(r=>r.slice(n).map(x=>scale(x,1/s))),'Dynamic inverse'),condition=s*normInf(H);
 const identity=mult(a,H),inverseResidual=normInf(identity.map((r,i)=>r.map((x,j)=>sub(x,z(i===j?1:0)))));
 if(!finite(condition)||condition>dynamicLimits.maxCondition||!finite(inverseResidual)||inverseResidual>dynamicLimits.relativeResidual)fail('NUMERICAL_INVALID: dynamic matrix condition/inverse residual exceeds gate');
 return {H,condition,inverseResidual};
}
type Dof={id:string;point:string;axis:Vec};
export type DynamicModel={schema:'CFDEI-dynamic-translational-model/1';caseId:string;units:'SI_TRANSLATION_ONLY';reviewBasis:string;matrixBasis:string;dampingBasis:string;dofs:Dof[];M:RealMatrix;K:RealMatrix;C:RealMatrix;ground?:{K:number[];C:number[];basis:string}};
type PressureLoad={id:string;dofId:string;pressurePa:Cx;areaM2:number;forceDirection:Vec;basis:string};
type TimeStart={x0:number[];v0:number[];dtS:number};
type StaticRequest={kind:'static';forceN:number[]};
type HarmonicRequest={kind:'harmonic';omegaRadS:number;forcePeakN:Cx[];pressureLoads:PressureLoad[]};
type BaseRequest={kind:'base-motion';omegaRadS:number;forcePeakN:Cx[];pressureLoads:PressureLoad[];influence:number[];basePeakM:Cx;baseBasis:string};
type PsdRequest={kind:'psd';frequenciesHz:number[];forcePsdN2PerHz:ComplexMatrix[];crossSpectrumBasis:string};
type TimeHarmonicRequest={kind:'time-harmonic';forcePeakN:Cx[];omegaRadS:number;steps:number;start:TimeStart};
type TimeHistoryRequest={kind:'time-history';forceSamplesN:number[][];sampleIntervalS:number;interpolation:'explicit-linear';start:TimeStart};
export type DynamicRequest={schema:'CFDEI-dynamic-matrix-request/1';model:DynamicModel;loadBasis:string;reviewed:true;request:StaticRequest|HarmonicRequest|BaseRequest|PsdRequest|TimeHarmonicRequest|TimeHistoryRequest};
export type DynamicResult={kind:DynamicRequest['request']['kind'];status:'DIAGNOSTIC_ONLY';engineeringQualified:false;engineeringLoadAdoption:'NOT_AUTHORIZED';scope:string;data:Record<string,unknown>};

export function readDynamicModel(raw:unknown):DynamicModel{
 const a=object(raw,['schema','caseId','units','reviewBasis','matrixBasis','dampingBasis','dofs','M','K','C'],['ground']);
 if(a.schema!=='CFDEI-dynamic-translational-model/1'||a.units!=='SI_TRANSLATION_ONLY')fail('Explicit translational SI model required; rotational coordinate scaling not qualified');
 if(!Array.isArray(a.dofs)||!a.dofs.length||a.dofs.length>dynamicLimits.dofs)fail('Bounded explicit translational DOFs required');
 const dofs=(a.dofs as unknown[]).map(x=>{const q=object(x,['id','point','axis']);return {id:text(q.id,'DOF ID'),point:text(q.point,'Source/physical point'),axis:vec(q.axis,'DOF axis')}});
 const n=dofs.length;
 if(new Set(dofs.map(x=>x.id)).size!==n)fail('Duplicate DOF ID');
 for(let i=0;i<n;i++)for(let j=0;j<i;j++)if(dofs[i]!.point===dofs[j]!.point&&Math.abs(dot(dofs[i]!.axis,dofs[j]!.axis))>1e-10)fail('Duplicate/nonorthogonal axes at same physical point');
 const M=matrix(a.M,n,'Mass kg'),K=matrix(a.K,n,'Stiffness N/m'),C=matrix(a.C,n,'Damping Ns/m');
 realSym(M,'Mass matrix',true);realSym(K,'Stiffness matrix',true);realSym(C,'Damping matrix',false);
 let ground:DynamicModel['ground'];
 if(a.ground!==undefined){
  const g=object(a.ground,['K','C','basis']);const gK=re(g.K,n,'Explicit ground stiffness'),gC=re(g.C,n,'Explicit ground damping');
  if(dofs.some(d=>dot(d.axis,dofs[0]!.axis)<1-1e-10))fail('Ground spring actions require collinear identically signed axes; arbitrary-coordinate reactions unassessed');
  for(const [A,v] of [[K,gK],[C,gC]] as const)for(let i=0;i<n;i++){
   const row=A[i]!,tol=1e-10*Math.max(...row.map(Math.abs),1);if(v[i]!<0||row.some((x,j)=>j!==i&&x>tol)||Math.abs(row.reduce((s,x)=>s+x,0)-v[i]!)>tol)fail('Ground decomposition does not reconcile with declared collinear spring matrix');
  }
  ground={K:gK,C:gC,basis:text(g.basis,'Ground decomposition basis')};
 }
 return {schema:'CFDEI-dynamic-translational-model/1',caseId:text(a.caseId,'Case ID'),units:'SI_TRANSLATION_ONLY',reviewBasis:text(a.reviewBasis,'Review basis'),matrixBasis:text(a.matrixBasis,'Matrix basis'),dampingBasis:text(a.dampingBasis,'Damping basis'),dofs,M,K,C,...(ground?{ground}:{})};
}
function pressure(raw:unknown,m:DynamicModel):PressureLoad[]{
 if(!Array.isArray(raw)||raw.length>100)fail('Explicit pressure load declaration array required (empty if none)');
 const p=(raw as unknown[]).map(v=>{const q=object(v,['id','dofId','pressurePa','areaM2','forceDirection','basis']);const dofId=text(q.dofId,'Pressure target DOF');if(!m.dofs.some(d=>d.id===dofId))fail('Unknown pressure target DOF');return {id:text(q.id,'Pressure load ID'),dofId,pressurePa:cx(q.pressurePa,'Reviewed pressure difference peak phasor'),areaM2:positive(q.areaM2,'Effective area'),forceDirection:vec(q.forceDirection,'Pressure force axis'),basis:text(q.basis,'Pressure and effective area basis')}});
 if(new Set(p.map(x=>x.id)).size!==p.length)fail('Duplicate pressure load contribution ID');return p;
}
const cvec=(v:unknown,n:number,label:string)=>array(v,n,label).map(x=>cx(x,label));
const steps=(v:unknown)=>{const n=positive(v,'Time steps');if(!Number.isInteger(n)||n>dynamicLimits.timeSteps)fail('Bounded integer time steps required');return n};
function start(v:unknown,n:number):TimeStart{if(n>dynamicLimits.timeDofs)fail('Time diagnostic DOF bound exceeded');const a=object(v,['x0','v0','dtS']);return {x0:re(a.x0,n,'Initial displacement m'),v0:re(a.v0,n,'Initial velocity m/s'),dtS:positive(a.dtS,'Time step s')}}
export function readDynamicRequest(raw:unknown):DynamicRequest{
 const a=object(raw,['schema','model','loadBasis','reviewed','request']);
 if(a.schema!=='CFDEI-dynamic-matrix-request/1'||a.reviewed!==true)fail('Explicit current reviewed matrix case required');
 const m=readDynamicModel(a.model),n=m.dofs.length,k=(a.request as {kind?:unknown})?.kind;
 let r:DynamicRequest['request'];
 if(k==='static'){const q=object(a.request,['kind','forceN']);r={kind:k,forceN:re(q.forceN,n,'Static signed force N')}}
 else if(k==='harmonic'||k==='base-motion'){
  const common=['kind','omegaRadS','forcePeakN','pressureLoads'];
  const q=object(a.request,k==='base-motion'?[...common,'influence','basePeakM','baseBasis']:common);
  const b={omegaRadS:nonneg(q.omegaRadS,'Angular frequency rad/s'),forcePeakN:cvec(q.forcePeakN,n,'Explicit applied peak phasors N [real,imag]'),pressureLoads:pressure(q.pressureLoads,m)};
  r=k==='harmonic'?{kind:k,...b}:{kind:k,...b,influence:re(q.influence,n,'Signed base influence'),basePeakM:cx(q.basePeakM,'Explicit base displacement peak phasor m'),baseBasis:text(q.baseBasis,'Base-motion basis')};
 }else if(k==='psd'){
  const q=object(a.request,['kind','frequenciesHz','forcePsdN2PerHz','crossSpectrumBasis']);
  if(!Array.isArray(q.frequenciesHz)||q.frequenciesHz.length<2||q.frequenciesHz.length>dynamicLimits.frequencySamples)fail('Bounded frequency sample array 2–201 required');
  const f=(q.frequenciesHz as unknown[]).map(x=>nonneg(x,'One-sided frequency Hz'));
  if(f.some((v,i)=>i>0&&v<=f[i-1]!))fail('Strictly increasing frequencies Hz required');
  const S=array(q.forcePsdN2PerHz,f.length,'One force PSD matrix per frequency').map(v=>checkCovariance(spectral(v,n,'Force cross PSD N²/Hz'),'Force cross PSD'));
  r={kind:k,frequenciesHz:f,forcePsdN2PerHz:S,crossSpectrumBasis:text(q.crossSpectrumBasis,'Explicit phase/coherence and spectrum basis')};
 }else if(k==='time-harmonic'){
  const q=object(a.request,['kind','omegaRadS','forcePeakN','steps','start']);
  r={kind:k,omegaRadS:nonneg(q.omegaRadS,'Angular frequency rad/s'),forcePeakN:cvec(q.forcePeakN,n,'Peak force phasors N'),steps:steps(q.steps),start:start(q.start,n)};
 }else if(k==='time-history'){
  const q=object(a.request,['kind','sampleIntervalS','forceSamplesN','interpolation','start']);
  if(q.interpolation!=='explicit-linear')fail('Only explicit piecewise-linear signed force interpolation is admitted');
  if(!Array.isArray(q.forceSamplesN)||q.forceSamplesN.length<2||q.forceSamplesN.length>dynamicLimits.timeSteps+1)fail('Bounded aligned force samples required');
  const s=start(q.start,n),interval=positive(q.sampleIntervalS,'Physical force sample interval s');
  if(Math.abs(s.dtS-interval)>1e-12*Math.max(interval,s.dtS))fail('Time step must equal explicit source sample interval; no silent resampling');
  r={kind:k,start:s,sampleIntervalS:interval,forceSamplesN:(q.forceSamplesN as unknown[]).map(v=>re(v,n,'Signed aligned force sample N')),interpolation:'explicit-linear'};
 }else return fail('Unknown dynamic diagnostic mode');
 return {schema:'CFDEI-dynamic-matrix-request/1',model:m,loadBasis:text(a.loadBasis,'Load/duty/evidence basis'),reviewed:true,request:r};
}
export function dynamicInputKey(r:unknown){return JSON.stringify(readDynamicRequest(r))}
const D=(m:DynamicModel,w:number)=>m.K.map((r,i)=>r.map((v,j)=>z(v-w*w*m.M[i]![j]!,w*m.C[i]![j]!)));
function pressureForces(m:DynamicModel,ps:PressureLoad[]){
 const F=m.dofs.map(()=>z()),contributions=ps.map(p=>{const i=m.dofs.findIndex(d=>d.id===p.dofId),projection=dot(m.dofs[i]!.axis,p.forceDirection),forcePeakN=scale(p.pressurePa,p.areaM2*projection);
  F[i]=add(F[i]!,forcePeakN);return {...p,projection,forcePeakN}});
 return {F,contributions};
}
export function covarianceTransfer(H:ComplexMatrix,S:ComplexMatrix){
 if(!Array.isArray(H)||!H.length||H.length>dynamicLimits.dofs||!Array.isArray(H[0])||!H[0].length||H[0].length>dynamicLimits.dofs)fail('Explicit bounded complex transfer matrix required');
 const n=H[0].length,h=H.map(r=>array(r,n,'Transfer').map(q=>cx(q,'Transfer'))),s=checkCovariance(S);
 if(s.length!==n)fail('Cross PSD and transfer dimensions disagree');
 return checkCovariance(finiteCx(mult(mult(h,s),adj(h)),'Response covariance'),'Response covariance');
}
export function coherenceSquared(S:ComplexMatrix,i:number,j:number){
 const s=checkCovariance(S);if(!Number.isInteger(i)||!Number.isInteger(j)||i===j||!s[i]||!s[j])fail('Distinct valid coherence indices required');
 const p=s[i]![i]![0]*s[j]![j]![0];if(!(p>0)||!finite(p))fail('Coherence not defined for zero/nonfinite auto PSD');
 const c=mag(s[i]![j]!)**2/p;if(!finite(c)||c>1+1e-10)fail('Invalid cross covariance coherence');return Math.min(c,1);
}
export function integrateCovariance(f:number[],S:ComplexMatrix[]){
 if(!Array.isArray(f)||f.length<2||f.length!==S.length||f.some((v,i)=>!finite(v)||v<0||i>0&&v<=f[i-1]!))fail('Explicit aligned, increasing one-sided frequency samples Hz required');
 const a=S.map(v=>checkCovariance(v));const n=a[0]!.length;if(a.some(q=>q.length!==n))fail('Cross PSD sample dimensions disagree');
 const out=Array.from({length:n},()=>Array.from({length:n},()=>z()));
 for(let k=1;k<f.length;k++)for(let i=0;i<n;i++)for(let j=0;j<n;j++)out[i]![j]=add(out[i]![j]!,scale(add(a[k-1]![i]![j]!,a[k]![i]![j]!),.5*(f[k]!-f[k-1]!)));
 const covariance=checkCovariance(out,'Integrated covariance'),variance=covariance.map((r,i)=>r[i]![0]),rms=variance.map(x=>Math.sqrt(Math.max(0,x)));
 if(variance.some(x=>x<-1e-12*Math.max(normInf(covariance),Number.MIN_VALUE)))fail('Negative integrated variance');
 return {covariance,variance,rms};
}
export function coherentPeakSum(amplitudes:number[],phasesDeg:number[]|null):Cx{
 if(!Array.isArray(amplitudes)||!Array.isArray(phasesDeg)||!amplitudes.length||phasesDeg.length!==amplitudes.length)fail('Explicit amplitude and phase arrays required; coherent sum cannot infer missing phase');
 return amplitudes.reduce<Cx>((s,a,i)=>{nonneg(a,'Amplitude');const t=num(phasesDeg![i],'Phase deg')*Math.PI/180;return add(s,scale(z(Math.cos(t),Math.sin(t)),a))},z());
}
function dynamicBalance(m:DynamicModel,w:number,x:Cx[],relative:Cx[],F:Cx[]){
 const M=cv(cm(m.M),x.map(v=>scale(v,-w*w))),C=cv(cm(m.C),relative.map(v=>mul(z(0,w),v))),K=cv(cm(m.K),relative);
 const residual=F.map((f,i)=>sub(add(add(M[i]!,C[i]!),K[i]!),f)),normalized=magv(residual)/Math.max(magv(M)+magv(C)+magv(K)+magv(F),1e-12);
 if(!finite(normalized)||normalized>dynamicLimits.relativeResidual)fail('NUMERICAL_INVALID: force equilibrium residual exceeds gate');
 return {residualN:residual,normalized};
}
function groundActions(m:DynamicModel,w:number,x:Cx[]){
 if(!m.ground)return null;
 const g=x.map((q,i)=>mul(z(m.ground!.K[i]!,w*m.ground!.C[i]!),q));
 return g.map((loadOnGroundPeakN,i)=>({dofId:m.dofs[i]!.id,loadOnGroundPeakN,reactionOnModelPeakN:scale(loadOnGroundPeakN,-1)}));
}
function timeDiagnostic(m:DynamicModel,r:TimeHarmonicRequest|TimeHistoryRequest){
 const {x0,v0,dtS}=r.start,n=m.dofs.length,N=r.kind==='time-harmonic'?r.steps:r.forceSamplesN.length-1;
 const mi=inverse(cm(m.M)).H.map(row=>row.map(q=>q[0])),k=normInf(cm(m.K)),c=normInf(cm(m.C)),im=normInf(cm(mi));
 if(dtS*Math.max(Math.sqrt(k*im),c*im,r.kind==='time-harmonic'?r.omegaRadS:0)>.5)fail('NUMERICAL_INVALID: declared time step exceeds conservative explicit integration gate');
 const at=(t:number)=>r.kind==='time-harmonic'?r.forcePeakN.map(F=>mul(F,z(Math.cos(r.omegaRadS*t),Math.sin(r.omegaRadS*t)))[0]):(()=>{const f=Math.max(0,Math.min(N,t/dtS)),i=Math.min(N-1,Math.floor(f)),u=f-i;return r.forceSamplesN[i]!.map((v,j)=>v*(1-u)+r.forceSamplesN[i+1]![j]!*u)})();
 const rhs=(t:number,y:number[])=>{const x=y.slice(0,n),v=y.slice(n),K=rv(m.K,x),C=rv(m.C,v),F=at(t);return [...v,...rv(mi,F.map((f,i)=>f-K[i]!-C[i]!))]};
 const integrate=(ref:number)=>{
  const h=dtS/ref,rows=[{tS:0,xM:x0,vMS:v0,aMS2:rhs(0,[...x0,...v0]).slice(n)}];
  let y=[...x0,...v0];
  for(let it=1;it<=N*ref;it++){
   const t=(it-1)*h,k1=rhs(t,y),k2=rhs(t+h/2,y.map((x,i)=>x+h/2*k1[i]!)),k3=rhs(t+h/2,y.map((x,i)=>x+h/2*k2[i]!)),k4=rhs(t+h,y.map((x,i)=>x+h*k3[i]!));
   y=y.map((x,i)=>x+h/6*(k1[i]!+2*k2[i]!+2*k3[i]!+k4[i]!));
   if(y.some(x=>!finite(x)))fail('NUMERICAL_INVALID: nonfinite time response');
   if(it%ref===0)rows.push({tS:it*h,xM:y.slice(0,n),vMS:y.slice(n),aMS2:rhs(it*h,y).slice(n)});
  }
  return rows;
 };
 const coarse=integrate(1),fine=integrate(2);
 let maxX=0,maxV=0,dx=0,dv=0,balance=0;
 for(let k=0;k<fine.length;k++){
  const a=fine[k]!,b=coarse[k]!,Mx=rv(m.M,a.aMS2),Cv=rv(m.C,a.vMS),Kx=rv(m.K,a.xM),F=at(a.tS);
  for(let j=0;j<n;j++){maxX=Math.max(maxX,Math.abs(a.xM[j]!));maxV=Math.max(maxV,Math.abs(a.vMS[j]!));dx=Math.max(dx,Math.abs(a.xM[j]!-b.xM[j]!));dv=Math.max(dv,Math.abs(a.vMS[j]!-b.vMS[j]!));balance=Math.max(balance,Math.abs(Mx[j]!+Cv[j]!+Kx[j]!-F[j]!)/Math.max(Math.abs(Mx[j]!)+Math.abs(Cv[j]!)+Math.abs(Kx[j]!)+Math.abs(F[j]!),1e-12))}
 }
 const relativeRefinement=Math.max(dx/Math.max(maxX,1e-10),dv/Math.max(maxV,1e-10));
 if(!finite(relativeRefinement)||relativeRefinement>dynamicLimits.relativeRefinement||balance>dynamicLimits.relativeResidual)fail('NUMERICAL_INVALID: time step refinement or equilibrium exceeded');
 return {sampleIntervalS:dtS,internalStepS:dtS/2,refinementRelativeDifference:relativeRefinement,maxNormalizedBalance:balance,samples:fine};
}
export function solveDynamic(raw:unknown):DynamicResult{
 const input=readDynamicRequest(raw),m=input.model,r=input.request;
 let data:Record<string,unknown>;
 if(r.kind==='static'){
  const q=inverse(cm(m.K)),F=r.forceN.map(x=>z(x)),x=cv(q.H,F),b=dynamicBalance(m,0,x,x,F);
  data={displacementM:x.map(v=>v[0]),forceN:r.forceN,groundActions:groundActions(m,0,x),balance:b,numericalCondition:q.condition};
 }else if(r.kind==='harmonic'||r.kind==='base-motion'){
  const w=r.omegaRadS,p=pressureForces(m,r.pressureLoads),F=r.forcePeakN.map((v,i)=>add(v,p.F[i]!)),y=r.kind==='base-motion'?r.influence.map(v=>scale(r.basePeakM,v)):m.dofs.map(()=>z()),rhs=F.map((v,i)=>add(v,scale(cv(cm(m.M),y)[i]!,w*w))),q=inverse(D(m,w)),x=cv(q.H,rhs),absolute=x.map((v,i)=>add(v,y[i]!));
  data={omegaRadS:w,appliedForcePeakN:F,pressureForceContributions:p.contributions,relativeDisplacementPeakM:x,absoluteDisplacementPeakM:absolute,absoluteVelocityPeakMS:absolute.map(v=>mul(z(0,w),v)),absoluteAccelerationPeakMS2:absolute.map(v=>scale(v,-w*w)),baseAccelerationPeakMS2:y.map(v=>scale(v,-w*w)),relativeForceRhsPeakN:rhs,groundActions:groundActions(m,w,x),balance:dynamicBalance(m,w,absolute,x,F),numericalCondition:q.condition,inverseResidual:q.inverseResidual};
 }else if(r.kind==='psd'){
  const samples=r.frequenciesHz.map((f,i)=>{const q=inverse(D(m,2*Math.PI*f));return {frequencyHz:f,responsePsdM2PerHz:covarianceTransfer(q.H,r.forcePsdN2PerHz[i]!),condition:q.condition,inverseResidual:q.inverseResidual}});
  const integ=integrateCovariance(r.frequenciesHz,samples.map(s=>s.responsePsdM2PerHz));
  data={samples,integratedDisplacementCovarianceM2:integ.covariance,varianceM2:integ.variance,rmsDisplacementM:integ.rms,phaseCoherenceBasis:r.crossSpectrumBasis};
 }else data=timeDiagnostic(m,r);
 // JSON export must never silently coerce a numerical failure to a null.
 const verify=(v:unknown)=>{if(typeof v==='number'&&!finite(v))fail('NUMERICAL_INVALID: nonfinite output');if(v&&typeof v==='object')Object.values(v).forEach(verify)};verify(data);
 return {kind:r.kind,status:'DIAGNOSTIC_ONLY',engineeringQualified:false,engineeringLoadAdoption:'NOT_AUTHORIZED',scope:dynamicScope,data};
}
