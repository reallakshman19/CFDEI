import type {NativePreflight} from "../engineering/nativePreflight";
import type {TelemetryFrame} from "../hooks/useJobTelemetry";

type Geometry=NonNullable<NativePreflight["geometry"]>;
const numberFormat=new Intl.NumberFormat("en-US",{maximumSignificantDigits:7});
const fmt=(n:number)=>numberFormat.format(n);
const profileName=(p:string|null|undefined)=>p===undefined?"not reported":p??"Existing builder mesh";
const label=(name:string,n:number)=>name+" "+fmt(n)+" m";

function GeometrySchematic({g}:{g:Geometry}){
 if(g.kind==="fit"){
   const s=135/(g.radius+g.diameter),r=g.radius*s,d=g.diameter*s,x=267,y=49,axis=`M 93 ${y+r} H ${x} A ${r} ${r} 0 0 0 ${x+r} ${y} V 23`;
   return <svg viewBox="0 0 590 244" role="img" aria-label="90-degree elbow section with centreline and pipe ID" className="native-schematic">
     <path d={axis} stroke="#38bdf8" strokeWidth={d+3} fill="none"/>
     <path d={axis} stroke="#223650" strokeWidth={d} fill="none"/>
     <path d={axis} stroke="#cbd5e1" strokeDasharray="5 6" fill="none"/>
     <path d={`M ${x} ${y} l ${r/Math.SQRT2} ${r/Math.SQRT2}`} stroke="#fbbf24" strokeDasharray="3 4" fill="none"/>
     <text x="24" y="207">{label("Pipe ID",g.diameter)}</text>
     <text x="24" y="225">{label("Centreline radius",g.radius)} · 90° bend</text>
     <text x="101" y={y+r+4}>Inlet →</text><text x={x+r+d/2+8} y="39">↑ Outlet</text>
   </svg>;
 }
 if(g.kind==="fip"){
   const H=g.circular?g.diameter:g.diameter*Math.sqrt(Math.PI)/2;
   const B=g.circular?g.branch:g.branch*Math.sqrt(Math.PI)/2;
   const s=Math.min(172/(H+g.length),255/(2*H)),h=H*s,w=B*s,L=g.length*s,cx=225,top=28,header=top+L;
   const chamfer=g.chamfer*s;
   return <svg viewBox="0 0 590 253" role="img" aria-label="Dead-leg tee section with closed cap and ordered pressure probes" className="native-schematic">
     <rect x="45" y={header} width="367" height={h} fill="#223650" stroke="#38bdf8"/>
     <path d={`M ${cx-w/2-chamfer} ${header} L ${cx-w/2} ${header-chamfer} V ${top} H ${cx+w/2} V ${header-chamfer} L ${cx+w/2+chamfer} ${header}`} fill="#223650" stroke="#38bdf8"/>
     <text x="460" y={top+4}>Closed cap</text>
     <line x1={cx+w/2} x2="451" y1={top} y2={top} stroke="#64748b"/>
     <text x="45" y="226">{label("Header ID",g.diameter)} · {label("Branch ID",g.branch)}</text>
     <text x="45" y="244">{label("Crown to cap",g.length)} · {g.circular?"circular sharp saddle":"area-equivalent square section"}</text>
     <text x="53" y={header+h+15}>Inlet → outlet</text>
     {g.probes.map((p,i)=><circle key={p.name} cx={cx} cy={header-p.fraction*L} r={i===0?4.5:3.5} fill={i===0?"#fbbf24":"#a78bfa"} stroke="#111827"><title>{p.name}: {label("from crown",p.fromCrownM)}</title></circle>)}
   </svg>;
 }
 const s=Math.min(155/g.height,235/g.root),h=g.height*s,L=g.length*s,root=g.root*s,tip=g.tip*s,bore=g.bore*s,thick=g.tipThickness*s,cx=266,y=28;
 return <svg viewBox="0 0 590 258" role="img" aria-label="Thermowell cross section with root, bore, closed tip and clearance" className="native-schematic">
   <rect x="43" y={y} width="440" height={h} fill="#193049" stroke="#38bdf8"/>
   <path d={`M ${cx-root/2} ${y} H ${cx+root/2} L ${cx+tip/2} ${y+L} H ${cx-tip/2} Z`} fill="#7962b2" stroke="#c4b5fd"/>
   <rect x={cx-bore/2} y={y} width={bore} height={L-thick} fill="#0f172a" stroke="#c4b5fd"/>
   <line x1={cx+root/2+12} x2={cx+root/2+12} y1={y} y2={y+h} stroke="#cbd5e1" strokeDasharray="2 4"/>
   <text x="48" y={y+16}>Crossflow →</text><text x="309" y={y-9}>Wall attachment · insertion along +Z ↓</text>
   <text x="42" y="208">{label("Insertion",g.length)} · {label("Bore",g.bore)} · {label("tip cap",g.tipThickness)}</text>
   <text x="42" y="228">{label("Root OD",g.root)} · {label("Tip OD",g.tip)}</text>
   <text x="42" y="248">{label("Tip clearance",g.height-g.length)} · square channel</text>
 </svg>;
}

