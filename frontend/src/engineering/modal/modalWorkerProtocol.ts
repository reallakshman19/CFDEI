import type {ModalScenario,ModalReceipt} from "./pipeModes.ts";
export type ModalWorkerRequest={runId:string;scenario:ModalScenario;scenarioKey:string};
export type ModalWorkerReply=
 |{runId:string;type:"started"}
 |{runId:string;type:"progress";completed:number;total:number}
 |{runId:string;type:"finished";receipt:ModalReceipt};
