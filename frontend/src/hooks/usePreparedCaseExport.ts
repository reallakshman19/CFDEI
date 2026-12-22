import {useEffect,useState} from "react";
import {withDigest,type LocalProject} from "../engineering/project";
type Prepared={source:LocalProject;value:Awaited<ReturnType<typeof withDigest>>;error?:undefined}|{source:LocalProject;value:null;error:string};
/** Digest the exact current snapshot before the user clicks. A download must
 * occur in the original user activation, not following an async crypto call.
 * Never reuse a previously prepared snapshot after an edit or recomputation. */
export function usePreparedCaseExport(project:LocalProject|null){
 const [prepared,setPrepared]=useState<Prepared|null>(null);
 useEffect(()=>{
   let current=true;
   if(!project){setPrepared(null);return;}
   void withDigest(project).then(value=>{if(current)setPrepared({source:project,value});},e=>{if(current)setPrepared({source:project,value:null,error:String(e)});});
   return()=>{current=false;};
 },[project]);
 const active=prepared?.source===project?prepared:null;
 return {value:active?.value??null,error:active?.error};
}
