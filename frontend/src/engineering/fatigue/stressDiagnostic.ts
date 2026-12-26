// Explicit signed scalar stress cycle / Miner arithmetic, diagnostic only.
export type StressBasis="nominal"|"structural"|"notch";
type Curve={kind:"synthetic"|"reviewed-supplied";stressBasis:StressBasis;rangeUnit:"MPa";basis:string;meanStressBasis:string;reviewed:boolean;source?:{sha256:string;locator:string;revision:string};points:{rangeMPa:number;allowableCycles:number}[]};
export type StressInput={mode:"history"|"bins";source:string;stressUnit:"MPa";stressBasis:StressBasis;site:string;signConvention:string;dutyBasis:string;blockRepetitions:number;curve:Curve;history?:{timeS:number;stressMPa:number}[];bins?:{rangeMPa:number;cycles:number}[]};
const fail=(message:string):never=>{throw Error(message)};
const valid=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const positive=(v:unknown):v is number=>valid(v)&&v>0;
const text=(v:unknown)=>typeof v==="string"&&v.trim().length>0&&v.length<=500;
const basis=(v:unknown)=>["nominal","structural","notch"].includes(v as string);
type Turning={stressMPa:number;index:number};
type Cycle={fromMPa:number;toMPa:number;fromIndex:number;toIndex:number;rangeMPa:number;meanMPa:number;count:0.5|1};
export function rainflow(stress:number[]):Cycle[]{
 if(!Array.isArray(stress)||stress.length<2||stress.length>250000||stress.some(x=>!valid(x)))fail("2–250000 finite signed scalar stress samples required");
 const unique:Turning[]=[];for(let i=0;i<stress.length;i++){if(!unique.length||unique[unique.length-1].stressMPa!==stress[i])unique.push({stressMPa:stress[i],index:i});}
 if(unique.length<2)return [];
 const reversals=unique.filter((x,i)=>i===0||i===unique.length-1||((x.stressMPa>unique[i-1].stressMPa)===(x.stressMPa>unique[i+1].stressMPa)));
 const stack:Turning[]=[],cycles:Cycle[]=[];
 const add=(a:Turning,b:Turning,count:0.5|1)=>{const range=Math.abs(b.stressMPa-a.stressMPa),mean=(a.stressMPa+b.stressMPa)/2;if(!valid(range)||!valid(mean))fail("Stress cycle exceeds numeric domain");if(range>0)cycles.push({fromMPa:a.stressMPa,toMPa:b.stressMPa,fromIndex:a.index,toIndex:b.index,rangeMPa:range,meanMPa:mean,count});};
 for(const x of reversals){stack.push(x);while(stack.length>=3){const k=stack.length,y=stack[k-3],z=stack[k-2],last=stack[k-1];if(Math.abs(z.stressMPa-y.stressMPa)>Math.abs(last.stressMPa-z.stressMPa))break;if(k===3){add(y,z,.5);stack.shift();}else{add(y,z,1);stack.splice(k-3,2);}}}
 for(let i=1;i<stack.length;i++)add(stack[i-1],stack[i],.5);
 return cycles;
}
function validateCurve(curve:Curve,stressBasis:StressBasis){
 if(!curve||!["synthetic","reviewed-supplied"].includes(curve.kind)||curve.rangeUnit!=="MPa"||curve.stressBasis!==stressBasis||!text(curve.basis)||!text(curve.meanStressBasis)||curve.reviewed!==true)fail("Explicit reviewed curve, matching range units/stress basis and mean stress applicability required");
 if(curve.kind==="reviewed-supplied"&&(!curve.source||!/^([0-9a-f]{64})$/.test(curve.source.sha256)||!text(curve.source.locator)||!text(curve.source.revision)))fail("Supplied curve requires source SHA256, locator and revision");
 if(!Array.isArray(curve.points)||curve.points.length<2||curve.points.length>1000||curve.points.some(p=>!p||!positive(p.rangeMPa)||!positive(p.allowableCycles)))fail("At least two finite positive stress range / allowable cycle points required");
 const sorted=[...curve.points].sort((a,b)=>a.rangeMPa-b.rangeMPa);
 if(sorted.some((p,i)=>i>0&&(p.rangeMPa===sorted[i-1].rangeMPa||p.allowableCycles>sorted[i-1].allowableCycles)))fail("Curve range points must be unique and nonincreasing in allowable cycles");
 return sorted;
}
// Do not form a ratio spanning hundreds of decades (it can overflow to
// Infinity or underflow to zero). Use log1p for closely spaced points.
const logRatio=(a:number,b:number):number=>a>=b&&a/b<2?Math.log1p((a-b)/b):b>a&&b/a<2?-Math.log1p((b-a)/a):Math.log(a)-Math.log(b);
function allowable(range:number,points:ReturnType<typeof validateCurve>){
 if(range<points[0].rangeMPa||range>points[points.length-1].rangeMPa)fail("Stress range outside declared curve domain; no extrapolation/endurance inference");
 const upper=points.findIndex(p=>p.rangeMPa>=range),p=points[upper];if(p.rangeMPa===range)return p.allowableCycles;
 const lower=points[upper-1],fraction=logRatio(range,lower.rangeMPa)/logRatio(p.rangeMPa,lower.rangeMPa);
 const n=Math.exp(Math.log(lower.allowableCycles)+fraction*logRatio(p.allowableCycles,lower.allowableCycles));
 if(!valid(fraction)||fraction<0||fraction>1||!positive(n))fail("Curve interpolation exceeds numerical domain");
 return n;
}
export function stressDiagnostic(input:StressInput){
 if(!input||!["history","bins"].includes(input.mode)||input.stressUnit!=="MPa"||!basis(input.stressBasis)||!text(input.source)||!text(input.site)||!text(input.signConvention)||!text(input.dutyBasis)||!positive(input.blockRepetitions))fail("Declared scalar stress source, MPa, nominal/structural/notch basis, site, sign convention and explicit positive duty required");
 const points=validateCurve(input.curve,input.stressBasis);
 let cycles:Cycle[]|null=null;let bins:{rangeMPa:number;cycles:number}[];
 if(input.mode==="history"){
  const h=input.history;if(input.bins!==undefined||!Array.isArray(h)||h.length<2||h.length>250000||h.some((r,i)=>!r||!valid(r.timeS)||!valid(r.stressMPa)||i>0&&r.timeS<=h[i-1].timeS))fail("One signed stress history with strictly increasing seconds required; no mixed bins/history");
  cycles=rainflow(h!.map(r=>r.stressMPa));const grouped=new Map<number,number>();for(const c of cycles)grouped.set(c.rangeMPa,(grouped.get(c.rangeMPa)??0)+c.count);bins=[...grouped.entries()].map(([rangeMPa,cycles])=>({rangeMPa,cycles}));
 }else{
  if(input.history!==undefined||!Array.isArray(input.bins)||!input.bins.length||input.bins.length>10000||input.bins.some(b=>!b||!positive(b.rangeMPa)||!positive(b.cycles)))fail("Explicit positive stress range and cycle-count bins required; no mixed history");
  bins=input.bins!;
 }
 // The receipt promises an ordinary numeric dutyCycles as well as damage.
 // A subnormal computed intermediate can lose most significant digits even
 // when damage is normal, so refuse instead of returning a rounded number.
 const minNormal=2**-1022;
 const rows=bins.map(b=>{const n=allowable(b.rangeMPa,points),cycles=b.cycles*input.blockRepetitions;
  if(!positive(n)||!positive(cycles)||cycles<minNormal)fail("Positive cycle count outside numerical domain; duty intermediate cannot retain declared precision");
  const damage=cycles/n;if(!positive(damage)||damage<minNormal)fail("Positive damage outside numerical domain; numerical precision not verified");
  return {...b,dutyCycles:cycles,allowableCycles:n,damage}});
 const damage=rows.reduce((s,r)=>s+r.damage,0);if(!valid(damage))fail("Cumulative damage outside numerical domain");
 return {engineeringQualified:false as const,authority:"BOUNDED_MINER_DIAGNOSTIC_NOT_LIFE_OR_ACCEPTANCE",stressBasis:input.stressBasis,curveKind:input.curve.kind,cycles,rows,syntheticOrDeclaredDamage:damage,blockRepetitions:input.blockRepetitions,holds:["No weld classification, notch conversion, mean stress correction, compatible-load inference, stress synthesis, life prediction or design acceptance. Declared source, curve and duty are not authenticated."]};
}
export function fatigueBenchmark():StressInput{return {mode:"bins",source:"B-FAT-01 synthetic Miner sum; illustrative arbitrary MPa range labels",stressUnit:"MPa",stressBasis:"nominal",site:"synthetic scalar site",signConvention:"tension positive, compression negative",dutyBasis:"B-FAT-01 cycle bins counted exactly once",blockRepetitions:1,curve:{kind:"synthetic",stressBasis:"nominal",rangeUnit:"MPa",basis:"Synthetic allowable cycles from B-FAT-01, not a code curve",meanStressBasis:"Synthetic arithmetic only; no mean stress correction",reviewed:true,points:[{rangeMPa:50,allowableCycles:2000000},{rangeMPa:100,allowableCycles:1000000}]},bins:[{rangeMPa:100,cycles:100000},{rangeMPa:50,cycles:50000}]};}
export function cycleBenchmark():StressInput{return {...fatigueBenchmark(),mode:"history",source:"Synthetic signed history endpoints and nested cycle control",bins:undefined,history:[0,3,1,3,0].map((stressMPa,timeS)=>({timeS,stressMPa})),curve:{...fatigueBenchmark().curve,points:[{rangeMPa:2,allowableCycles:2000000},{rangeMPa:3,allowableCycles:1000000}]},dutyBasis:"One synthetic recorded block"};}
export async function stressDiagnosticReceipt(raw:string){
 if(raw.length>12_000_000)fail("Stress JSON exceeds bounded size");
 const input=JSON.parse(raw) as StressInput,result=stressDiagnostic(input),hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));
 return {schema:"CFDEI-R22-stress-damage-diagnostic/1",inputSha256:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join(""),canonicalInput:raw,input,result};
}
