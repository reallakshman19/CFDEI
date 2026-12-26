import {checkedNumericalPayload} from "../numericalResult.ts";
import {solveUniformScale,type ScaleInput} from './uniformScale';
self.onmessage=(event:MessageEvent<{token:number;input:ScaleInput}>)=>{
 const {token,input}=event.data;try{self.postMessage({token,receipt:checkedNumericalPayload(solveUniformScale(input))})}catch(e){self.postMessage({token,error:e instanceof Error?e.message:String(e)})}
};
