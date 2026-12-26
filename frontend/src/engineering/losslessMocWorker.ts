import {checkedNumericalPayload} from "./numericalResult.ts";
import {solveLosslessMoc} from './losslessMoc';
self.onmessage=(e:MessageEvent<{id:number;request:unknown}>)=>{try{self.postMessage({id:e.data.id,result:checkedNumericalPayload(solveLosslessMoc(e.data.request))})}catch(error){self.postMessage({id:e.data.id,error:error instanceof Error?error.message:String(error)})}};
