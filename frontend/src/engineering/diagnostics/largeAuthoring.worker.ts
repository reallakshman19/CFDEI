import {checkedNumericalPayload} from "../numericalResult.ts";
import {runLargeAuthoring} from './largeAuthoring';
import {LARGE_AUTHOR_MAX_UXML_BYTES} from '../uxml/largeAuthoringRecipe';
self.onmessage=async(e:MessageEvent)=>{
 const {token,input,verifyFile}=e.data;
 try{
  if(verifyFile!==undefined&&(!(verifyFile instanceof Blob)||verifyFile.size===0||verifyFile.size>LARGE_AUTHOR_MAX_UXML_BYTES))throw Error('Separate exact batch source verification limit is 64 MiB');
  const supplied=verifyFile===undefined?undefined:await verifyFile.arrayBuffer();
  const verified=supplied===undefined?undefined:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(supplied);
  const result=await runLargeAuthoring(input,verified);
  if(supplied!==undefined){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',supplied)),v=>v.toString(16).padStart(2,'0')).join('');if(supplied.byteLength!==result.receipt.sourceBytes||hash!==result.receipt.sourceSha256)throw Error('Provided source bytes differ from exact batch receipt');}
  self.postMessage({token,receipt:checkedNumericalPayload(result.receipt),xml:new Blob([result.xml],{type:'application/xml'}),draft:new Blob([result.draftJson],{type:'application/json'})});
 }catch(error){self.postMessage({token,error:error instanceof Error?error.message:String(error)})}
};
