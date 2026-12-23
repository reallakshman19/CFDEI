// Source-accounting candidate only. No sizing, flow balancing, propagation, fatigue or LOF.
import {flareKey,sourceEligibility,workerInputs,type FlareDocument,type SourceInputs,type SourceRow} from "./flareNetwork.ts";
import {csvCell} from "../engineering/csvSafe.ts";
import type {FieldValues,EngineeringResult} from "../engineering/values.ts";
export type DeviceMode="parallel"|"serial";
export type DeviceChild={id:string;state:"active"|"unknown"|"inactive";mass:string;outlet:string;temperature:string;molarMass:string;sonic:string;basis:string};
export type DevicePlan={schema:"CFDEI-aiv-device-plan/1";documentId:string;caseId:string;sourceId:string;mode:DeviceMode;group:string;basis:string;reviewed:boolean;children:DeviceChild[]};
export type DeviceWork={id:string;state:DeviceChild["state"];values:FieldValues|null;basis:string};
export type DeviceResult={id:string;state:DeviceChild["state"];values:FieldValues|null;result:EngineeringResult|null;powerDb:number|null;reason:string};
export type DeviceReceipt={schema:"CFDEI-aiv-device-receipt/1";key:string;inputSha256:string;resultSha256:string;plan:DevicePlan;children:DeviceResult[];sourceAccountingDb:number|null;pointPwlDb:null;lof:null;engineeringQualified:false;scope:string};
const fail=(m:string):never=>{throw Error(m)};
const record=(v:unknown,keys:string[])=>{if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))fail("Unsupported device-plan fields");return v as Record<string,unknown>};
const str=(v:unknown,max=500)=>typeof v==="string"&&v.length<=max?v:fail("Bounded text required");
const positive=(v:string|undefined,label:string)=>{if(!v?.trim()||!Number.isFinite(Number(v))||Number(v)<=0)fail(label+" requires a positive declared value");return Number(v)};
const same=(a:number,b:number)=>Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
export const blankChild=(id:string):DeviceChild=>({id,state:"unknown",mass:"",outlet:"",temperature:"",molarMass:"",sonic:"",basis:""});
export function newDevicePlan(doc:FlareDocument,caseId:string,sourceId:string,mode:DeviceMode):DevicePlan{return {schema:"CFDEI-aiv-device-plan/1",documentId:doc.graph.documentId,caseId,sourceId,mode,group:"",basis:"",reviewed:false,children:[blankChild("D1"),blankChild("D2")]}}
export function readDevicePlan(raw:unknown):DevicePlan{
 const r=record(raw,["schema","documentId","caseId","sourceId","mode","group","basis","reviewed","children"]);
 if(r.schema!=="CFDEI-aiv-device-plan/1"||(r.mode!=="parallel"&&r.mode!=="serial")||typeof r.reviewed!=="boolean"||!Array.isArray(r.children)||r.children.length<2||r.children.length>20)fail("Invalid bounded device plan");
 const children=(r.children as unknown[]).map(x=>{const c=record(x,["id","state","mass","outlet","temperature","molarMass","sonic","basis"]);if(!["active","unknown","inactive"].includes(String(c.state)))fail("Explicit child state required");return {id:str(c.id,100),state:c.state as DeviceChild["state"],mass:str(c.mass,100),outlet:str(c.outlet,100),temperature:str(c.temperature,100),molarMass:str(c.molarMass,100),sonic:str(c.sonic,100),basis:str(c.basis)}});
 if(children.some(c=>!/^[A-Za-z0-9_-]{1,100}$/.test(c.id))||new Set(children.map(c=>c.id)).size!==children.length)fail("Unique child IDs required");
 return {schema:"CFDEI-aiv-device-plan/1",documentId:str(r.documentId,200),caseId:str(r.caseId,200),sourceId:str(r.sourceId,200),mode:r.mode as DeviceMode,group:str(r.group,200),basis:str(r.basis),reviewed:r.reviewed as boolean,children};
}
export const deviceKey=(doc:FlareDocument,p:DevicePlan)=>JSON.stringify([flareKey(doc,p.caseId),readDevicePlan(p)]);
export function declaredParent(doc:FlareDocument,p:DevicePlan):SourceRow{
 const c=doc.cases.find(c=>c.id===p.caseId),row=c?.rows.find(r=>r.sourceId===p.sourceId);
 if(doc.graph.documentId!==p.documentId||!doc.graph.nodes.some(n=>n.id===p.sourceId&&n.kind==="source")||!c||!row||sourceEligibility(c,row).status!=="assessed")return fail("Select a reviewed active parent source in this operating case");
 return row;
}
export function prepareDeviceWork(doc:FlareDocument,raw:DevicePlan):DeviceWork[]{
 const p=readDevicePlan(raw),parent=declaredParent(doc,p),i=parent.inputs;
 if(!p.reviewed||!p.basis.trim()||!p.group.trim())fail("Explicit group, accounting basis and review required");
 const total=positive(i.mass_kg_s,"Parent total flow"),temperature=positive(i.temperature_k,"Parent temperature"),molarMass=positive(i.molar_mass_kg_kmol,"Parent molar mass");
 if(i.pressure_basis!=="absolute"&&i.pressure_basis!=="gauge")fail("Declared pressure datum required");
 const ref=i.pressure_basis==="gauge"?positive(i.reference_pa,"Gauge reference"):0;
 const pressure=(v:string|undefined,label:string)=>{if(!v?.trim()||!Number.isFinite(Number(v))||Number(v)+ref<=0)fail(label+" requires positive absolute pressure");return Number(v)};
 const upstream=pressure(i.up_pa,"Parent inlet"),downstream=pressure(i.down_pa,"Parent outlet");if(upstream<=downstream)fail("Parent pressure must fall");
 if(p.mode==="serial"&&p.children.some(c=>c.state!=="active"))fail("Serial stages must all be explicitly active; unknown/inactive continuity unresolved");
 let previous=upstream,sum=0;
 const work=p.children.map((c,index):DeviceWork=>{
  if(c.state!=="active")return {id:c.id,state:c.state,values:null,basis:c.basis};
  if(!c.basis.trim())fail(c.id+": declare operating/override provenance");
  const mass=positive(c.mass,c.id+" mass flow");
  const tin=p.mode==="serial"?positive(c.temperature,c.id+" stage temperature (no implied isothermal condition)"):c.temperature.trim()?positive(c.temperature,c.id+" temperature"):temperature;
  const mw=c.molarMass.trim()?positive(c.molarMass,c.id+" molar mass"):molarMass;
  if(!["nonsonic","sonic","upper_estimate"].includes(c.sonic))fail(c.id+": explicitly declare sonic correction");
  const from=p.mode==="serial"?previous:upstream,to=p.mode==="serial"?pressure(c.outlet,c.id+" outlet"):downstream;
  if(from<=to)fail(c.id+": stage pressure must fall");
  if(p.mode==="serial"){if(!same(mass,total))fail(c.id+": serial mass flow differs from declared parent");if(index===p.children.length-1&&!same(to,downstream))fail("Final stage outlet differs from declared parent");previous=to;}
  else {if(c.outlet.trim())fail(c.id+": parallel openings share parent pressure endpoints");sum+=mass;}
  const inputs:SourceInputs={pressure_basis:i.pressure_basis,reference_pa:i.reference_pa,up_pa:String(from),down_pa:String(to),mass_kg_s:String(mass),temperature_k:String(tin),molar_mass_kg_kmol:String(mw),sonic_factor:c.sonic};
  return {id:c.id,state:c.state,values:workerInputs({...parent,inputs}),basis:c.basis};
 });
 if(p.mode==="parallel"&&!p.children.some(c=>c.state==="unknown")&&!same(sum,total))fail("Declared parallel active openings must sum to parent total flow");
 if(sum>total&&!same(sum,total))fail("Declared parallel flow exceeds parent total");
 return work;
}
// Stable sum of distinct, reviewed child source powers; deliberately not a point prediction.
export function deviceAccounting(p:DevicePlan,results:DeviceResult[]):number|null{
 if(!p.reviewed||results.length!==p.children.length||new Set(results.map(r=>r.id)).size!==results.length||results.some((r,i)=>r.id!==p.children[i].id||r.state!==p.children[i].state||r.state==="unknown"||(r.state==="active"&&(r.powerDb===null||!Number.isFinite(r.powerDb)))))return null;
 const active=results.filter(r=>r.state==="active").map(r=>r.powerDb!);if(!active.length)return null;
 const max=Math.max(...active);return max+10*Math.log10(active.reduce((s,v)=>s+10**((v-max)/10),0));
}
export function deviceCsv(r:DeviceReceipt){return [["document_id","case_id","parent_source_id","group","mode","child_id","state","source_pwl_db","source_accounting_db_NOT_POINT","inputs_json","reason","basis","input_sha256","result_sha256","point_pwl_db","lof"],...r.children.map((c,i)=>[r.plan.documentId,r.plan.caseId,r.plan.sourceId,r.plan.group,r.plan.mode,c.id,c.state,c.powerDb,r.sourceAccountingDb,JSON.stringify(c.values),c.reason,r.plan.children[i].basis,r.inputSha256,r.resultSha256,null,null])].map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n"}
