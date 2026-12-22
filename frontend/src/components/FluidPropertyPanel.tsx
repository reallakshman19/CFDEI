import {useEffect,useRef,useState} from 'react';
import type {Method} from '../engineering/runner';
import type {FieldValues} from '../engineering/values';
import {adoptFluid,checkFluidState,sampledBasis,type FluidState,type FluidAdoption} from '../engineering/fluidAdoption';
import {fluidClient} from '../engineering/fluidClient';
import {beginBrowserRun} from '../engineering/browserRuns';
import {profiles} from '../engineering/profiles';
import domain from '../../qualification/fluid/domain.json';
const format=(n:unknown)=>typeof n==='number'?n.toPrecision(8):String(n??'blank');
const num=(s:string)=>s.trim()!==''&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)?Number(s):NaN;
export function FluidPropertyPanel({method,values,active,onApply,onRemove,disabled}:{method:Method;values:FieldValues;active:FluidAdoption|null;onApply:(a:FluidAdoption)=>void;onRemove:()=>void;disabled:boolean}){
 const [fluid,setFluid]=useState(''),[phase,setPhase]=useState(''),[temp,setTemp]=useState(''),[pressure,setPressure]=useState(''),[proposal,setProposal]=useState<FluidAdoption|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const current=useRef<ReturnType<typeof fluidClient>|null>(null),generation=useRef(0),release=useRef<(()=>void)|null>(null);
 function stop(){generation.current++;current.current?.close();current.current=null;release.current?.();release.current=null;setBusy(false);}
 useEffect(()=>()=>{generation.current++;current.current?.close();release.current?.();},[]);
 function change(fn:()=>void){stop();setProposal(null);setError('');if(active)onRemove();fn();}
 async function calculate(){stop();setProposal(null);setError('');if(active)onRemove();const token=generation.current;
  try{const state={fluid,phase,T_K:num(temp),P_MPa_abs:num(pressure)} as FluidState;checkFluidState(method,values,state);const client=fluidClient();current.current=client;release.current=beginBrowserRun();setBusy(true);const receipt=await client.calculate(state);if(token===generation.current)setProposal(adoptFluid(method,values,receipt));}
  catch(e){if(token===generation.current)setError(e instanceof Error?e.message:String(e));}
  finally{if(token===generation.current)stop();}
 }
 const limits=domain.fluids[fluid as keyof typeof domain.fluids];
 return <details className="case-fields" aria-label="Optional local pure-fluid properties"><summary>Optional pure-fluid properties (local, manual remains default)</summary>
 <p>{sampledBasis} Select the actual pure fluid and state, calculate, review, then explicitly apply. Any case input edit or state edit removes the adoption and restores retained manual inputs. No native or API fallback. Initial offline preparation includes the approximately 10 MB property pack. The exact values and pinned engine hashes are recorded in exported case evidence.</p>
 <div className="local-fields"><label>Pure fluid<select aria-label="Pure fluid" value={fluid} onChange={e=>change(()=>setFluid(e.target.value))}><option value="">Choose</option>{Object.keys(domain.fluids).map(f=><option key={f}>{f}</option>)}</select></label><label>Property phase<select aria-label="Property phase" value={phase} onChange={e=>change(()=>setPhase(e.target.value))}><option value="">Choose</option><option>gas</option><option>liquid</option></select></label><label>Property temperature (K)<input value={temp} onChange={e=>change(()=>setTemp(e.target.value))}/></label><label>Property absolute pressure (MPa)<input value={pressure} onChange={e=>change(()=>setPressure(e.target.value))}/></label></div>
 {limits&&<p>Admitted: {limits.phase}, {limits.TminK}–{limits.TmaxK} K, {limits.PminMPa}–{limits.PmaxMPa} MPa absolute; saturation margin and EOS phase enforced.</p>}
 <div className="local-actions"><button disabled={disabled||busy} onClick={()=>void calculate()}>Calculate pure-fluid properties</button><button disabled={!busy} onClick={()=>{stop();setProposal(null);}}>Cancel property calculation</button><button disabled={disabled||busy||!proposal||Boolean(active)} onClick={()=>proposal&&onApply(proposal)}>Apply reviewed fluid properties</button><button disabled={!active} onClick={()=>{setProposal(null);onRemove();}}>Remove fluid adoption</button></div>
 {busy&&<p role="status">Calculating local properties…</p>}{error&&<p role="alert" data-fluid-error>{error}</p>}
 {proposal&&<div data-fluid-preview><p>{proposal.receipt.provenance.engine} {proposal.receipt.provenance.version} · {proposal.receipt.eosPhase} · {proposal.receipt.input.fluid} · {proposal.receipt.input.T_K} K · {proposal.receipt.input.P_MPa_abs} MPa abs</p><table className="fluid-preview-table"><thead><tr><th>Input field (case units)</th><th>Retained manual</th><th>Proposed value</th></tr></thead><tbody>{Object.entries(proposal.applied).map(([k,v])=><tr key={k}><td>{profiles[method].fields.find(f=>f.key===k)?.label.replace(method==='FIT'&&values.units==='US'?/kg\/m³|Pa·s/g:/^$/g,m=>m==='kg/m³'?'lb/ft³':'cP')??k}</td><td>{format(proposal.manual[k])}</td><td>{format(v)}</td></tr>)}</tbody></table></div>}
 </details>;
}
