import {checkedNumericalPayload} from "../numericalResult.ts";
/// <reference lib="webworker" />
import {readRawArchive} from './bundle';
import {analyzeRaw,settingsFrom,type Settings} from './analysis';
import type {ExpectedJob} from '../nativeBundle';
self.onmessage=async(e:MessageEvent<{id:number;kind:'verify'|'analyze';buffer:ArrayBuffer;expected:ExpectedJob;settings?:Settings}>)=>{
 const {id,kind,buffer,expected,settings}=e.data;
 try{self.postMessage({id,kind:'progress',completed:0,total:1,stage:'Verifying original raw bytes'});const raw=await readRawArchive(buffer,expected);
  if(kind==='verify'){self.postMessage({id,kind:'verified',summary:{sha:raw.sha256,runKind:raw.manifest.run_kind,segments:raw.manifest.histories.length,caseType:raw.spec.case_type,settings:settingsFrom(raw.spec)}});return;}
  if(!settings)throw Error('Explicit post-processing settings required');
  const r=analyzeRaw(raw,settings,(completed,total)=>self.postMessage({id,kind:'progress',completed,total,stage:'Processing local history'}));
  self.postMessage({id,kind:'completed',result:checkedNumericalPayload(r)});
 }catch(error){self.postMessage({id,kind:'error',error:error instanceof Error?error.message:String(error)});}
};
