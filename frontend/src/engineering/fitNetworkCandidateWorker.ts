import {checkedNumericalPayload} from "./numericalResult.ts";
import {makeFitNetworkReceipt,type NetworkModalDraft} from "../workspace/fitNetworkCandidate";
self.onmessage=async(e:MessageEvent<{id:number;draft:NetworkModalDraft}>)=>{const {id,draft}=e.data;try{const receipt=await makeFitNetworkReceipt(draft,(completed,total)=>self.postMessage({id,progress:{completed,total}}));self.postMessage({id,receipt:checkedNumericalPayload(receipt)})}catch(error){self.postMessage({id,error:error instanceof Error?error.message:String(error)})}};
