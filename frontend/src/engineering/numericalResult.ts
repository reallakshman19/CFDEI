import type {EngineeringResult} from "./values.ts";

// IR04: a finite, well-formed diagnostic is not engineering approval. A
// deliberate null means unavailable; NaN or Infinity must never reach a
// completion receipt and be silently serialized as null.
export const NUMERICAL_RESULT_REVISION="CFDEI-numerical-result/1" as const;
export type NumericalDisposition="VALID"|"HELD"|"INVALID"|"CANCELLED";
export class NumericalResultError extends Error {
 constructor(message:string){super("NUMERICAL_INVALID: "+message);this.name="NumericalResultError";}
}
export function finiteNumber(n:unknown,label:string):number {
 if(typeof n!=="number"||!Number.isFinite(n))throw new NumericalResultError(label+" is non-finite or not numeric");
 return n;
}
export function positiveNumber(n:unknown,label:string):number {
 const v=finiteNumber(n,label);if(v<=0)throw new NumericalResultError(label+" is nonpositive or unrepresentable");return v;
}
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&!ArrayBuffer.isView(x);
export function checkedNumericalPayload<T>(value:T,label="result"):T {
 // Iterative traversal avoids stack exhaustion and avoids allocating an
 // Object.entries copy of dense numeric arrays. Optional undefined values
 // in typed receipts are allowed, but Infinity/NaN and cycles are not.
 const visited=new WeakSet<object>(),active=new WeakSet<object>();
 type Frame={value:unknown;path:string;exit?:boolean};
 const stack:Frame[]=[{value,path:label}];
 while(stack.length){
  const f=stack.pop()!,v=f.value;
  if(typeof v==="number"){finiteNumber(v,f.path);continue;}
  if(v===null||v===undefined||typeof v==="string"||typeof v==="boolean")continue;
  if(typeof v!=="object")throw new NumericalResultError(f.path+" contains an unsupported value");
  if(f.exit){active.delete(v);visited.add(v);continue;}
  if(active.has(v))throw new NumericalResultError(f.path+" contains a cycle");
  if(visited.has(v))continue;
  if(ArrayBuffer.isView(v)){
    if(v instanceof DataView)continue;
    const a=v as unknown as ArrayLike<unknown>;
    for(let i=0;i<a.length;i++)finiteNumber(a[i],f.path+"["+i+"]");
    continue;
  }
  if(v instanceof ArrayBuffer||typeof Blob!=="undefined"&&v instanceof Blob)continue;
  const proto=Object.getPrototypeOf(v);
  if(!Array.isArray(v)&&proto!==Object.prototype&&proto!==null)throw new NumericalResultError(f.path+" is not a plain receipt object");
  active.add(v);stack.push({...f,exit:true});
  for(const key of Object.keys(v)){
   const x=(v as Record<string,unknown>)[key];
   if(typeof x==="number")finiteNumber(x,f.path+"."+key);
   else if(x!==null&&x!==undefined&&typeof x!=="string"&&typeof x!=="boolean")stack.push({value:x,path:f.path+"."+key});
  }
 }
 return value;
}
function numbers(a:unknown,label:string):a is number[]{
 if(!Array.isArray(a))throw new NumericalResultError(label+" must be an array");
 for(let i=0;i<a.length;i++)finiteNumber(a[i],label+"["+i+"]");
 return true;
}
export function checkedEngineeringResult(raw:unknown):EngineeringResult{
 if(!obj(raw)||!obj(raw.values)||!Object.keys(raw.values).length||!Array.isArray(raw.warnings)||raw.warnings.some(x=>typeof x!=="string"))throw new NumericalResultError("malformed engineering result");
 for(const [k,v] of Object.entries(raw.values))if(v!==null&&typeof v!=="string")finiteNumber(v,"values."+k);
 if(raw.series!==undefined){
  if(!Array.isArray(raw.series))throw new NumericalResultError("series must be an array");
  for(const s of raw.series){
   if(!obj(s)||typeof s.label!=="string"||!numbers(s.x,"series.x")||!numbers(s.y,"series.y")||s.x.length!==s.y.length)throw new NumericalResultError("malformed result series");
  }
 }
 if(raw.mesh!==undefined){
  const m=raw.mesh;if(!obj(m))throw new NumericalResultError("malformed mesh");
  const nx=positiveNumber(m.nx,"mesh.nx"),ny=positiveNumber(m.ny,"mesh.ny");positiveNumber(m.lx,"mesh.lx");positiveNumber(m.ly,"mesh.ly");
  if(!Number.isSafeInteger(nx)||!Number.isSafeInteger(ny)||!Number.isSafeInteger(nx*ny)||!numbers(m.active,"mesh.active")||!numbers(m.field,"mesh.field")||m.active.length!==nx*ny||m.field.length!==nx*ny||m.active.some(x=>x!==0&&x!==1))throw new NumericalResultError("mesh dimensions, mask or field mismatch");
  for(const k of ["origin_x_m","origin_y_m","dx_m","dy_m"])if(m[k]!==undefined)finiteNumber(m[k],"mesh."+k);
 }
 // Known arrays already checked above; also reject unexpected nonfinite
 // metadata that might otherwise be serialized into a successful receipt.
 checkedNumericalPayload(raw);
 return raw as EngineeringResult;
}
export function safeEngineeringResult(raw:unknown):EngineeringResult|null{
 try{return checkedEngineeringResult(raw);}catch{return null;}
}
