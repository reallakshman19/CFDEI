// R13–R15 bounded source diagnostics. No response, load transfer, EI/API acceptance,
// assumed stall correlation or fatigue calculation. Peak phasors: Re[A exp(i wt)].
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
export type SourceMechanism='MECH'|'REC'|'RS';
export type Quantity='force_N'|'base_displacement_m'|'volume_flow_m3_s'|'pressure_Pa';
export type PhasorRow={id:string;quantity:Quantity;order:string;amplitude:string;phaseDeg:string;location:string;axis:string;coherence:string;evidence:string};
export type ModeRow={id:string;frequencyHz:string;evidence:string;basis:string};
export type SourceCase={version:1;mechanism:SourceMechanism;caseId:string;equipment:string;evidence:string;condition:string;rpm:string;minRpm:string;maxRpm:string;bandBasis:string;phaseReference:string;reviewed:boolean;coherenceReviewed:boolean;phasors:PhasorRow[];modes:ModeRow[];stall:{basis:string;order:string;flow:string;flowUnit:string;flowBasis:string};helmholtz:{enabled:boolean;soundSpeed:string;neckArea:string;volume:string;effectiveLength:string;basis:string;compactReviewed:boolean}};
const fail=(s:string):never=>{throw Error(s)};
const word=(v:string,label:string)=>typeof v==='string'&&v.trim()&&v.length<=400?v.trim():fail(label+' requires explicit evidence or identification');
const number=(s:string,label:string,allowZero=false)=>{if(typeof s!=='string'||!s.trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s.trim()))fail(label+' requires a finite explicit value');const n=Number(s);if(!Number.isFinite(n)||(allowZero?n<0:n<=0))fail(label+' out of range');return n};
const finite=(n:number,label:string)=>Number.isFinite(n)?n:fail(label+' exceeds numerical range');
export const blankPhasor=(mechanism:SourceMechanism):PhasorRow=>({id:'',quantity:mechanism==='REC'?'volume_flow_m3_s':'force_N',order:'',amplitude:'',phaseDeg:'',location:'',axis:'',coherence:'',evidence:''});
export const blankMode=():ModeRow=>({id:'',frequencyHz:'',evidence:'',basis:''});
export function blankSourceCase(mechanism:SourceMechanism):SourceCase{return {version:1,mechanism,caseId:'',equipment:'',evidence:'',condition:'',rpm:'',minRpm:'',maxRpm:'',bandBasis:'',phaseReference:'',reviewed:false,coherenceReviewed:false,phasors:mechanism==='RS'?[]:[blankPhasor(mechanism)],modes:[],stall:{basis:'',order:'',flow:'',flowUnit:'',flowBasis:''},helmholtz:{enabled:false,soundSpeed:'',neckArea:'',volume:'',effectiveLength:'',basis:'',compactReviewed:false}}}
export function reviewSourceCase(c:SourceCase){
 if(c.version!==1||!['MECH','REC','RS'].includes(c.mechanism)||c.reviewed!==true)fail('Review the source case before evaluation');
 word(c.caseId,'Case ID');word(c.equipment,'Equipment ID');word(c.evidence,'Source provenance');word(c.condition,'Operating condition');
 const rpm=number(c.rpm,'Operating RPM'),min=number(c.minRpm,'Minimum RPM'),max=number(c.maxRpm,'Maximum RPM');
 if(min>max||rpm<min||rpm>max)fail('Operating speed must lie within declared speed band');
 word(c.bandBasis,'Speed-band applicability');
 if(!Array.isArray(c.phasors)||!Array.isArray(c.modes)||c.phasors.length>100||c.modes.length>100)fail('At most 100 source rows and 100 mode rows');
 const rows:{id:string;quantity:Quantity;order:number;frequencyHz:number;amplitude:number;phaseDeg:number;real:number;imag:number;location:string;axis:string;coherence:string;evidence:string}[]=[];
 const orders=new Set<number>(),ids=new Set<string>();
 if(c.mechanism==='RS'){
  if(c.phasors.length||c.helmholtz.enabled)fail('RS accepts measured order only, not forcing or compact acoustic predictions');
  if(!['measured','vendor-supported'].includes(c.stall.basis))fail('RS requires measured or vendor-supported subsynchronous order');
  const order=number(c.stall.order,'Sub-synchronous order');if(order>=1)fail('RS order must be strictly between zero and one');
  number(c.stall.flow,'Flow condition',true);word(c.stall.flowUnit,'Flow unit');word(c.stall.flowBasis,'Flow/order applicability evidence');orders.add(order);
 }else{
  if(!c.phasors.length)fail('At least one explicit peak phasor row is required');
  word(c.phaseReference,'Common phase and time reference');
  for(const p of c.phasors){
   const id=word(p.id,'Source row ID');if(ids.has(id))fail('Duplicate source row ID');ids.add(id);
   const allowed=c.mechanism==='MECH'?['force_N','base_displacement_m']:['volume_flow_m3_s','pressure_Pa'];
   if(!allowed.includes(p.quantity))fail('Source quantity not applicable to this mechanism');
   const order=number(p.order,'Excitation order'),frequencyHz=finite(order*(rpm/60),'Frequency');orders.add(order);
   const amplitude=number(p.amplitude,'Peak amplitude',true);
   if(typeof p.phaseDeg!=='string'||!p.phaseDeg.trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(p.phaseDeg.trim()))fail('Phase is unknown; explicit phase required');
   const phaseDeg=Number(p.phaseDeg);if(!Number.isFinite(phaseDeg)||Math.abs(phaseDeg)>360)fail('Phase must lie within ±360 degrees');
   const theta=phaseDeg*Math.PI/180;
   rows.push({id,quantity:p.quantity,order,frequencyHz,amplitude,phaseDeg,real:amplitude*Math.cos(theta),imag:amplitude*Math.sin(theta),location:word(p.location,'Source location'),axis:word(p.axis,'Physical direction or acoustic port convention'),coherence:p.coherence.trim(),evidence:word(p.evidence,'Row provenance')});
  }
 }
 // No summation across different locations, axes, order, source units or declared groups.
 const grouped=new Map<string,typeof rows>();
 for(const r of rows){if(!r.coherence)continue;const key=canonicalBinding([r.quantity,r.order,r.location,r.axis,r.coherence]);grouped.set(key,[...(grouped.get(key)??[]),r]);}
 const sums=[...grouped.values()].filter(g=>g.length>1).map(g=>{
  if(c.coherenceReviewed!==true)fail('Confirm simultaneity and common phase reference before coherent summation');
  const real=finite(g.reduce((v,r)=>v+r.real,0),'Coherent real sum'),imag=finite(g.reduce((v,r)=>v+r.imag,0),'Coherent imaginary sum');
  const amplitude=finite(Math.hypot(real,imag),'Coherent amplitude'),scale=finite(g.reduce((v,r)=>v+r.amplitude,0),'Peak sum');
  return {rowIds:g.map(r=>r.id),quantity:g[0].quantity,order:g[0].order,location:g[0].location,axis:g[0].axis,group:g[0].coherence,real,imag,amplitude,phaseDeg:amplitude<=1e-12*scale?null:Math.atan2(imag,real)*180/Math.PI};
 });
 const modeIds=new Set<string>();
 if(c.mechanism==='REC'&&c.modes.length)fail('REC source inventory does not compute pipe-network resonances');
 if(c.mechanism==='RS'&&!c.modes.length)fail('RS crossing requires an explicitly measured or vendor-supported mode');
 const crossings=c.modes.flatMap(m=>{
  const id=word(m.id,'Mode ID');if(modeIds.has(id))fail('Duplicate mode ID');modeIds.add(id);
  const frequencyHz=number(m.frequencyHz,'Declared mode frequency');word(m.evidence,'Mode provenance');
  if(c.mechanism==='RS'&&!['measured','vendor-supported'].includes(m.basis))fail('RS mode requires measured or vendor-supported basis');
  return [...orders].map(order=>{
   const crossingRpm=finite(frequencyHz/order*60,'Crossing speed'),excitationHz=finite(order*(rpm/60),'Excitation frequency');
   return {modeId:id,modeHz:frequencyHz,modeEvidence:m.evidence,modeBasis:m.basis,order,excitationHz,deltaHz:excitationHz-frequencyHz,crossingRpm,withinDeclaredBand:crossingRpm>=min&&crossingRpm<=max};
  })
 });
 let compactReference:null|{frequencyHz:number;model:string}=null;
 if(c.helmholtz.enabled){
  if(c.mechanism!=='REC'||c.helmholtz.compactReviewed!==true)fail('Review ideal lumped Helmholtz assumptions first');
  word(c.helmholtz.basis,'Compact acoustic applicability evidence');
  const a=number(c.helmholtz.neckArea,'Neck area'),v=number(c.helmholtz.volume,'Cavity volume'),l=number(c.helmholtz.effectiveLength,'Effective neck length'),s=number(c.helmholtz.soundSpeed,'Sound speed');
  const frequencyHz=finite(s/(2*Math.PI)*Math.sqrt(a/v/l),'Helmholtz frequency');if(frequencyHz<=0)fail('Helmholtz frequency below numerical range');
  compactReference={frequencyHz,model:'Ideal compact lumped lossless reference, no mean flow; effective length supplied'};
 }
 const source=JSON.parse(canonicalBinding(c)) as SourceCase;
 return {schema:'CFDEI-excitation-source-diagnostic-v1',status:'REVIEW_ONLY' as const,method:'R13/R14/R15 source arithmetic (not solver response)',sourceDigest:bindingSha256(canonicalBinding(source)),source,orders:[...orders].map(order=>({order,frequencyHz:finite(order*(rpm/60),'Frequency')})),phasors:rows,coherentSums:sums,crossings,compactReference,limitations:['No EI/API compliance, LOF, damping, pipe force, response or plant acceptance.','Constant declared order and mode frequency across reviewed speed band; crossings indicate coincidence only, not severity.','Only explicitly matching coherent rows are summed. Unmatched rows remain separate; no inferred incoherent combination.','Structural/acoustic response and forcing transfer require separately qualified R09/R11 engines and reviewed source mapping.']};
}
export type SourceReceipt=ReturnType<typeof reviewSourceCase>;
