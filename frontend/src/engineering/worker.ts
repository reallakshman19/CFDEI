import {run} from "./runner.ts";
import type {WorkerRequest,WorkerReply} from "./workerProtocol.ts";

self.onmessage=(e:MessageEvent<WorkerRequest>)=>{
  const {id,method,values,telemetry}=e.data;
  const post=(event:WorkerReply)=>self.postMessage(event);
  if(telemetry)post({id,type:"started"});
  const started=performance.now();
  try {
    let lastProgress=started;
    const result=run(method,values,telemetry&&method==="DFG2D"?(completed,total)=>{
      const now=performance.now();
      if(now-lastProgress>=100||completed===total){
        post({id,type:"progress",completed,total});lastProgress=now;
      }
    }:undefined);
    if(telemetry)post({id,type:"completed",result,solveMs:performance.now()-started});
    else self.postMessage({id,result});
  }catch(cause){
    const error=cause instanceof Error?cause.message:String(cause);
    if(telemetry)post({id,type:"failed",error,solveMs:performance.now()-started});
    else self.postMessage({id,error});
  }
};
