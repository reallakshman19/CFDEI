import { useState } from "react";
import { saveApiBase } from "../apiClient";

export function ApiConnection({base, status, onChange}: {base:string; status:string; onChange:(base:string)=>void}) {
  const [value,setValue] = useState(base);
  const [error,setError] = useState("");
  return <section style={{marginTop:12,padding:12,border:"1px solid #334155",borderRadius:8}}>
    <form onSubmit={e=>{e.preventDefault();try{onChange(saveApiBase(value));setError("");}catch(err){setError(String(err));}}}
      style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
      <label>Backend API <input type="text" placeholder="https://your-api.example/api/v1" value={value}
        onChange={e=>setValue(e.target.value)} style={{minWidth:220}} /></label>
      <button type="submit">Connect</button>
      <span role="status">{status}</span>
    </form>
    {error && <p role="alert">{error}</p>}
    {!base && <p>Native backend disconnected. The local engineering workbench runs without an API; connect a trusted backend only for native CFD/FSI and server persistence.</p>}
  </section>;
}
