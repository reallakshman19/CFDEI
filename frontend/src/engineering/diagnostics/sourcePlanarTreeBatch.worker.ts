import {checkedNumericalPayload} from "../numericalResult.ts";
import {solveExactPlanarTreeFiles} from './sourcePlanarTreeBatch';
self.onmessage=async(e:MessageEvent<{token:number;source:File;assignment:File;accepted:boolean;includeModeShapes?:boolean}>)=>{
 const {token,source,assignment,accepted,includeModeShapes}=e.data;
 try{self.postMessage({token,receipt:checkedNumericalPayload(await solveExactPlanarTreeFiles(source,assignment,accepted,includeModeShapes===true))})}catch(error){self.postMessage({token,error:error instanceof Error?error.message:String(error)})}
};
