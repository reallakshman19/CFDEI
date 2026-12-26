import {checkedNumericalPayload} from "./numericalResult.ts";
import {reviewedSbcFrame,type SbcFrameCase} from './sbcReviewedFrame.ts';
self.onmessage=(e:MessageEvent<SbcFrameCase>)=>{try{self.postMessage({result:checkedNumericalPayload(reviewedSbcFrame(e.data))})}catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)})}};
