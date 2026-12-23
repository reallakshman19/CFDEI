import type {EdgeRow} from "./sbcTopology.ts";
// The v1 basis stays a string. The versioned suffix is explicit nominal
// geometry evidence, not a new qualification or authenticated plant record.
const mark="\nCFDEI SBC nominal section/1: ";
type Source={id:string;title:string;edition:string;locator:string;rights:"REDISTRIBUTABLE_VERIFIED";originalValue:string;originalUnit:string;derivation:string};
type CatalogOrigin={kind:"catalog nominal";value:string;packId:string;version:string;sha256:string;rowId:string;field:"od_m"|"id_m";sources:Source[]};
type ManualOrigin={kind:"individual manual";value:string;basis:string};
export type SectionOrigin=CatalogOrigin|ManualOrigin;
export type SectionOrigins={od:SectionOrigin;bore:SectionOrigin};
const exact=(x:unknown,k:string[])=>{if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).length!==k.length||k.some(a=>!Object.prototype.hasOwnProperty.call(x,a)))throw Error("Invalid SBC section evidence");return x as Record<string,unknown>};
const str=(x:unknown)=>{if(typeof x!=="string"||!x.trim()||x.length>1000)throw Error("Invalid SBC section source text");return x};
const numeric=(s:string,strict:boolean)=>{if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s.trim())||!Number.isFinite(Number(s))||(strict?Number(s)<=0:Number(s)<0))throw Error("Invalid explicit SBC section dimension");return Number(s)};
export function parseSbcSectionBasis(e:EdgeRow):{section:string;origins:SectionOrigins|null}{
 const i=e.basis.indexOf(mark);if(i<0)return {section:e.basis,origins:null};
 const section=e.basis.slice(0,i),r=exact(JSON.parse(e.basis.slice(i+mark.length)),["od","bore"]);
 const origins=Object.fromEntries((["od","bore"] as const).map(k=>{const v=r[k] as Record<string,unknown>;if(v?.kind==="individual manual"){const x=exact(v,["kind","value","basis"]);const value=str(x.value);if(value!==e[k])throw Error(e.id+" section provenance value mismatch");numeric(value,k==="od");return [k,{kind:"individual manual",value,basis:str(x.basis)}];}
 const x=exact(v,["kind","value","packId","version","sha256","rowId","field","sources"]),value=str(x.value);if(x.kind!=="catalog nominal"||value!==e[k]||x.field!==(k==="od"?"od_m":"id_m")||typeof x.sha256!=="string"||!/[a-f0-9]{64}/.test(x.sha256)||x.sha256.length!==64||!Array.isArray(x.sources)||!x.sources.length||x.sources.length>30)throw Error(e.id+" invalid nominal catalog section provenance");
 numeric(value,true);const sources=x.sources.map(s=>{const y=exact(s,["id","title","edition","locator","rights","originalValue","originalUnit","derivation"]);if(y.rights!=="REDISTRIBUTABLE_VERIFIED")throw Error("SBC nominal source rights not eligible");return {id:str(y.id),title:str(y.title),edition:str(y.edition),locator:str(y.locator),rights:y.rights,originalValue:str(y.originalValue),originalUnit:str(y.originalUnit),derivation:typeof y.derivation==="string"&&y.derivation.length<=1000?y.derivation:(()=>{throw Error("Invalid nominal derivation")})()}});return [k,{kind:"catalog nominal",value,packId:str(x.packId),version:str(x.version),sha256:x.sha256,rowId:str(x.rowId),field:x.field,sources}]})) as SectionOrigins;
 return {section,origins};
}
export function serializeSbcSectionBasis(section:string,origins:SectionOrigins){
 if(section.includes(mark))throw Error("Reserved SBC section evidence marker");const basis=section+mark+JSON.stringify(origins);
 if(basis.length>1000)throw Error("Selected catalog source evidence exceeds SBC v1 record bound; use explicit reviewed manual entry; no source truncated");
 return basis;
}
export function editSbcSectionBasis(old:EdgeRow,next:EdgeRow,manual:string){
 const {origins}=parseSbcSectionBasis(old);if(!origins){if(next.basis.includes(mark))throw Error("Reserved SBC section evidence marker");return next;}
 const changed=(["od","bore"] as const).filter(k=>old[k]!==next[k]);const out={...origins};for(const k of changed){numeric(next[k],k==="od");out[k]={kind:"individual manual",value:next[k],basis:str(manual)};}
 return {...next,basis:serializeSbcSectionBasis(next.basis,out)};
}
