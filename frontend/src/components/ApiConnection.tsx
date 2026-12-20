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
      <button type="submit">Connect</button>{base&&<button type="button" onClick={()=>onChange(saveApiBase(""))}>Disconnect</button>}
      <span role="status">{status}</span>
    </form>
    {error && <p role="alert">{error}</p>}
    {!base && <p>Native backend disconnected. Local reference screening and calculations need no API or login.</p>}
    <details><summary>Native solver connection</summary><p>Use a self-hosted CFDEI Docker Compose backend with its configured HTTPS API endpoint ending in /api/v1, authentication and explicit CORS origin. No paid API is required. A local HTTP backend can be used from a locally served HTTP frontend.</p><a href="https://github.com/reallakshman19/CFDEI#quick-start-docker-compose" target="_blank" rel="noreferrer">Backend installation instructions</a></details>
  </section>;
}
