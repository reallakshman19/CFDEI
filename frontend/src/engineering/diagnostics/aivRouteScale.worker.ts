import {runAivScale,type AivScaleInput} from "./aivRouteScale.ts";
self.onmessage=async(e:MessageEvent<{token:number;input:AivScaleInput}>)=>{const {token,input}=e.data;try{self.postMessage({token,receipt:await runAivScale(input)})}catch(error){self.postMessage({token,error:String(error)})}};
