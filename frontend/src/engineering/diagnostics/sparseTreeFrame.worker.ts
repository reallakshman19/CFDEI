import {solveSparseTreeFrame,type TreeInput} from './sparseTreeFrame';
self.onmessage=(e:MessageEvent<{token:number;input:TreeInput}>)=>{const {token,input}=e.data;try{self.postMessage({token,receipt:solveSparseTreeFrame(input)})}catch(error){self.postMessage({token,error:error instanceof Error?error.message:String(error)})}};
