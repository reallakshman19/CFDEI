import {useState} from 'react';
import {estimateElasticWaveSpeed,waveEstimateSource} from '../engineering/waveSpeedReview';
import type {FieldValues} from '../engineering/values';
export function WaveSpeedReviewPanel({values,activeFluid,onApply}:{values:FieldValues;activeFluid:boolean;onApply:(wave:number,basis:string)=>void}){
 const [draft,D]=useState({rho:'',c0:'',idMm:'',wallMm:'',youngGPa:''}),[review,R]=useState(false);const [preview,P]=useState<ReturnType<typeof estimateElasticWaveSpeed>|null>(null),[error,E]=useState('');
 const update=(p:Partial<typeof draft>)=>{D(v=>({...v,...p}));R(false);P(null);E('')};
 const finite=(s:string)=>s.trim()?Number(s):NaN;
 return <details className="case-fields" aria-label="Elastic pipe wave speed estimate"><summary>Optional thin-wall liquid wave-speed estimate</summary>
  <p>Declared fluid sound speed is the rigid-column value, not the elastic pipe wave speed. Bounded estimate only; use reviewed pipe and liquid conditions. <a href={waveEstimateSource} target="_blank" rel="noreferrer">USBR engineering monograph, Fig. 13</a>.</p>
  <button disabled={!(Number(values.density_kg_m3)>0&&Number(values.pipe_id_m)>0)} onClick={()=>update({rho:String(values.density_kg_m3),idMm:String(Number(values.pipe_id_m)*1000)})}>Use declared manual density and pipe ID</button>
  <div className="local-fields">{([['rho','Fluid density kg/m³'],['c0','Rigid-fluid sound speed m/s'],['idMm','Internal diameter mm'],['wallMm','Actual wall mm'],['youngGPa','Young modulus GPa']] as const).map(([k,label])=><label key={k}>{label}<input inputMode="decimal" aria-label={'Wave estimate '+label} value={draft[k]} onChange={e=>update({[k]:e.target.value})}/></label>)}</div>
  <label><input type="checkbox" checked={review} onChange={e=>{R(e.target.checked);P(null)}}/>Review uniform single-phase liquid, thin-wall hoop compliance with coefficient 1; no restraint or multiphase assumption.</label>
  <button disabled={!review} onClick={()=>{try{P(estimateElasticWaveSpeed({rho:finite(draft.rho),c0:finite(draft.c0),idMm:finite(draft.idMm),wallMm:finite(draft.wallMm),youngGPa:finite(draft.youngGPa)}));E('')}catch(e){P(null);E(String(e))}}}>Preview elastic wave speed</button>
  {error&&<p role="alert">{error}</p>}
  {preview&&<div data-wave-estimate-preview><p>Fluid bulk modulus {preview.K.toPrecision(8)} Pa · predicted pipe wave speed <strong>{preview.speed.toPrecision(8)} m/s</strong> · {preview.basis}</p><p>Existing declared wave speed: {String(values.wave_speed_m_s??'not entered')} m/s. Apply only to that field, with the same manual density and pipe ID.</p><button disabled={activeFluid||values.phase!=='liquid'||!(Math.abs(Number(values.density_kg_m3)-Number(draft.rho))<=1e-9*Math.max(1,Number(draft.rho)))||!(Math.abs(Number(values.pipe_id_m)-Number(draft.idMm)/1000)<=1e-9*Math.max(1,Number(draft.idMm)/1000))} onClick={()=>{onApply(preview.speed,"Explicit reviewed USBR Monograph 3 Fig 13 elastic wave estimate; rho="+draft.rho+" kg/m3; c0="+draft.c0+" m/s; ID="+draft.idMm+" mm; wall="+draft.wallMm+" mm; E="+draft.youngGPa+" GPa; K="+preview.K+" Pa; hoop coefficient 1; "+preview.basis+" · "+waveEstimateSource);P(null)}}>Apply reviewed wave speed</button><small>Applying requires declared liquid phase, matching manual density and ID, and no active property overlay. Manual wave-speed entry remains available.</small></div>}
 </details>
}
