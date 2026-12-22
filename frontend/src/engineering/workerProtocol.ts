import type {Method} from "./runner.ts";
import type {EngineeringResult,FieldValues} from "./values.ts";

export type WorkerRequest={id:number;method:Method;values:FieldValues;telemetry?:boolean};
export type WorkerReply=
  |{id:number;type:"started"}
  |{id:number;type:"progress";completed:number;total:number}
  |{id:number;type:"completed";result:EngineeringResult;solveMs:number}
  |{id:number;type:"failed";error:string;solveMs:number};
