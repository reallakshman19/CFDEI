import {checkedNumericalPayload} from "../numericalResult.ts";
import {runSourceLinkedAcoustic,type SourceAcousticRequest} from './sourceLinkedAcoustic';
import {LARGE_AUTHOR_MAX_UXML_BYTES} from '../uxml/largeAuthoringRecipe';
import {bindingSha256,canonicalBinding} from '../../workspace/sourceBindingDigest';
export type SourceAcousticReceipt=Awaited<ReturnType<typeof runSourceLinkedAcoustic>>;
export type SourceAcousticWorkerRequest={token:string;request:SourceAcousticRequest;requestSha256:string;sourceFile:Blob};
self.onmessage=async(e:MessageEvent<SourceAcousticWorkerRequest>)=>{
 const {token,request,requestSha256,sourceFile}=e.data;
 try{if(bindingSha256(canonicalBinding(request))!==requestSha256)throw Error('Reviewed source request digest mismatch');
 if(!(sourceFile instanceof Blob)||sourceFile.size<1||sourceFile.size>LARGE_AUTHOR_MAX_UXML_BYTES)throw Error('Exact synthetic source file required, up to 64 MiB');
 const bytes=await sourceFile.arrayBuffer(),actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(actual!==request.expectedSourceSha256)throw Error('Actual UXML bytes do not match reviewed SHA256');
 const xml=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),receipt=await runSourceLinkedAcoustic(request,xml);
 if(receipt.sourceSha256!==actual||receipt.sourceBytes!==bytes.byteLength||receipt.requestSha256!==requestSha256)throw Error('Verified exact source custody mismatch');
 self.postMessage({token,receipt:checkedNumericalPayload(receipt)});}catch(err){self.postMessage({token,error:err instanceof Error?err.message:String(err)});}
};
