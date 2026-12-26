import {checkedNumericalPayload} from "./numericalResult.ts";
import {reviewedAcoustic,r11Scope,type AcousticInput} from './r11Acoustic';
import {bindingSha256,canonicalBinding} from '../workspace/sourceBindingDigest';
export type Request={runId:string;input:AcousticInput;inputSha256:string};
export type Receipt={schema:'cfdei-r11-reviewed-acoustic/1';runId:string;scope:string;engineeringQualified:false;input:AcousticInput;inputSha256:string;result:ReturnType<typeof reviewedAcoustic>;resultSha256:string};
self.onmessage=(e:MessageEvent<Request>)=>{
 const {runId,input,inputSha256}=e.data;
 if(bindingSha256(canonicalBinding(input))!==inputSha256){self.postMessage({runId,error:'Input binding mismatch'});return;}
 try{const result=checkedNumericalPayload(reviewedAcoustic(input));
 const receipt:Receipt={schema:'cfdei-r11-reviewed-acoustic/1',runId,scope:r11Scope,engineeringQualified:false,input,inputSha256,result,resultSha256:bindingSha256(canonicalBinding(result))};
 self.postMessage(receipt);}catch(e){self.postMessage({runId,error:e instanceof Error?e.message:String(e)})}
};
