import {authorRawGraphLargeBatch,type AuthorDraft} from '../uxml/pipingAuthoring.ts';
import {normalizeGraph,sections,xmlTags,UXML_SCHEMA,UXML_PROFILE,isRecord,type RawGraph,type RawRecord,type Source} from '../uxml/model.ts';
import {writeEditedUxml} from '../uxml/write.ts';
import {buildSourceSpatialTopology} from '../../workspace/sourceSpatialTopology.ts';
import {readLargeAuthorRecipe,buildLargeAuthorDraft,LARGE_AUTHOR_MAX_UXML_BYTES,LARGE_AUTHOR_MAX_RECORDS,type LargeAuthorRecipe} from '../uxml/largeAuthoringRecipe.ts';
const fail=(m:string):never=>{throw Error(m)},encoder=new TextEncoder();
const digest=async(bytes:Uint8Array<ArrayBuffer>)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async(s:string)=>digest(encoder.encode(s));
const approx=(a:number,b:number,tol=1e-7)=>Math.abs(a-b)<=tol*Math.max(1,Math.abs(b));
const checked=(v:string):RawRecord=>{
 if(v.length>65536)fail('Synthetic batch record exceeds explicit 64 KiB bound');
 const value=JSON.parse(v.replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&'));
 if(!isRecord(value))fail('Synthetic batch record not an object');
 const todo:[unknown,number][]=[[value,0]];let n=0;while(todo.length){const [x,depth]=todo.pop()!;if(++n>10000||depth>32)fail('Synthetic batch record nesting/size bound');if(typeof x==='number'&&!Number.isFinite(x))fail('Nonfinite batch value');if(Array.isArray(x))for(const y of x)todo.push([y,depth+1]);else if(isRecord(x))for(const [k,y] of Object.entries(x)){if(['__proto__','constructor','prototype'].includes(k))fail('Reserved batch record key');todo.push([y,depth+1]);}}
 return value;
};
// This separate worker parser only accepts our exact line-oriented writer
// dialect. It does not widen the regular file import or arbitrary XML parser.
export function decodeExactLargeBatchXml(xml:string):RawGraph{
 if(xml.length===0||xml.length>LARGE_AUTHOR_MAX_UXML_BYTES||encoder.encode(xml).length>LARGE_AUTHOR_MAX_UXML_BYTES||/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml))fail('Synthetic batch UXML exceeds explicit envelope or contains forbidden XML declarations');
 const lines=xml.split('\n');let i=0,count=0;
 const next=()=>lines[i++]??fail('Truncated batch UXML');
 if(next()!==`<UXML schemaVersion="${UXML_SCHEMA}" profile="${UXML_PROFILE}">`)fail('Unsupported batch writer dialect');
 const obj=(tag:string)=>{const l=next(),prefix=`  <${tag} data="`;if(!l.startsWith(prefix)||!l.endsWith('"/>'))fail('Expected exact batch '+tag);const payload=l.slice(prefix.length,-3);if(/["<>]/.test(payload)||/&(?!(?:amp|quot|lt|gt);)/.test(payload))fail('Noncanonical batch XML data escaping');return checked(payload);};
 const g={schemaVersion:UXML_SCHEMA,profile:UXML_PROFILE,header:obj('Header'),units:obj('Units'),adapter:obj('Adapter')} as RawGraph;
 for(const k of sections){if(next()!==`  <${xmlTags[k]}>`)fail('Missing exact batch section '+k);const rows:RawRecord[]=[];while(lines[i]!==`  </${xmlTags[k]}>`){
  const line=next(),prefix='    <Item data="';if(!line.startsWith(prefix)||!line.endsWith('"/>'))fail('Unexpected batch section row '+k);if(++count>LARGE_AUTHOR_MAX_RECORDS)fail('Synthetic batch record count exceeds explicit bound');
  const payload=line.slice(prefix.length,-3);if(/["<>]/.test(payload)||/&(?!(?:amp|quot|lt|gt);)/.test(payload))fail('Noncanonical batch XML data escaping');rows.push(checked(payload));
 }next();g[k]=rows;}
 if(next()!=='</UXML>'||next()!==''||i!==lines.length)fail('Trailing or unknown batch UXML');return g;
}
export type LargeAuthoringReceipt={schema:'CFDEI-large-authoring-receipt/1';scope:'SYNTHETIC_GEOMETRY_ONLY';recipe:LargeAuthorRecipe;recipeSha256:string;draftSha256:string;sourceSha256:string;sourceBytes:number;authorJoints:number;pipeComponents:number;teeComponents:number;supportRows:number;workingNodes:number;workingEdges:number;sourceLinks:number;connectedGroups:number;freePhysicalEnds:number;totalStraightPipeM:number;nominalDryPipeMassKg:number;declaredTeeMassKg:number;nominalDryPipePlusDeclaredTeeMassKg:number;supportMass:'UNKNOWN_NOT_INCLUDED';records:number;roundTripExact:boolean;engineeringQualified:false;solverAdoption:'NOT_AUTHORIZED';elapsedMs:number};
export async function runLargeAuthoring(raw:unknown,providedXml?:string){
 const t0=performance.now(),recipe=readLargeAuthorRecipe(raw),draft=buildLargeAuthorDraft(recipe),draftJson=JSON.stringify(draft),recipeSha256=await sha(JSON.stringify(recipe)),draftSha256=await sha(draftJson);
 const rawGraph=authorRawGraphLargeBatch(draft,recipe),source0:Source={fileName:draft.name+'.uxml',sha256:'large-batch-preview',sizeBytes:0,profile:UXML_PROFILE,assumptions:[],unknownXml:[],synthetic:true};
 const first=normalizeGraph(rawGraph,source0,'large-batch-'+recipe.targetJoints,draft.revision),xml=writeEditedUxml(first),bytes=encoder.encode(xml),sourceSha256=await digest(bytes);
 if(bytes.byteLength>LARGE_AUTHOR_MAX_UXML_BYTES)fail('Explicit synthetic UXML byte limit exceeded');
 if(providedXml!==undefined&&providedXml!==xml)fail('Provided UXML differs from the exact regenerated synthetic recipe; no arbitrary source adoption');
 const parsed=decodeExactLargeBatchXml(providedXml??xml),source={...source0,sha256:sourceSha256,sizeBytes:bytes.byteLength},geometry=normalizeGraph(parsed,source,first.id,draft.revision);
 if(geometry.exportLocks.length||geometry.diagnostics.length||geometry.supports.some(s=>!s.acceptedHost)||geometry.segments.some(s=>s.kind==='PIPE_AXIS'&&!s.straightEligible))fail('Read-back geometry contains unresolved source/support diagnostics');
 const roundTrip=writeEditedUxml(geometry);if(roundTrip!==xml)fail('Exact byte roundtrip mismatch');
 const top=buildSourceSpatialTopology(geometry),pipes=draft.components.filter(c=>c.kind==='PIPE'),tees=draft.components.filter(c=>c.kind==='TEE');
 const expectedNodes=draft.nodes.length+draft.supports.length;
 if(top.groups.length!==1||top.issues.length||top.nodes.length!==expectedNodes||top.edges.length!==expectedNodes-1||top.sourceLinks!==draft.components.length-1||geometry.supports.length!==draft.supports.length)fail('Source topology and exact authored custody reconciliation failed');
 const coords=new Map(draft.nodes.map(n=>[n.id,n])),segments=new Map(geometry.segments.map(s=>[s.id,s])),supports=new Map(geometry.supports.map(s=>[s.id,s]));
 let actualPipeM=0,expectedPipeM=0;
 for(const p of pipes){const a=coords.get(p.from)!,b=coords.get(p.to)!,s=segments.get(p.id+':SEG')??fail('Readback pipe missing'),l=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);if(!approx(s.lengthMm??NaN,l)||!approx(Math.hypot(s.startMm.x-a.x,s.startMm.y-a.y,s.startMm.z-a.z),0)||!s.endMm||!approx(Math.hypot(s.endMm.x-b.x,s.endMm.y-b.y,s.endMm.z-b.z),0))fail('Readback pipe station/length mismatch');actualPipeM+=(s.lengthMm??0)/1000;expectedPipeM+=l/1000;}
 for(const s of draft.supports){const h=supports.get(s.id+':SUPPORT')?.acceptedHost;if(!h||h.componentId!==s.hostPipeId||h.stationMm!==s.stationMm)fail('Exact readback support association differs');}
 const p=draft.profiles[0]!,od=p.odMm/1000,id=(p.odMm-2*p.wallMm)/1000,area=Math.PI*(od*od-id*id)/4;
 const mass=actualPipeM*area*p.metalDensity,teeMass=tees.reduce((sum,c)=>sum+(c.dryMassKg??0),0),actualTeeMass=geometry.components.filter(c=>c.kind==='TEE').reduce((sum,c)=>sum+Number((c.raw.rawAttributes as RawRecord)['DRY-MASS-KG']),0);
 if(!approx(actualPipeM,expectedPipeM)||!approx(teeMass,actualTeeMass))fail('Nominal pipe/declared fitting mass reconciliation failed');
 const kindByComponent=new Map(geometry.components.map(c=>[c.id,c.kind])),records=sections.reduce((n,k)=>n+parsed[k].length,0),freePhysicalEnds=geometry.ports.filter(p=>p.connectsTo==='ENDPOINT'&&kindByComponent.get(p.componentId)!=='SUPPORT').length;
 const receipt:LargeAuthoringReceipt={schema:'CFDEI-large-authoring-receipt/1',scope:'SYNTHETIC_GEOMETRY_ONLY',recipe,recipeSha256,draftSha256,sourceSha256,sourceBytes:bytes.byteLength,authorJoints:draft.nodes.length,pipeComponents:pipes.length,teeComponents:tees.length,supportRows:draft.supports.length,workingNodes:top.nodes.length,workingEdges:top.edges.length,sourceLinks:top.sourceLinks,connectedGroups:top.groups.length,freePhysicalEnds,totalStraightPipeM:actualPipeM,nominalDryPipeMassKg:mass,declaredTeeMassKg:teeMass,nominalDryPipePlusDeclaredTeeMassKg:mass+teeMass,supportMass:'UNKNOWN_NOT_INCLUDED',records,roundTripExact:true,engineeringQualified:false,solverAdoption:'NOT_AUTHORIZED',elapsedMs:performance.now()-t0};
 return {receipt,xml,draftJson};
}
