import {checkedNumericalPayload} from "../numericalResult.ts";
import {reviewedSpatialFrameModes,type SpatialScenario} from './spatialReviewedFrameModes.ts';
self.onmessage=(e:MessageEvent<SpatialScenario>)=>{try{const result=reviewedSpatialFrameModes(e.data,(done,total)=>self.postMessage({type:'progress',done,total}));self.postMessage({type:'result',result:checkedNumericalPayload(result)})}catch(err){self.postMessage({type:'error',message:err instanceof Error?err.message:String(err)})}};
