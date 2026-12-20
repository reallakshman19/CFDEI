import {run,type Method} from "./runner.ts";
import type {FieldValues} from "./values.ts";
self.onmessage=(e:MessageEvent<{id:number;method:Method;values:FieldValues}>)=>{
  const {id,method,values}=e.data;
  try {self.postMessage({id,result:run(method,values)});}
  catch(error){self.postMessage({id,error:error instanceof Error?error.message:String(error)});}
};
