import type {FieldValues} from '../engineering/values.ts';
export type FieldEvidence={field:'od_m'|'wall_m'|'id_m'|'tw_parent_od_m'|'tw_parent_wall_m';packId:string;packVersion:string;packSha256:string;rowId:string;basis:string;catalogValueM:number;fieldValue:number;fieldUnit:'SI'|'US';sources:{id:string;title:string;edition:string;locator:string;rights:string;originalValue:string;originalUnit:string;derivation:string}[];state:'APPLIED'|'OVERRIDDEN'};
export function twCatalogContextBasis(e:FieldEvidence){return 'Nominal catalog parent context (not plant geometry): '+e.packId+' '+e.packVersion+' / '+e.rowId+' · '+e.basis+' · pack SHA256 '+e.packSha256;}
export function readCatalogEvidence(raw:unknown,inputs:FieldValues,method:string|null='FIT'):FieldEvidence[]|undefined{
 if(raw===undefined)return undefined;if(!Array.isArray(raw)||raw.length>3)throw Error('Invalid catalog provenance');
 const text=(x:unknown,max=1000)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
 const tw=method==='TW'||method==='TW_EI',allowed=tw?['tw_parent_od_m','tw_parent_wall_m']:method==='FIT'?['od_m','wall_m','id_m']:method==='SBC'?['od_m','id_m']:[];
 const seen=new Set<string>();return raw.map(x=>{
  if(!x||!allowed.includes(x.field)||seen.has(x.field)||!text(x.packId,160)||!text(x.packVersion,80)||!text(x.rowId,160)||!text(x.basis)||!/^([a-f0-9]{64})$/.test(x.packSha256)||!((tw||method==='SBC')?x.fieldUnit==='SI':['SI','US'].includes(x.fieldUnit))||!['APPLIED','OVERRIDDEN'].includes(x.state)||![x.catalogValueM,x.fieldValue].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)||!Array.isArray(x.sources)||!x.sources.length||x.sources.length>30)throw Error('Invalid catalog field evidence');
  if(Math.abs(x.catalogValueM-x.fieldValue*(x.fieldUnit==='US'?.0254:1))>1e-10)throw Error('Catalog field unit mismatch');
  seen.add(x.field);const sources=x.sources.map((s:FieldEvidence['sources'][number])=>{if(!s||!text(s.id,160)||!text(s.title)||!text(s.edition)||!text(s.locator)||s.rights!=='REDISTRIBUTABLE_VERIFIED'||![s.originalValue,s.originalUnit,s.derivation].every(v=>typeof v==='string'&&v.length<=12000))throw Error('Invalid catalog source evidence');return {id:s.id,title:s.title,edition:s.edition,locator:s.locator,rights:s.rights,originalValue:s.originalValue,originalUnit:s.originalUnit,derivation:s.derivation};});
  const fieldUnit=method==='FIT'&&inputs.units==='US'?'US':'SI',fieldValue=Number(inputs[x.field]),physical=fieldValue*(fieldUnit==='US'?.0254:1);
  const matching=Number.isFinite(physical)&&Math.abs(physical-x.catalogValueM)<=1e-12*Math.max(1,Math.abs(x.catalogValueM))&&(!tw||inputs.tw_parent_basis===twCatalogContextBasis(x));
  return {field:x.field,packId:x.packId,packVersion:x.packVersion,packSha256:x.packSha256,rowId:x.rowId,basis:x.basis,catalogValueM:x.catalogValueM,fieldValue:x.state==='APPLIED'&&matching?fieldValue:x.fieldValue,fieldUnit:x.state==='APPLIED'&&matching?fieldUnit:x.fieldUnit,sources,state:x.state==='APPLIED'&&!matching?'OVERRIDDEN':x.state};
 });
}
