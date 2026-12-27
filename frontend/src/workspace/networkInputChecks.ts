import {reviewedFipEiFlow,type FipDraft,type FipMethod} from './fipNetwork.ts';
import type {Device} from './cavitationNetwork.ts';

/** Advisory checks for the actual, committed case. Never change inputs or run eligibility. */
export type NetworkWarning={code:string;message:string};
const numeric=(s:string):number|null=>{
 const value=s.trim();
 if(!value||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))return null;
 const n=Number(value);return Number.isFinite(n)?n:null;
};
function range(out:NetworkWarning[],code:string,label:string,value:string,kind:'positive'|'nonnegative'|'unit'|'integer',required=false,max?:number){
 if(!value.trim()){if(required)out.push({code,message:`${label} is not entered.`});return;}
 const n=numeric(value);
 if(n===null||(kind==='positive'&&n<=0)||(kind==='nonnegative'&&n<0)||(kind==='unit'&&(n<=0||n>1))||(kind==='integer'&&(!Number.isInteger(n)||n<1||(max!==undefined&&n>max)))){
  const condition=kind==='positive'?'greater than zero':kind==='nonnegative'?'zero or greater':kind==='unit'?'greater than zero and at most 1':`an integer from 1 to ${max}`;
  out.push({code,message:`${label} must be a finite value ${condition}.`});
 }
}
export function checkFipNetwork(d:FipDraft,method:FipMethod):NetworkWarning[]{
 const w:NetworkWarning[]=[],s=d.settings;
 if(!s.caseName.trim()||!s.basis.trim())w.push({code:'CASE_BASIS',message:'Enter an operating case name and source basis.'});
 if(s.phase!=='gas')w.push({code:'PHASE',message:'This acoustic case requires explicitly declared gas phase.'});
 if(!d.graph.nodes.length||!d.graph.edges.length)w.push({code:'GRAPH_EMPTY',message:'No acoustic network nodes and reaches are available.'});
 if(method!=='BRANCH_ACOUSTIC'&&(!s.mouth||!s.end||s.mouth===s.end))w.push({code:'BRANCH_SELECTION',message:'Select distinct branch mouth and terminal nodes.'});
 if(method==='FIP_EI'){
  if(!s.mainEdge)w.push({code:'MAIN_REACH',message:'Select the incident main reach.'});
  if(!s.flowBasis)w.push({code:'FLOW_BASIS',message:'Select a governing velocity or mass-flow basis.'});
  if(s.velocity.trim()&&s.mass.trim())w.push({code:'FLOW_CONFLICT',message:'Enter only the selected governing flow quantity.'});
  if(s.flowBasis==='velocity')range(w,'VELOCITY','Velocity',s.velocity,'nonnegative',true);
  if(s.flowBasis==='mass')range(w,'MASS_FLOW','Mass flow',s.mass,'nonnegative',true);
  range(w,'VISCOSITY','Viscosity',s.viscosity,'positive',true);
  // Same reviewed incident main reach and governing velocity as prepareFip;
  // no comparison against an unrelated branch or default gas property.
  const flow=reviewedFipEiFlow(d);
  if(flow&&(!Number.isFinite(flow.velocityMps)||flow.velocityMps>=flow.soundMps)){
   const context=Number.isFinite(flow.velocityMps)?`${flow.velocityMps} m/s is at or above sound speed ${flow.soundMps} m/s`:'the derived velocity is nonfinite';
   w.push({code:'FIP_FLOW_REGIME',message:`Reviewed main reach ${flow.mainEdge}: ${context}. Outside the bounded EI screen; no EI LOF. Review the governing flow basis and source properties.`});
  }
 }else{
  range(w,'MODES','Requested modes',s.modes,'integer',true,method==='FIP'?12:16);
  if(method==='BRANCH_ACOUSTIC'){
   range(w,'TOLERANCE','Tolerance',s.tolerance,'positive',true);
   range(w,'SWEEPS','Sweeps',s.sweeps,'integer',true,150);
  }else{
   if(!s.mouthCondition)w.push({code:'MOUTH_CONDITION',message:'Select the serial mouth termination.'});
   range(w,'END_CORRECTION','End correction',s.endCorrection,'nonnegative',true);
   if(s.strouhal.trim()||s.throat.trim()){
    range(w,'STROUHAL','Strouhal',s.strouhal,'positive',true);
    range(w,'THROAT','Throat ID',s.throat,'positive',true);
    range(w,'EXCITATION_VELOCITY','Excitation velocity',s.velocity,'nonnegative',true);
   }
   if(s.forcingHz.trim()){
    range(w,'FORCING_HZ','Forcing frequency',s.forcingHz,'positive',true);
    range(w,'SOURCE_PRESSURE','Harmonic source pressure',s.sourcePressure,'nonnegative',true);
    range(w,'ATTENUATION','Attenuation',s.attenuation,'nonnegative',true);
    if(!s.forcedTermination)w.push({code:'FORCED_TERMINATION',message:'Select a forced-response termination.'});
    if(s.forcedTermination==='impedance'){
     range(w,'RESISTANCE','Impedance resistance',s.resistance,'nonnegative',true);
     // Acoustic reactance is signed; only require a finite explicit value.
     if(numeric(s.reactance)===null)w.push({code:'REACTANCE',message:'Enter finite impedance reactance; signed values are permitted.'});
    }
   }
  }
 }
 // Entered section values on any reach are checked without claiming all reaches
 // participate in the selected path. Empty path-dependent fields are left to preparation.
 for(const edge of d.edges){
  for(const [key,label] of [['idM','ID'],['density','density'],['sound','sound speed']] as const){
   if(edge[key].trim())range(w,`EDGE_${key}:${edge.id}`,`${edge.id} ${label}`,edge[key],'positive');
  }
  if(method==='BRANCH_ACOUSTIC'&&edge.elements.trim())range(w,`EDGE_ELEMENTS:${edge.id}`,`${edge.id} elements`,edge.elements,'integer',false,360);
 }
 for(const edge of d.graph.edges)if(edge.lengthM!==null&&(!Number.isFinite(edge.lengthM)||edge.lengthM<=0))w.push({code:`EDGE_LENGTH:${edge.id}`,message:`${edge.id} length must be finite and greater than zero.`});
 return w;
}
export function checkCavNetwork(n:Device|undefined):NetworkWarning[]{
 const w:NetworkWarning[]=[];
 if(!n){return [{code:'DEVICE',message:'Select a valve or restriction to check its operating case.'}]}
 if(!n.caseId.trim()||!n.basis.trim())w.push({code:'CASE_BASIS',message:'Enter the case ID and device/direction source basis.'});
 if(n.datum!=='absolute')w.push({code:'DATUM',message:'Declare an absolute pressure datum; gauge values are not converted.'});
 if(!n.fluid.trim())w.push({code:'FLUID',message:'Enter an explicit fluid identity.'});
 if(!n.pvBasis)w.push({code:'PV_BASIS',message:'Select a vapour pressure basis.'});
 if(!n.pvSource.trim())w.push({code:'PV_SOURCE',message:'Enter the vapour pressure source basis.'});
 const known=n.pvBasis!=='B5';
 range(w,'P1','Upstream absolute pressure P1',n.p1,'positive',known);
 range(w,'P2','Downstream absolute pressure P2',n.p2,'nonnegative',known);
 range(w,'TEMPERATURE','Temperature in K',n.temperature,'positive',known);
 if(n.pvBasis==='entered')range(w,'PV','Entered absolute vapour pressure',n.pv,'positive',true);
 if(n.local.trim())range(w,'LOCAL','Local minimum absolute pressure',n.local,'nonnegative');
 if(n.local.trim()&&!n.localBasis.trim())w.push({code:'LOCAL_SOURCE',message:'Enter the local pressure evidence source.'});
 if(n.uncertainty.trim())range(w,'UNCERTAINTY','Pressure uncertainty',n.uncertainty,'nonnegative');
 if(n.role==='valve'&&n.fl.trim()){
  range(w,'FL','Valve FL',n.fl,'unit');
  if(!n.flSource.trim())w.push({code:'FL_SOURCE',message:'Enter the valve FL source.'});
 }
 if(n.role==='restriction'&&(n.fl.trim()||n.valveType.trim()||n.flSource.trim()))w.push({code:'RESTRICTION_VALVE_DATA',message:'Clear valve-only data from the restriction.'});
 if(n.pvBasis==='B5'&&(n.pv.trim()||n.local.trim()||n.uncertainty.trim()))w.push({code:'B5_CONFLICT',message:'The B.5 unknown-Pv basis cannot carry entered Pv, local pressure, or uncertainty.'});
 const p1=numeric(n.p1),p2=numeric(n.p2),pv=n.pvBasis==='entered'?numeric(n.pv):null,local=numeric(n.local);
 if(p1!==null&&p2!==null&&p2>p1)w.push({code:'PRESSURE_ORDER',message:'Downstream pressure P2 exceeds upstream pressure P1.'});
 if(p1!==null&&pv!==null&&p1<=pv)w.push({code:'UPSTREAM_VAPOUR',message:'Upstream pressure P1 must exceed vapour pressure for the bounded liquid case.'});
 if(local!==null&&p1!==null&&p2!==null&&local>Math.min(p1,p2))w.push({code:'LOCAL_ORDER',message:'Local minimum pressure exceeds a declared station pressure.'});
 return w;
}
