import {useState} from "react";
import {nativeBenchmarks,type NativeBenchmark} from "../engineering/nativeBenchmarks";

export function NativeBenchmarkPicker({loaded,onLoad,external=false}:{loaded:string;onLoad:(benchmark:NativeBenchmark)=>void;external?:boolean}){
 const [id,setId]=useState("");
 return <>
  <div className="benchmark-controls">
   <label>Native benchmark<select aria-label="Native benchmark" value={id} onChange={e=>setId(e.target.value)}>
    <option value="">Choose a native benchmark</option>
    {["Archived native inputs","Configured circular sweep inputs"].map(group=><optgroup key={group} label={group}>{nativeBenchmarks.filter(b=>b.group===group).map(b=><option key={b.id} value={b.id}>{b.label}</option>)}</optgroup>)}
   </select></label>
   <button disabled={!id} onClick={()=>{const b=nativeBenchmarks.find(x=>x.id===id);if(b)onLoad(b);}}>Load native benchmark</button>
  </div>
  {loaded&&<p className="benchmark-note" role="status">Last loaded: {loaded}. Editable prefill only. {external?"External job requires explicit ZIP export and compatible separately installed solver;":"Native job requires connected solver API and explicit Launch Solver Job;"} harness-only time-step/precursor controls may differ from the archived run. No archived results are presented as current results.</p>}
 </>;
}
