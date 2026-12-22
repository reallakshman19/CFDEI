// Presentation/editing adapter only. Do not replace the worker's numerical validator.
import type {FieldValues} from '../engineering/values.ts';
export type VisualRow=Record<string,string|number>;
export type VisualKind='segments'|'graph';
export type VisualDocument={kind:'segments';segments:VisualRow[]}|{kind:'graph';nodes:VisualRow[];edges:VisualRow[]};
export const segmentKeys=['length_m','area_m2','density_kg_m3','sound_m_s'] as const;
export const nodeKeys=['id','condition'] as const;
export const edgeKeys=['from','to',...segmentKeys,'elements'] as const;
export const fingerprint=(v:FieldValues)=>JSON.stringify(Object.entries(v).filter(([,x])=>x!==undefined).sort(([a],[b])=>a.localeCompare(b)));
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export const positive=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&x>0||typeof x==='string'&&decimal.test(x)&&Number.isFinite(Number(x))&&Number(x)>0;
function fail(s:string):never{throw Error(s);}
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
function parseRows(value:unknown,keys:readonly string[],limit:number):VisualRow[]{
 if(!Array.isArray(value)||value.length>limit)fail('Table view exceeds its bounded row limit or has the wrong array shape. Existing raw JSON is retained.');
 return (value as unknown[]).map(r=>{
  if(!obj(r)||Object.keys(r).some(k=>!keys.includes(k)))fail('Unexpected record keys; edit the advanced raw JSON to avoid losing data.');
  if(Object.values(r as Record<string,unknown>).some(x=>typeof x!=='string'&&typeof x!=='number'||typeof x==='number'&&!Number.isFinite(x)))fail('Unsupported row value; repair raw JSON.');
  return {...r} as VisualRow;
 });
}
export function parseVisual(kind:VisualKind,raw:FieldValues[string]):VisualDocument{
 if(raw===undefined||raw==='')return kind==='segments'?{kind,segments:[]}:{kind,nodes:[],edges:[]};
 if(typeof raw!=='string'||raw.length>200000)fail('Raw JSON is too large for interactive editing; use the exact input.');
 let doc:unknown;try{doc=JSON.parse(raw);}catch{fail('Invalid JSON. Repair the existing raw input; the visual editor will not replace it.');}
 // JSON.parse accepts duplicate object keys. The visual editor refuses to
 // rewrite such inputs because that would silently discard source fields.
 const stack:(Set<string>|null)[]=[];const token=/"(?:\\.|[^"\\])*"(?:\s*:)?|[{}\[\]]/g;
 for(const m of raw.matchAll(token)){const v=m[0];if(v==='{')stack.push(new Set());else if(v==='[')stack.push(null);else if(v==='}'||v===']')stack.pop();else if(v.endsWith(':')){const set=stack[stack.length-1];if(set){const k=JSON.parse(v.slice(0,-1).trim());if(set.has(k))fail('Duplicate JSON key; repair raw input before structured editing.');set.add(k);}}}
 if(kind==='segments')return {kind,segments:parseRows(doc,segmentKeys,29)};
 if(!obj(doc)||Object.keys(doc).some(k=>!['nodes','edges'].includes(k))||!('nodes' in doc)||!('edges' in doc))fail('Unsupported graph object; use the exact raw JSON.');
 const nodes=parseRows(doc.nodes,nodeKeys,80),edges=parseRows(doc.edges,edgeKeys,120);
 if(edges.some(e=>[...segmentKeys,'elements'].some(k=>k in e&&typeof e[k]!=='number')))fail('Graph contains nonnumeric source fields; repair raw JSON before structured editing.');
 return {kind,nodes,edges};
}
export function emptyRow(keys:readonly string[]):VisualRow{return Object.fromEntries(keys.map(k=>[k,'']));}
export function editRow(row:VisualRow,key:string,text:string,isGraph:boolean):VisualRow{
 // Keep every keystroke (including trailing decimal or exponent) in the draft.
 // Convert graph numeric values only on explicit Apply. FIP accepts numeric text.
 if(String(row[key]??'')===text)return row;return {...row,[key]:text};
}
export function validateVisual(doc:VisualDocument):string[]{
 const errors:string[]=[];
 const check=(r:VisualRow,keys:readonly string[],label:string,strict:number)=>{for(const k of keys)if(!positive(r[k]))errors.push(label+' · '+k+' must be a finite positive '+(strict?'number':'value'));};
 if(doc.kind==='segments'){
  if(doc.segments.length>29)errors.push('At most 29 additional segments (30 including the primary segment).');
  doc.segments.forEach((r,i)=>check(r,segmentKeys,'Segment '+(i+2),0));return errors;
 }
 if(!doc.nodes.length||!doc.edges.length)errors.push('Graph requires nodes and edges.');
 const ids=new Map<string,number>();
 doc.nodes.forEach((n,i)=>{if(typeof n.id!=='string'||!n.id.trim()||ids.has(n.id))errors.push('Node '+(i+1)+' needs a unique, nonempty ID.');else ids.set(n.id,i);
  if(!['junction','open','rigid'].includes(String(n.condition)))errors.push('Node '+(i+1)+' requires an explicit boundary condition.');});
 const degree=doc.nodes.map(()=>0),adj=doc.nodes.map(()=>new Set<number>());let free=doc.nodes.filter(n=>n.condition!=='open').length;
 doc.edges.forEach((e,i)=>{const a=typeof e.from==='string'?ids.get(e.from):undefined,b=typeof e.to==='string'?ids.get(e.to):undefined;
  if(a===undefined||b===undefined||a===b)errors.push('Edge '+(i+1)+' needs two distinct existing node IDs.');
  else{degree[a]++;degree[b]++;adj[a].add(b);adj[b].add(a);}
  check(e,segmentKeys,'Edge '+(i+1),1);
  if(!positive(e.elements)||!Number.isSafeInteger(Number(e.elements)))errors.push('Edge '+(i+1)+' needs a positive integer element count.');
  else free+=Number(e.elements)-1;
 });
 doc.nodes.forEach((n,i)=>{if(degree[i]===0||n.condition==='junction'&&degree[i]<2||n.condition==='rigid'&&degree[i]!==1)errors.push('Node '+(i+1)+' has an incompatible degree for its declared condition.');});
 if(doc.nodes.length){const seen=new Set([0]),stack=[0];while(stack.length)for(const i of adj[stack.pop()!])if(!seen.has(i)){seen.add(i);stack.push(i);}if(seen.size!==doc.nodes.length)errors.push('Graph is disconnected.');}
 if(free<1||free>360)errors.push('Free pressure DOFs must be between 1 and 360 for the existing dense graph prototype.');
 return [...new Set(errors)];
}
export function serializeVisual(doc:VisualDocument,raw:FieldValues[string]){
 // Never rewrite whitespace, key order, field type or raw source on a no-op.
 const old=parseVisual(doc.kind,raw);
 const err=validateVisual(doc);if(err.length)fail(err[0]);
 const normalized:VisualDocument=doc.kind==='graph'?{kind:'graph',nodes:doc.nodes,edges:doc.edges.map(e=>({...e,...Object.fromEntries([...segmentKeys,'elements'].map(k=>[k,Number(e[k])]))}))}:doc;
 if(JSON.stringify(old)===JSON.stringify(normalized))return raw;
 return JSON.stringify(normalized.kind==='segments'?normalized.segments:{nodes:normalized.nodes,edges:normalized.edges},null,2);
}
export const fieldValue=(values:FieldValues,key:string)=>{const raw=values[key];return raw===undefined||String(raw).trim()===''?undefined:Number(raw);};
