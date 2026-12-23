import {fipKey,prepareFip,readFip,type FipDraft,type FipMethod} from "./fipNetwork.ts";
export type SweepAxis="length"|"velocity";
export function planFipSweep(d:FipDraft,method:FipMethod,axis:SweepAxis,raw:string){
 const base=prepareFip(d,method);
 if(method==="BRANCH_ACOUSTIC"||base.path.length!==1)throw Error("Sweep requires a reviewed single branch; graph FEM or multi-segment sweeps are not implemented.");
 if(axis==="velocity"&&(method!=="FIP_EI"||d.settings.flowBasis!=="velocity"))throw Error("Velocity sweep requires explicitly reviewed EI velocity basis.");
 const values=raw.split(",").map(s=>{const n=Number(s);if(!s.trim()||!Number.isFinite(n)||(axis==="length"?n<=0:n<0))throw Error("Enter explicit finite "+axis+" values");return n});
 if(values.length<2||values.length>12||new Set(values).size!==values.length)throw Error("Enter 2–12 distinct sweep values.");
 return {baseKey:fipKey(d),axis,method,candidates:values.map(value=>{
 const next=readFip({...d,revision:d.revision+1,graph:axis==="length"?{...d.graph,engineeringRevision:d.graph.engineeringRevision+1,edges:d.graph.edges.map(e=>e.id===base.path[0]?{...e,lengthM:value}:e)}:d.graph,settings:{...d.settings,caseName:d.settings.caseName+" / "+axis+"="+value,basis:d.settings.basis+" · explicitly declared parametric "+axis,velocity:axis==="velocity"?String(value):d.settings.velocity}});
 return {value,draft:next,request:prepareFip(next,method)};
 })};
}
