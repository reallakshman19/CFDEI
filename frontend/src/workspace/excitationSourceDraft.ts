// Draft and receipt custody is separate from numerical source diagnostics.
// Stored or imported data never bypasses fresh explicit review.
import {blankSourceCase,blankPhasor,reviewSourceCase,type SourceCase,type SourceMechanism,type SourceReceipt,type PhasorRow} from './excitationSources.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
export const sourceDraftLimit=2_000_000,sourceInventoryLimit=100;
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid source draft object');return v as Record<string,unknown>};
const str=(v:unknown)=>{if(typeof v!=='string'||v.length>400)throw Error('Invalid or oversized source input');return v};
const bool=(v:unknown)=>{if(typeof v!=='boolean')throw Error('Invalid review flag');return v};
const rows=(v:unknown)=>{if(!Array.isArray(v)||v.length>100)throw Error('Invalid or oversized source row list');return v};
const strings=<T extends string>(o:Record<string,unknown>,ks:readonly T[])=>Object.fromEntries(ks.map(k=>[k,str(o[k])])) as Record<T,string>;
export function newSourceDraft(mechanism:SourceMechanism):SourceCase {
 const id=globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
 return {...blankSourceCase(mechanism),caseId:mechanism+'-SRC-'+id};
}
export function sourceDraftForReview(c:SourceCase):SourceCase {
 return {...c,reviewed:false,coherenceReviewed:false,helmholtz:{...c.helmholtz,compactReviewed:false}};
}
export function readSourceDraft(raw:unknown,mechanism:SourceMechanism):SourceCase{
 const o=object(raw);
 if(o.version!==1||o.mechanism!==mechanism)throw Error('Source draft belongs to a different mechanism or unsupported version');
 const h=object(o.helmholtz);
 const phasors=rows(o.phasors).map(v=>{const p=object(v),fields=strings(p,['id','order','amplitude','phaseDeg','location','axis','coherence','evidence']);
  const allowed=mechanism==='MECH'?['force_N','base_displacement_m']:mechanism==='REC'?['volume_flow_m3_s','pressure_Pa']:[];
  if(!allowed.includes(String(p.quantity)))throw Error('Unexpected source quantity for mechanism');return {...fields,quantity:p.quantity as PhasorRow['quantity']};
 });
 const modes=rows(o.modes).map(v=>strings(object(v),['id','frequencyHz','evidence','basis']));
 if(mechanism==='REC'&&modes.length||mechanism!=='REC'&&h.enabled!==false)throw Error('Source draft contains a different mechanism’s model fields');
 return {version:1,mechanism,...strings(o,['caseId','equipment','evidence','condition','rpm','minRpm','maxRpm','bandBasis','phaseReference']),reviewed:bool(o.reviewed),coherenceReviewed:bool(o.coherenceReviewed),phasors,modes,
  stall:strings(object(o.stall),['basis','order','flow','flowUnit','flowBasis']),
  helmholtz:{enabled:bool(h.enabled),...strings(h,['soundSpeed','neckArea','volume','effectiveLength','basis']),compactReviewed:bool(h.compactReviewed)}};
}
export function encodeSourceDraft(c:SourceCase){return {schema:'CFDEI-excitation-source-draft-v1',source:sourceDraftForReview(c)}}
export function parseSourceImport(raw:unknown,mechanism:SourceMechanism){
 const o=object(raw);
 if(o.schema!=='CFDEI-excitation-source-draft-v1'&&o.schema!=='CFDEI-excitation-source-diagnostic-v1')throw Error('Not a supported source draft or receipt JSON');
 const c=readSourceDraft(o.source,mechanism);
 if(o.schema==='CFDEI-excitation-source-diagnostic-v1'){
  if(o.sourceDigest!==bindingSha256(canonicalBinding(c))||o.status!=='REVIEW_ONLY')throw Error('Source receipt identity does not match its digest');
  // The imported result is not trusted. Verify its source was admissible, then reopen the source only.
  reviewSourceCase(c);
 }
 return {source:sourceDraftForReview(c),kind:o.schema==='CFDEI-excitation-source-diagnostic-v1'?'receipt source':'draft'};
}
export function sourceStorageKey(mechanism:SourceMechanism){return 'cfdei-excitation-source-workspace-v1:'+mechanism}
export type SourceWorkspace={draft:SourceCase;inventory:SourceReceipt[]};
export function encodeSourceWorkspace(c:SourceCase,inventory:SourceReceipt[]){
 const json=JSON.stringify({schema:'CFDEI-excitation-source-workspace-v1',draft:sourceDraftForReview(c),inventory});
 if(new TextEncoder().encode(json).byteLength>sourceDraftLimit)throw Error('Source workspace exceeds 2 MB; export records and start a separate workspace');
 return json;
}
export function decodeSourceWorkspace(text:string,mechanism:SourceMechanism):SourceWorkspace {
 if(new TextEncoder().encode(text).byteLength>sourceDraftLimit)throw Error('Stored source workspace exceeds 2 MB');
 const raw=object(JSON.parse(text));if(raw.schema!=='CFDEI-excitation-source-workspace-v1')throw Error('Unsupported stored source workspace');
 const c=sourceDraftForReview(readSourceDraft(raw.draft,mechanism));
 const seen=new Set<string>();
 const inventory=rows(raw.inventory).map(item=>{
  const o=object(item),source=readSourceDraft(o.source,mechanism),r=reviewSourceCase(source);
  // Persisted historical receipts must match a complete deterministic reproduction,
  // not just a source digest or claims in an untrusted result payload.
  if(canonicalBinding(r)!==canonicalBinding(o)||seen.has(r.sourceDigest))throw Error('Invalid or duplicate historical source receipt');
  seen.add(r.sourceDigest);return r;
 });
 return {draft:c,inventory};
}
export function duplicateSourceMetadata(c:SourceCase,i:number):PhasorRow {
 if(c.phasors.length>=100||!c.phasors[i])throw Error('Source row limit or source row unavailable');
 const p=c.phasors[i],base=p.id.trim().slice(0,385)||'SRC',used=new Set(c.phasors.map(x=>x.id.trim()));
 let n=2,id=base+'-'+n;while(used.has(id))id=base+'-'+ ++n;
 return {...blankPhasor(c.mechanism),id,quantity:p.quantity,order:p.order,location:p.location,axis:p.axis,coherence:p.coherence,evidence:p.evidence};
}
export function addHistoricalReceipt(inventory:SourceReceipt[],r:SourceReceipt){
 if(inventory.some(x=>x.sourceDigest===r.sourceDigest))return inventory;
 if(inventory.length>=sourceInventoryLimit)throw Error('Historical inventory is full; export the current receipt. Older records have not been removed.');
 return [r,...inventory];
}
export function editableMechExample():SourceCase{
 const c=newSourceDraft('MECH'),p={...blankPhasor('MECH'),id:'F1',order:'1',amplitude:'500',phaseDeg:'0',location:'Synthetic N1',axis:'global +Y',coherence:'SYN-G1',evidence:'Synthetic arithmetic witness only'};
 return {...c,equipment:'Synthetic two-source example',evidence:'Editable analytic test only; not plant evidence',condition:'Synthetic constant speed band',rpm:'1500',minRpm:'1200',maxRpm:'1800',bandBasis:'Synthetic fixed order band',phaseReference:'Synthetic keyphasor at t=0',phasors:[p,{...p,id:'F2',phaseDeg:'60'}],modes:[{id:'M1',frequencyHz:'25',evidence:'Synthetic declared 25 Hz witness',basis:''}]};
}