export function MeshQaReceipt({frame,label="Submitted job"}:{frame?:TelemetryFrame|null;label?:string}){
 const qa=frame?.qa_metrics;
 const observed=frame?.run_kind==="LIVE_SOLVER"&&qa?.passed===true&&typeof qa.cells==="number"&&Number.isSafeInteger(qa.cells)&&qa.cells>0&&
   typeof qa.min_volume_m3==="number"&&Number.isFinite(qa.min_volume_m3)&&qa.min_volume_m3>0&&
   typeof qa.max_non_orthogonality_deg==="number"&&Number.isFinite(qa.max_non_orthogonality_deg)&&qa.max_non_orthogonality_deg>=0&&qa.max_non_orthogonality_deg<=65;
 if(!frame)return null;
 return <div className="native-mesh-receipt">
   <p><strong>{label}:</strong> {frame.job_id}{frame.case_type&&" · "+frame.case_type} · profile {profileName(frame.mesh_profile)}.</p>
   {observed
     ?<p data-mesh-qa="observed">Native checkMesh passed: {fmt(qa.cells!)} cells, minimum volume {qa.min_volume_m3!.toPrecision(5)} m³, maximum non-orthogonality {fmt(qa.max_non_orthogonality_deg!)}°. {frame.worker_build?"Worker build: "+frame.worker_build+".":"Worker build not reported."} This does not establish solver completion or engineering qualification.</p>
     :<p data-mesh-qa="unverified">Native mesh QA not verified for this job{frame.run_kind==="SYNTHETIC_REGRESSION"?" (synthetic regression)":""}.</p>}
 </div>;
}
export function NativeMeshPreflight({preflight,submitted,stale}:{preflight:NativePreflight;submitted?:TelemetryFrame|null;stale?:boolean}){
 const g=preflight.geometry;
 return <section className="native-preflight" aria-label="Geometry and mesh preflight">
   <h3>Geometry and mesh preflight</h3>
   <p><strong>Local request preview</strong> · {profileName(preflight.profile==="default"?null:preflight.profile)} · No native mesh generated here.</p>
   {preflight.issues.length>0?<div role="alert"><strong>Check before submitting</strong>
     <ul>{preflight.issues.map(message=><li key={message}>{message}</li>)}</ul></div>:<p data-preflight-valid>Selected geometry and unit checks passed. Native request validation and mesh QA still apply.</p>}
   <div className="native-preflight-grid">
     <div>{g?<GeometrySchematic g={g}/>:<p>Correct the geometry to show its section.</p>}
       <p>{preflight.boundaries}</p>
       {g?.kind==="fip"&&<table aria-label="Native pressure probe order"><thead><tr><th>Channel</th><th>Fraction</th><th>From crown (m)</th><th>Y (m)</th></tr></thead>
         <tbody>{g.probes.map(p=><tr key={p.name}><th scope="row">{p.name}</th><td>{fmt(p.fraction)}</td><td>{fmt(p.fromCrownM)}</td><td>{fmt(p.axisYM)}</td></tr>)}</tbody></table>}
     </div>
     <dl className="native-mesh-values">{preflight.entries.map(row=><div key={row.key}><dt>{row.name}</dt>
       <dd data-preflight={row.key} data-value={row.value}>{fmt(row.value)}{row.unit?" "+row.unit:""}</dd></div>)}</dl>
   </div>
   {stale?<p data-mesh-qa="stale">Previous native job is stale for this draft: its submitted request differs from the current inputs or mesh profile. See the job monitor for its own receipt.</p>
     :submitted?<MeshQaReceipt frame={submitted} label="Matching submitted request"/>
       :<p data-mesh-qa="unverified">No native mesh QA receipt is attached to this draft.</p>}
 </section>;
}
