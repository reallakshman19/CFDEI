import {checkedNumericalPayload} from "./numericalResult.ts";
import {makeSlugReceipt,type SlugDraft,type Mode} from "../workspace/slugCandidate";
self.onmessage=async(e:MessageEvent<{id:number;draft:SlugDraft;mode:Mode}>)=>{const {id,draft,mode}=e.data;try{const receipt=await makeSlugReceipt(draft,mode);self.postMessage({id,receipt:checkedNumericalPayload(receipt)})}catch(error){self.postMessage({id,error:error instanceof Error?error.message:String(error)})}};
