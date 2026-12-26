import {solveLosslessMoc} from './losslessMoc';
self.onmessage=(e:MessageEvent<{id:number;request:unknown}>)=>{try{self.postMessage({id:e.data.id,result:solveLosslessMoc(e.data.request)})}catch(error){self.postMessage({id:e.data.id,error:error instanceof Error?error.message:String(error)})}};
