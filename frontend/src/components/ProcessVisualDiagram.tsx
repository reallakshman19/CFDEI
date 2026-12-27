import type {ReactNode} from 'react';
import type {FieldValues,EngineeringResult} from '../engineering/values';
import {gaugeDatum,prescribedRamp,pressureStations,currentPressureTrace,plotCoordinates,rawProcess,type ProcessMethod} from '../workspace/processVisual';
import {inputDisplayUnit,displayValue} from '../engineering/workbenchPresentation';
type Props={method:ProcessMethod;values:FieldValues;engineeringUnits:boolean;hot:(key:string,x:number,y:number,label:string)=>ReactNode};
const fmt=(n:number)=>String(Number(n.toPrecision(5)));
const compact=(n:number)=>Math.abs(n)>=1e5||n!==0&&Math.abs(n)<1e-3?n.toExponential(3).replace(/\.0+e/,'e').replace('e+','e'):fmt(n);
function pressureText(method:ProcessMethod,v:FieldValues,k:string,eng:boolean){const u=eng?inputDisplayUnit(method,k,v):undefined,raw=rawProcess(v,k);return raw===null?'not entered':u?displayValue(v[k],u)+' '+u.symbol:String(raw)+' Pa';}
function diagramPressure(method:ProcessMethod,v:FieldValues,k:string,eng:boolean){const u=eng?inputDisplayUnit(method,k,v):undefined,n=rawProcess(v,k);if(n===null)return 'not entered';const natural=!u?(Math.abs(n)>=1e6?{factor:1e6,symbol:"MPa"}:Math.abs(n)>=1e3?{factor:1e3,symbol:"kPa"}:{factor:1,symbol:"Pa"}):u;const shown=n/natural.factor,short=compact(shown);return (Number(short)===shown?'':'≈')+short+' '+natural.symbol;}
export function ProcessVisualDiagram({method,values:v,engineeringUnits:eng,hot}:Props){
 if(method==='AIV'){
  const datum=gaugeDatum(v);return <g data-process-visual="aiv" data-pressure-datum={datum.basis??'missing'} data-datum-available={datum.available?'yes':'no'}>
   <text x="260" y="23" className="r15-axis" textAnchor="middle">{datum.label}</text>
   <rect x="38" y="88" width="171" height="57" className="r15-pipe"/><rect x="309" y="88" width="173" height="57" className="r15-pipe"/><path d="M209 88L260 115L309 88V145L260 118L209 145Z" className="r15-pipe"/>
   <path d="M46 116H200 M318 116H472" className="r15-centerline"/><circle cx="260" cy="116" r="9" className="r15-node"/>
   <text x="119" y="76" className="r15-axis" textAnchor="middle">Upstream station</text><text x="395" y="76" className="r15-axis" textAnchor="middle">Downstream station</text>
   {hot('up_pa',39,170,'Upstream pressure')}{hot('down_pa',309,170,'Downstream pressure')}
   <text x="42" y="191" className="r15-axis">{diagramPressure(method,v,'up_pa',eng)}</text><text x="312" y="191" className="r15-axis">{diagramPressure(method,v,'down_pa',eng)}</text>
   {hot('pressure_basis',38,53,'Pressure basis')}{datum.basis==='gauge'&&hot('reference_pa',310,53,'Gauge reference')}
   {hot('sonic_factor',175,221,'Declared sonic correction')}
   <text x="260" y="239" textAnchor="middle" className="r15-axis">Generic gas device · no pipe or valve sizing inferred</text>
  </g>;
 }
 if(method==='TRANS'){
  const ramp=v.event==='reservoir_ramp';
  if(!ramp)return <g data-process-visual="trans" data-transient-mode={v.event==='fast_bound'?'fast_bound':'missing'}>
   <text x="260" y="25" className="r15-axis" textAnchor="middle">{v.event==='fast_bound'?'Fast signed Joukowsky bound':'Model not selected'}</text>
   <rect x="43" y="80" width="434" height="60" className="r15-pipe"/><path d="M43 110H477" className="r15-centerline"/>
   <line x1="43" y1="75" x2="43" y2="145" className="r15-boundary-unknown"/><line x1="477" y1="75" x2="477" y2="145" className="r15-boundary-unknown"/>
   {hot('event',40,55,'Model')}{hot('wave_speed_m_s',310,55,'Declared wave speed')}{hot('delta_velocity_m_s',40,169,'Signed velocity change')}{hot('density_kg_m3',310,169,'Density')}{hot('pipe_id_m',40,207,'Optional pipe ID')}
   <text x="260" y="235" className="r15-axis" textAnchor="middle">No reservoir length, reflection or valve closure inferred</text>
  </g>;
  return <g data-process-visual="trans" data-transient-mode="reservoir_ramp">
   <text x="260" y="25" className="r15-axis" textAnchor="middle">Lossless fixed reservoir · prescribed downstream velocity</text>
   <rect x="35" y="68" width="75" height="105" rx="5" className="r15-parent"/><path d="M46 99H99 M46 107H99" className="r15-centerline"/>
   <rect x="110" y="104" width="328" height="36" className="r15-pipe"/><path d="M110 122H438" className="r15-centerline"/>
   <path d="M438 103L455 122L438 141V103 M472 103L455 122L472 141Z" className="r15-pipe"/>
   <text x="72" y="60" className="r15-axis" textAnchor="middle">Reservoir</text><text x="454" y="94" className="r15-axis" textAnchor="middle">Valve</text>
   {hot('event',121,60,'Model')}{hot('wave_speed_m_s',282,60,'Declared wave speed')}
   {hot('reach_m',161,91,'Reservoir to valve length')}{hot('delta_velocity_m_s',275,163,'Signed velocity change')}
   {hot('ramp_s',35,198,'Ramp time')}{hot('duration_s',171,198,'Observation duration')}{hot(v.pressure_basis==='gauge'?'initial_p_gauge_pa':'initial_p_abs_pa',330,198,v.pressure_basis==='gauge'?'Initial gauge pressure':'Initial absolute pressure')}
   <text x="260" y="235" className="r15-axis" textAnchor="middle">Schematic only · no actual network or valve travel law</text>
  </g>;
 }
 const {rows,max}=pressureStations(v),stationX=[66,194,322,450],names=['Upstream','Vapor','Local min.','Downstream'];
 const vapor=rows[1].fraction,axisY=198,span=126;
 return <g data-process-visual="cavitation" data-local-pressure={rows[2].value===null?'missing':'entered'}>
  <text x="260" y="25" className="r15-axis" textAnchor="middle">Entered absolute pressure stations · no pressure profile</text>
  <line x1="44" y1={axisY} x2="476" y2={axisY} className="r15-centerline"/>
  {vapor!==null&&<line x1="35" y1={axisY-span*vapor} x2="485" y2={axisY-span*vapor} stroke="#7ccbd5" strokeWidth="1.5" strokeDasharray="6 4"/>}
  {rows.map((r,i)=>{const y=r.fraction===null?axisY:axisY-span*r.fraction;return <g key={r.key} data-pressure-station={r.key} data-station-entered={r.value!==null?'yes':'no'}><title>{r.value===null?"Not entered":r.value+" Pa absolute (exact)"}</title>
   {r.fraction!==null?<><rect x={stationX[i]-27} y={y} width="54" height={axisY-y} rx="3" className={i===1?'r152-vapor':'r15-pipe'}/><circle cx={stationX[i]} cy={y} r="4" fill={i===1?'#7ccbd5':'#c5dfed'}/></>:<rect x={stationX[i]-27} y="166" width="54" height="32" rx="3" fill="none" stroke="#718096" strokeDasharray="5 4"/>}
   <text x={stationX[i]} y="49" className="r15-axis" textAnchor="middle">{r.value===null?'not entered / invalid':diagramPressure(method,v,r.key,eng)}</text>
   {hot(r.key,stationX[i]-35,217,names[i])}</g>;})}
  <text x="260" y="239" className="r15-axis" textAnchor="middle">{max>0?'Shared pressure scale; dashed vapor reference when entered':'Enter positive absolute pressures to compare stations'}</text>
 </g>;
}
function ProcessPlot({title,series,xUnit,yUnit,kind}:{title:string;series:{x:number[];y:number[]};xUnit:string;yUnit:string;kind:string}){
 const p=plotCoordinates(series);return <section aria-label={title} className="r152-process-plot" data-process-plot={kind}>
  <h4>{title}</h4><svg viewBox="0 0 520 170" className="r15-diagram" role="img" aria-label={title+'; signed '+yUnit+' versus '+xUnit}>
   <rect x="1" y="1" width="518" height="168" rx="6" className="canvas-sheet"/><line x1="64" y1={p.zeroY} x2="474" y2={p.zeroY} className="r15-centerline"/>
   <line x1="64" y1="16" x2="64" y2="136" className="r15-centerline"/><polyline points={p.points} className="r15-mode-plot"/>
   <text x="59" y="15" textAnchor="end" className="r152-axis-label">{compact(p.max)}</text><text x="59" y="138" textAnchor="end" className="r152-axis-label">{compact(p.min)}</text><text x="64" y="154" textAnchor="middle" className="r15-axis">0</text><text x="475" y="154" textAnchor="end" className="r15-axis">{fmt(p.end)} {xUnit}</text>
  </svg><p className="r15-visual-sub">Signed {yUnit}; range {String(p.min)} to {String(p.max)}, displayed from supplied points. Exact output remains in results/export.</p></section>;
}
export function ProcessReadouts({method,values:v,result,engineeringUnits:eng}:{method:ProcessMethod;values:FieldValues;result:EngineeringResult|null;engineeringUnits:boolean}){
 const ramp=method==='TRANS'?prescribedRamp(v):null,trace=method==='TRANS'&&v.event==='reservoir_ramp'?currentPressureTrace(result):null;
 const datum=gaugeDatum(v);
 return <>
 {method==='AIV'&&<div className="r152-readouts" aria-label="AIV pressure basis and result separation">
  <p><strong>Entered pressure datum:</strong> {datum.label}{datum.basis==='gauge'?' · reference '+pressureText(method,v,'reference_pa',eng):''}. Changing pressure basis retains the entered numbers; review their meaning before solving.</p>
  <p>Ideal nozzle: {result?.values.ideal_nozzle??'not assessed'} · EI gas-device source power: {typeof result?.values.source_pwl_db==='number'?fmt(result.values.source_pwl_db)+' dB':'not assessed'}.</p>
  <p>Declared sonic correction: {v.sonic_factor||'not entered'}. Neither ideal nozzle state nor gauge pressure automatically supplies the source-power correction.</p>
 </div>}
 {method==='TRANS'&&<div className="r152-readouts" aria-label="Transient model and trace basis">
  {ramp&&<ProcessPlot title="Prescribed downstream velocity input" series={ramp} xUnit="s" yUnit="m/s" kind="input-ramp"/>}
  {trace&&<ProcessPlot title="Current computed valve pressure change" series={trace} xUnit="s" yUnit="Pa" kind="worker-trace"/>}
  {!trace&&<p>{v.event==='fast_bound'?'Fast bound only: no reflected-wave trace.':'No current reflected-wave trace; enter complete ramp inputs and calculate.'}</p>}
  {result&&<p>{String(result.values.phase_disposition??'DIAGNOSTIC_ONLY')} · Diagnostic signed instantaneous pressure change: {typeof result.values.joukowsky_dp_pa==='number'?fmt(result.values.joukowsky_dp_pa)+' Pa':'not assessed'}. {typeof result.values.min_abs_pa==='number'&&result.values.min_abs_pa<=0?'Nonphysical absolute pressure: one-phase linear model outside its domain.':''} Closure-adjusted LOF and dynamic load adoption remain unassessed/unauthorized.</p>}
 </div>}
 {method==='CAV_FLASH'&&<div className="r152-readouts" aria-label="Cavitation comparison and limits">
  <p>Local minimum pressure: {pressureText(method,v,'p_local_abs_pa',eng)}. Valve-specific recovery factor: {String(v.valve_fl??'').trim()||'not entered'}. Missing local pressure is not inferred from recovery factor.</p>
  <p>Physical regime: {result?.values.physical_regime??'not assessed'} · <strong data-r02-disposition>{result?.values.disposition??'NOT_ASSESSED'}</strong>. Historical candidate LOF (non-governing): {result?.values.historical_candidate_lof??'not assessed'}. Engineering LOF, fatigue life, actual two-phase extent and valve qualification not assessed.</p>
 </div>}
 </>;
}
