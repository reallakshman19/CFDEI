import {checkedNumericalPayload} from "./numericalResult.ts";
import {solveDynamic} from './dynamicResponse.ts';
self.onmessage=(event:MessageEvent<{id:number;request:unknown}>)=>{
 const {id,request}=event.data;
 try{self.postMessage({id,type:'completed',result:checkedNumericalPayload(solveDynamic(request))})}
 catch(e){self.postMessage({id,type:'failed',error:e instanceof Error?e.message:String(e)})}
};
