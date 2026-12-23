import type {Device} from './cavitationNetwork.ts';
const MARK='\nCFDEI CAV shared operating context/1: ';
export type SharedCavBasis={fluid:string;temperature:string;source:string};
type PreviousPv={basis:Device['pvBasis'];source:string;value:string};
type Stored=SharedCavBasis&{previousPv:PreviousPv};
const text=(x:unknown)=>{if(typeof x!=='string'||!x.trim()||x.length>1000)throw Error('Explicit shared fluid/temperature source required');return x};
const validTemperature=(s:string)=>{if(!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)||!Number.isFinite(Number(s))||Number(s)<=0)throw Error('Explicit positive temperature K required');return s};
const historical=(x:unknown):PreviousPv=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==3||!['basis','source','value'].every(k=>Object.prototype.hasOwnProperty.call(x,k)))throw Error('Malformed historical Pv evidence');const r=x as PreviousPv;if(!['','entered','local-fluid','B5'].includes(r.basis)||typeof r.source!=='string'||typeof r.value!=='string'||r.source.length>1000||r.value.length>1000)throw Error('Malformed historical Pv evidence');return r};
export function readSharedCavBasis(n:Device):{base:string;shared:Stored|null}{
 const i=n.basis.indexOf(MARK);if(i<0)return {base:n.basis,shared:null};const base=n.basis.slice(0,i);const r=JSON.parse(n.basis.slice(i+MARK.length));
 if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==4||!['fluid','temperature','source','previousPv'].every(k=>Object.prototype.hasOwnProperty.call(r,k)))throw Error('Malformed shared device fluid basis');
 const shared={fluid:text(r.fluid),temperature:validTemperature(text(r.temperature)),source:text(r.source),previousPv:historical(r.previousPv)};
 if(shared.fluid!==n.fluid||shared.temperature!==n.temperature)throw Error('Shared fluid/temperature provenance mismatch');
 return {base,shared};
}
export function writeSharedCavBasis(n:Device,shared:SharedCavBasis){
 const {base,shared:prior}=readSharedCavBasis(n);if(!base.trim()||base.includes(MARK))throw Error('Explicit device and direction basis required before shared operating context');
 const checked={fluid:text(shared.fluid),temperature:validTemperature(text(shared.temperature)),source:text(shared.source),previousPv:n.pvBasis?{basis:n.pvBasis,source:n.pvSource,value:n.pv}:prior?.previousPv??{basis:n.pvBasis,source:n.pvSource,value:n.pv}},basis=base+MARK+JSON.stringify(checked);
 if(basis.length>1000)throw Error('Shared device source exceeds existing text bound; no truncation');
 return {...n,fluid:checked.fluid,temperature:checked.temperature,basis,confirmed:false,
 // An old vapour-pressure value is not evidence for the changed operating state.
 // Preserve the number visibly in the existing manual field but remove its adopted basis/source.
 pvBasis:'' as const,pvSource:''};
}
export function releaseSharedCavBasis(n:Device){
 const {base,shared}=readSharedCavBasis(n);if(!shared)return n;
 const basis=base+'\nHistorical shared fluid/temperature (not current): '+JSON.stringify({...shared,releasePv:{basis:n.pvBasis,source:n.pvSource,value:n.pv}});
 if(basis.length>1000)throw Error('Historical fluid source exceeds existing text bound; preserve the previous case export and enter a separate reviewed device');
 return {...n,basis,confirmed:false,pvBasis:'' as const,pvSource:''};
}
