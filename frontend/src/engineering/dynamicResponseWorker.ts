import {solveDynamic} from './dynamicResponse.ts';
self.onmessage=(event:MessageEvent<{id:number;request:unknown}>)=>{
 const {id,request}=event.data;
 try{self.postMessage({id,type:'completed',result:solveDynamic(request)})}
 catch(e){self.postMessage({id,type:'failed',error:e instanceof Error?e.message:String(e)})}
};
