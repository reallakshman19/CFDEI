import {checkedNumericalPayload} from "../numericalResult.ts";
import {PIPE_MODAL_REVISION,pipeModes,type ModalReceipt} from "./pipeModes.ts";
import type {ModalWorkerRequest,ModalWorkerReply} from "./modalWorkerProtocol.ts";
self.onmessage=(event:MessageEvent<ModalWorkerRequest>)=>{
 const {runId,scenario,scenarioKey}=event.data,post=(msg:ModalWorkerReply)=>self.postMessage(msg);
 const start=performance.now();post({runId,type:"started"});
 const base={schema:"CFDEI-pipe-modal-receipt/1" as const,runId,scenario,scenarioKey,solverRevision:PIPE_MODAL_REVISION} as const;
 let receipt:ModalReceipt;
 try{const solution=checkedNumericalPayload(pipeModes(scenario,(completed,total)=>post({runId,type:"progress",completed,total})));receipt={...base,status:"completed",solution,solveMs:performance.now()-start};}
 catch(e){receipt={...base,status:"unassessed",reason:e instanceof Error?e.message:String(e),solveMs:performance.now()-start};}
 post({runId,type:"finished",receipt});
};
