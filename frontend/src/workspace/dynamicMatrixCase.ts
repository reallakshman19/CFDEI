import {dynamicInputKey,dynamicRevision,readDynamicRequest,type DynamicRequest,type DynamicResult} from '../engineering/dynamicResponse.ts';
const digest=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(x=>x.toString(16).padStart(2,'0')).join('');
export type DynamicReceipt={schema:'CFDEI-dynamic-matrix-diagnostic-receipt/1';methodRevision:typeof dynamicRevision;canonicalInput:string;inputSha256:string;outputSha256:string;result:DynamicResult;engineeringQualified:false;designAuthority:false;loadAdoption:'NOT_AUTHORIZED'};
// Only a live, scoped worker response is eligible. No imported receipt is
// treated as a writable matrix draft, nor is any result transferable as load.
export async function makeDynamicReceipt(raw:unknown,result:DynamicResult):Promise<DynamicReceipt>{
 const q=readDynamicRequest(raw),canonicalInput=dynamicInputKey(q);
 if(result.kind!==q.request.kind||result.status!=='DIAGNOSTIC_ONLY'||result.engineeringQualified!==false||result.engineeringLoadAdoption!=='NOT_AUTHORIZED')throw Error('Unexpected dynamic diagnostic response');
 const valid=(x:unknown):boolean=>typeof x==='number'?Number.isFinite(x):typeof x==='object'&&x!==null?Object.values(x).every(valid):x!==undefined;
 if(!valid(result))throw Error('Nonfinite or incomplete dynamic result');
 return {schema:'CFDEI-dynamic-matrix-diagnostic-receipt/1',methodRevision:dynamicRevision,canonicalInput,inputSha256:await digest(canonicalInput),outputSha256:await digest(JSON.stringify(result)),result,engineeringQualified:false,designAuthority:false,loadAdoption:'NOT_AUTHORIZED'};
}
export async function currentDynamicReceipt(raw:unknown,r:DynamicReceipt){
 try{const key=dynamicInputKey(raw);return r.schema==='CFDEI-dynamic-matrix-diagnostic-receipt/1'&&r.methodRevision===dynamicRevision&&r.engineeringQualified===false&&r.designAuthority===false&&r.loadAdoption==='NOT_AUTHORIZED'&&r.result.engineeringLoadAdoption==='NOT_AUTHORIZED'&&r.canonicalInput===key&&r.inputSha256===await digest(key)&&r.outputSha256===await digest(JSON.stringify(r.result));}catch{return false}
}
const basis='SYNTHETIC R09 declared two-DOF linear matrix control only; no plant or engineering approval';
export function exampleDynamicMatrix(kind:'static'|'harmonic'|'base-motion'|'psd'|'time-harmonic'|'time-history'='harmonic'):DynamicRequest{
 const model={schema:'CFDEI-dynamic-translational-model/1',caseId:'SYNTHETIC-R09-2DOF',units:'SI_TRANSLATION_ONLY',reviewBasis:basis,matrixBasis:basis,dampingBasis:'Synthetic declared damping; not assumed plant damping',dofs:[{id:'X1',point:'Synthetic point 1',axis:[1,0,0]},{id:'X2',point:'Synthetic point 2',axis:[1,0,0]}],M:[[2,0],[0,3]],K:[[200,-100],[-100,150]],C:[[4,-1],[-1,3]],ground:{K:[100,50],C:[3,2],basis:'Explicit synthetic collinear coupling and two grounded spring/damper actions'}};
 const det=6960**2+2848**2,x0=[(1000*6960+620*2848)/det,(920*6960+880*2848)/det],v0=[-4*(620*6960-1000*2848)/det,-4*(880*6960-920*2848)/det],dtS=2*Math.PI/4/160;
 const request=kind==='static'?{kind,forceN:[10,-5]}:kind==='harmonic'?{kind,omegaRadS:4,forcePeakN:[[10,0],[0,5]],pressureLoads:[]}:kind==='base-motion'?{kind,omegaRadS:4,forcePeakN:[[0,0],[0,0]],pressureLoads:[],influence:[1,1],basePeakM:[.001,0],baseBasis:'Explicit synthetic common base'}:kind==='psd'?{kind,frequenciesHz:[.5,4/(2*Math.PI),1],forcePsdN2PerHz:Array.from({length:3},()=>[[[4,0],[0,3]],[[0,-3],[9,0]]]),crossSpectrumBasis:'Synthetic one-sided explicit partial coherence'}:kind==='time-harmonic'?{kind,omegaRadS:4,forcePeakN:[[10,0],[0,5]],steps:480,start:{x0,v0,dtS}}:{kind,sampleIntervalS:dtS,interpolation:'explicit-linear',forceSamplesN:Array.from({length:161},(_,i)=>[10*Math.cos(4*i*dtS),-5*Math.sin(4*i*dtS)]),start:{x0,v0,dtS}};
 return readDynamicRequest({schema:'CFDEI-dynamic-matrix-request/1',model,loadBasis:basis,reviewed:true,request});
}
