import {checkedNumericalPayload} from "./numericalResult.ts";
/// <reference lib="webworker" />
import domain from '../../qualification/fluid/domain.json';
import reference from '../../qualification/fluid/reference.json';
import pin from '../../qualification/fluid/vendor-pin.json';
// @ts-expect-error Shared R5 JavaScript engine has no TypeScript declarations.
import {createEngine} from '../../qualification/fluid/engine.mjs';
import type {FluidState,FluidReceipt} from './fluidAdoption';
type Engine={calculate:(state:FluidState)=>FluidReceipt};
let loading:Promise<Engine>|undefined;
async function verified(name:string){
 const file=pin.files.find(f=>f.name===name)!;
 const url=new URL(import.meta.env.BASE_URL+'assets/cfdei-fluid-r6/coolprop-'+file.sha256+'.'+name.split('.').pop(),self.location.origin);
 const response=await fetch(url,{credentials:'omit',redirect:'error'});
 if(!response.ok||response.url!==url.href)throw Error('Pinned offline property pack unavailable; prepare the static app online first.');
 const bytes=await response.arrayBuffer();if(bytes.byteLength!==file.bytes)throw Error('Property pack size mismatch: '+name);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==file.sha256)throw Error('Property pack SHA-256 mismatch: '+name);
 return bytes;
}
async function init():Promise<Engine>{
 const [js,wasm]=await Promise.all([verified('coolprop.js'),verified('coolprop.wasm')]);
 const url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
 try{const {default:createCoolProp}=await import(/* @vite-ignore */ url);const cp=await createCoolProp({wasmBinary:new Uint8Array(wasm),locateFile:(name:string)=>{if(name!=='coolprop.wasm')throw Error('Unexpected property pack asset');return name;}});
 return createEngine(cp,domain,reference,pin);}
 finally{URL.revokeObjectURL(url);}
}
self.onmessage=async(e:MessageEvent<{id:number;state:FluidState}>)=>{
 const {id,state}=e.data;
 try{const engine=await(loading??=init());const result=engine.calculate(state);self.postMessage({id,result:checkedNumericalPayload(result)});}
 catch(error){self.postMessage({id,error:error instanceof Error?error.message:String(error)});}
};
