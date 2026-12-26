import {checkedNumericalPayload} from "./numericalResult.ts";
import {reviewedAcousticTree,TREE_SCOPE,type TreeInput} from './r23AcousticTree';
import {bindingSha256,canonicalBinding} from '../workspace/sourceBindingDigest';
export type TreeRequest={runId:string;input:TreeInput;inputSha256:string};
export type TreeReceipt={schema:'CFDEI-R23-acoustic-tree/1';runId:string;scope:string;engineeringQualified:false;input:TreeInput;inputSha256:string;result:ReturnType<typeof reviewedAcousticTree>;resultSha256:string};
self.onmessage=(e:MessageEvent<TreeRequest>)=>{const {input,runId,inputSha256}=e.data;if(bindingSha256(canonicalBinding(input))!==inputSha256){self.postMessage({runId,error:'Input binding mismatch'});return;}try{const result=checkedNumericalPayload(reviewedAcousticTree(input));const receipt:TreeReceipt={schema:'CFDEI-R23-acoustic-tree/1',runId,scope:TREE_SCOPE,engineeringQualified:false,input,inputSha256,result,resultSha256:bindingSha256(canonicalBinding(result))};self.postMessage(receipt);}catch(e){self.postMessage({runId,error:e instanceof Error?e.message:String(e)})}};
