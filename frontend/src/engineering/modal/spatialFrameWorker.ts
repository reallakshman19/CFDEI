import {checkedNumericalPayload} from "../numericalResult.ts";
import {spatialFrameModes,type SpatialScenario} from './spatialFrameModes.ts';
self.onmessage=(e:MessageEvent<SpatialScenario>)=>{try{const result=spatialFrameModes(e.data,(done,total)=>self.postMessage({type:'progress',done,total}));self.postMessage({type:'result',result:checkedNumericalPayload(result)})}catch(err){self.postMessage({type:'error',message:err instanceof Error?err.message:String(err)})}};
