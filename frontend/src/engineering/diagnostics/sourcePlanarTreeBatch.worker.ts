import {checkedNumericalPayload} from "../numericalResult.ts";
import {solveExactPlanarTreeFiles} from './sourcePlanarTreeBatch';
self.onmessage=async(e:MessageEvent<{token:number;source:File;assignment:File;accepted:boolean}>)=>{
 const {token,source,assignment,accepted}=e.data;
 try{self.postMessage({token,receipt:checkedNumericalPayload(await solveExactPlanarTreeFiles(source,assignment,accepted))})}catch(error){self.postMessage({token,error:error instanceof Error?error.message:String(error)})}
};
