// V0 graph authoring contract, independent of all numerical methods.
// All lengths / stations are explicit metres; presentation coordinates are SVG units.
export const NETWORK_SCHEMA = "CFDEI-network-document/1" as const;
export const NETWORK_LIMITS = {nodes:200, edges:400, attachments:400, history:50, importBytes:2*1024*1024} as const;
export const NODE_KINDS = ["junction","connection","source","assessment","boundary","equipment","off-page"] as const;
export const ATTACHMENT_KINDS = ["support-reference","assessment-point","branch-attachment"] as const;
export type NodeKind = typeof NODE_KINDS[number];
export type AttachmentKind = typeof ATTACHMENT_KINDS[number];
export type Point = {x:number;y:number};
export type SourceRef = {sha256:string;locator:string;revision:string};
export type NetworkNode = {id:string;kind:NodeKind;label:string;position:Point;source?:SourceRef};
export type NetworkEdge = {id:string;from:string;to:string;label:string;lengthM:number|null;source?:SourceRef};
export type NetworkAttachment = {id:string;hostEdgeId:string;stationM:number;kind:AttachmentKind;label:string;source?:SourceRef};
export type NetworkDocument = {schema:typeof NETWORK_SCHEMA;documentId:string;engineeringRevision:number;presentationRevision:number;nodes:NetworkNode[];edges:NetworkEdge[];attachments:NetworkAttachment[]};
export type Selection = {kind:"node"|"edge"|"attachment";id:string};
export type GraphEdit =
 | {kind:"add-node";node:NetworkNode}
 | {kind:"add-edge";edge:NetworkEdge}
 | {kind:"add-attachment";attachment:NetworkAttachment}
 | {kind:"move-node";id:string;position:Point}
 | {kind:"set-label";selection:Selection;label:string}
 | {kind:"set-node-kind";id:string;nodeKind:NodeKind}
 | {kind:"set-length";id:string;lengthM:number|null}
 | {kind:"set-station";id:string;stationM:number}
 | {kind:"reverse-edge";id:string}
 | {kind:"split-edge";id:string;stationM:number;nodeId:string;firstId:string;secondId:string}
 | {kind:"delete";selection:Selection};
export type ChangeScope = "engineering"|"presentation";
export type GraphPreview = {edit:GraphEdit;scope:ChangeScope;before:NetworkDocument;next:NetworkDocument;affected:string[];description:string};
type HistoryEntry={document:NetworkDocument;scope:ChangeScope};
export type GraphHistory={document:NetworkDocument;undo:HistoryEntry[];redo:HistoryEntry[]};
const error=(message:string):never=>{throw new Error(message)};
const record=(x:unknown):Record<string,unknown>=>{
 if(!x||typeof x!=="object"||Array.isArray(x))error("Expected an object");
 return x as Record<string,unknown>;
};
function keys(x:Record<string,unknown>,allowed:string[]){if(Object.keys(x).some(k=>!allowed.includes(k)))error("Unknown network document field; use the supported schema");}
export function validId(x:unknown):x is string{return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);}
function id(x:unknown){if(!validId(x))error("ID must be 1–80 stable ASCII letters, digits or ._:-");return x as string;}
function label(x:unknown){if(typeof x!=="string"||!x.trim()||x.length>200)error("Label must contain 1–200 characters");return x as string;}
function num(x:unknown,name:string){if(typeof x!=="number"||!Number.isFinite(x))error(name+" must be finite");return x as number;}
function revision(x:unknown){if(typeof x!=="number"||!Number.isSafeInteger(x)||x<0||x>=Number.MAX_SAFE_INTEGER)error("Invalid document revision");return x as number;}
function point(raw:unknown):Point{const r=record(raw);keys(r,["x","y"]);const x=num(r.x,"SVG x"),y=num(r.y,"SVG y");if(Math.abs(x)>1e6||Math.abs(y)>1e6)error("Presentation coordinate outside bounds");return {x,y};}
function length(raw:unknown){if(raw===null)return null;const x=num(raw,"Engineering length");if(x<=0||x>1e7)error("Engineering length must be positive and bounded");return x;}
function source(raw:unknown):SourceRef|undefined{
 if(raw===undefined)return undefined;const r=record(raw);keys(r,["sha256","locator","revision"]);if(typeof r.sha256!=="string"||!/[a-f0-9]{64}/.test(r.sha256)||r.sha256.length!==64)error("Source SHA-256 required");
 return {sha256:r.sha256 as string,locator:label(r.locator),revision:label(r.revision)};
}
function array(x:unknown,max:number,name:string){if(!Array.isArray(x)||x.length>max)error(name+" exceeds bounds or is not an array");return x as unknown[];}
function node(raw:unknown):NetworkNode{const r=record(raw);keys(r,["id","kind","label","position","source"]);if(!NODE_KINDS.includes(r.kind as NodeKind))error("Unknown node kind");const s=source(r.source);return {id:id(r.id),kind:r.kind as NodeKind,label:label(r.label),position:point(r.position),...(s?{source:s}:{})};}
function edge(raw:unknown):NetworkEdge{const r=record(raw);keys(r,["id","from","to","label","lengthM","source"]);const s=source(r.source),from=id(r.from),to=id(r.to);if(from===to)error("An edge cannot connect a node to itself");return {id:id(r.id),from,to,label:label(r.label),lengthM:length(r.lengthM),...(s?{source:s}:{})};}
function attachment(raw:unknown):NetworkAttachment{const r=record(raw);keys(r,["id","hostEdgeId","stationM","kind","label","source"]);if(!ATTACHMENT_KINDS.includes(r.kind as AttachmentKind))error("Unknown attachment kind");const s=source(r.source),stationM=num(r.stationM,"Engineering station");if(stationM<0)error("Station cannot be negative");return {id:id(r.id),hostEdgeId:id(r.hostEdgeId),stationM,kind:r.kind as AttachmentKind,label:label(r.label),...(s?{source:s}:{})};}
export function readNetworkDocument(raw:unknown):NetworkDocument{
 const r=record(raw);keys(r,["schema","documentId","engineeringRevision","presentationRevision","nodes","edges","attachments"]);
 if(r.schema!==NETWORK_SCHEMA)error("Unsupported network document schema");
 const d:NetworkDocument={schema:NETWORK_SCHEMA,documentId:id(r.documentId),engineeringRevision:revision(r.engineeringRevision),presentationRevision:revision(r.presentationRevision),nodes:array(r.nodes,NETWORK_LIMITS.nodes,"Nodes").map(node),edges:array(r.edges,NETWORK_LIMITS.edges,"Edges").map(edge),attachments:array(r.attachments,NETWORK_LIMITS.attachments,"Attachments").map(attachment)};
 const ids=new Set<string>();for(const item of [...d.nodes,...d.edges,...d.attachments]){if(ids.has(item.id))error("Duplicate stable ID "+item.id);ids.add(item.id);}
 const nodeIds=new Set(d.nodes.map(n=>n.id));const edgeIds=new Map(d.edges.map(e=>[e.id,e]));
 for(const e of d.edges)if(!nodeIds.has(e.from)||!nodeIds.has(e.to))error("Dangling edge "+e.id);
 for(const a of d.attachments){const e=edgeIds.get(a.hostEdgeId);if(!e)error("Dangling attachment "+a.id);if(e!.lengthM===null||a.stationM>e!.lengthM!)error("Attachment requires a known host length and in-range station: "+a.id);}
 return d;
}
export function emptyNetworkDocument(documentId:string):NetworkDocument{return readNetworkDocument({schema:NETWORK_SCHEMA,documentId,engineeringRevision:0,presentationRevision:0,nodes:[],edges:[],attachments:[]});}
export function parseNetworkJson(text:string):NetworkDocument{if(new TextEncoder().encode(text).byteLength>NETWORK_LIMITS.importBytes)error("Network file exceeds size limit");return readNetworkDocument(JSON.parse(text));}
export function nextNetworkId(d:NetworkDocument,prefix:string){id(prefix);const used=new Set([...d.nodes,...d.edges,...d.attachments].map(x=>x.id));for(let i=1;i<10000;i++){const s=prefix+"-"+String(i).padStart(3,"0");if(!used.has(s))return id(s);}return error("No available IDs");}
export function selectedEntity(d:NetworkDocument,s:Selection){const rows=s.kind==="node"?d.nodes:s.kind==="edge"?d.edges:d.attachments;return rows.find(x=>x.id===s.id);}
function getNode(d:NetworkDocument,id:string){return d.nodes.find(n=>n.id===id)??error("Unknown node "+id);}
function getEdge(d:NetworkDocument,id:string){return d.edges.find(e=>e.id===id)??error("Unknown edge "+id);}
function getAttachment(d:NetworkDocument,id:string){return d.attachments.find(a=>a.id===id)??error("Unknown attachment "+id);}
export function pointAtStation(from:Point,to:Point,lengthM:number,stationM:number):Point{
 if(![from.x,from.y,to.x,to.y,lengthM,stationM].every(Number.isFinite)||lengthM<=0||stationM<0||stationM>lengthM)error("Known positive engineering length and in-range station required");
 const f=stationM/lengthM;return {x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f};
}
// Pointer-to-station is a fraction on a known-length straight schematic edge.
// SVG pixels alone never create or infer physical length.
export function projectedStation(from:Point,to:Point,p:Point,lengthM:number,snapM=0):number{
 if(![from.x,from.y,to.x,to.y,p.x,p.y,lengthM,snapM].every(Number.isFinite)||lengthM<=0||snapM<0)error("Known positive length and non-negative snap required");
 const dx=to.x-from.x,dy=to.y-from.y,l2=dx*dx+dy*dy;if(!Number.isFinite(l2)||l2<1e-12)error("Coincident schematic points; use exact station instead");
 const f=Math.min(1,Math.max(0,((p.x-from.x)*dx+(p.y-from.y)*dy)/l2));let m=f*lengthM;if(snapM>0&&f!==0&&f!==1)m=Math.round(m/snapM)*snapM;return Math.min(lengthM,Math.max(0,Number(m.toPrecision(12))));
}
const sorted=<T extends {id:string}>(rows:T[])=>[...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
// Canonical key is independent of drawing layout. Revision is included deliberately:
// undoing an E edit does not resurrect earlier evidence. Hash this key in result adapters.
export function networkEngineeringKey(d:NetworkDocument){const x=readNetworkDocument(d);return JSON.stringify({schema:x.schema,documentId:x.documentId,engineeringRevision:x.engineeringRevision,nodes:sorted(x.nodes).map(({position,...n})=>n),edges:sorted(x.edges),attachments:sorted(x.attachments)});}
export function networkLayoutKey(d:NetworkDocument){return JSON.stringify({documentId:d.documentId,presentationRevision:d.presentationRevision,positions:sorted(d.nodes).map(n=>({id:n.id,position:n.position}))});}
export type NetworkReceiptBinding = {documentId:string;engineeringRevision:number;engineeringKey:string;status:"completed"|"cancelled"|"failed"|"unassessed"};
export function isNetworkReceiptCurrent(d:NetworkDocument,r:NetworkReceiptBinding){return r.status==="completed"&&r.documentId===d.documentId&&r.engineeringRevision===d.engineeringRevision&&r.engineeringKey===networkEngineeringKey(d);}
export function previewGraphEdit(document:NetworkDocument,edit:GraphEdit):GraphPreview{
 const d=readNetworkDocument(document);let next=readNetworkDocument(d),scope:ChangeScope="engineering",affected:string[]=[],description="";
 switch(edit.kind){
 case "add-node":next.nodes.push(node(edit.node));affected=[edit.node.id];description="Add node "+edit.node.id;break;
 case "add-edge":next.edges.push(edge(edit.edge));affected=[edit.edge.id,edit.edge.from,edit.edge.to];description="Connect "+edit.edge.from+" → "+edit.edge.to;break;
 case "add-attachment":next.attachments.push(attachment(edit.attachment));affected=[edit.attachment.id,edit.attachment.hostEdgeId];description="Place attachment at "+edit.attachment.stationM+" m";break;
 case "move-node":{const n=getNode(next,edit.id);n.position=point(edit.position);scope="presentation";affected=[n.id];description="Move drawing node, no engineering change";break;}
 case "set-node-kind":{const n=getNode(next,edit.id);if(!NODE_KINDS.includes(edit.nodeKind))error("Unknown node kind");n.kind=edit.nodeKind;affected=[n.id];description="Change declared node role";break;}
 case "set-label":{const n=selectedEntity(next,edit.selection)??error("Unknown entity");n.label=label(edit.label);affected=[n.id];description="Change entity label";break;}
 case "set-length":{const e=getEdge(next,edit.id);e.lengthM=length(edit.lengthM);affected=[e.id,...next.attachments.filter(a=>a.hostEdgeId===e.id).map(a=>a.id)];description="Change engineering length; existing attachments must stay in range";break;}
 case "set-station":{const a=getAttachment(next,edit.id);a.stationM=num(edit.stationM,"Station");affected=[a.id,a.hostEdgeId];description="Change engineering station";break;}
 case "reverse-edge":{const e=getEdge(next,edit.id);const [from,to]=[e.from,e.to];e.from=to;e.to=from;const aa=next.attachments.filter(a=>a.hostEdgeId===e.id);aa.forEach(a=>a.stationM=e.lengthM!-a.stationM);affected=[e.id,...aa.map(a=>a.id)];description="Reverse edge direction and preserve physical attachment position";break;}
 case "split-edge":{const e=getEdge(next,edit.id),L=e.lengthM,s=num(edit.stationM,"Split station");const oldIds=new Set([...d.nodes,...d.edges,...d.attachments].map(x=>x.id));if([edit.nodeId,edit.firstId,edit.secondId].some(x=>oldIds.has(x)))error("Split requires new stable IDs");if(L===null||s<=0||s>=L)error("Split requires a known length and interior station");const pos=pointAtStation(getNode(next,e.from).position,getNode(next,e.to).position,L!,s);
  next.nodes.push({id:id(edit.nodeId),kind:"junction",label:edit.nodeId,position:pos});
  next.edges=next.edges.filter(x=>x.id!==e.id).concat([{...e,id:id(edit.firstId),to:edit.nodeId,lengthM:s},{...e,id:id(edit.secondId),from:edit.nodeId,lengthM:L!-s}]);
  const aa=next.attachments.filter(a=>a.hostEdgeId===e.id);aa.forEach(a=>{if(a.stationM<=s)a.hostEdgeId=edit.firstId;else{a.hostEdgeId=edit.secondId;a.stationM-=s;}});
  affected=[e.id,edit.nodeId,edit.firstId,edit.secondId,...aa.map(a=>a.id)];description="Split engineering edge; lengths conserved and attachments rehosted";break;}
 case "delete":{const s=edit.selection;selectedEntity(next,s)??error("Unknown entity");const edges=s.kind==="node"?next.edges.filter(e=>e.from===s.id||e.to===s.id).map(e=>e.id):s.kind==="edge"?[s.id]:[];const attachments=s.kind==="attachment"?[s.id]:next.attachments.filter(a=>edges.includes(a.hostEdgeId)).map(a=>a.id);next.nodes=next.nodes.filter(n=>s.kind!=="node"||n.id!==s.id);next.edges=next.edges.filter(e=>!edges.includes(e.id));next.attachments=next.attachments.filter(a=>!attachments.includes(a.id));affected=[...new Set([s.id,...edges,...attachments])];description="Delete selected entity and listed dependent draft links";break;}
 }
 next=readNetworkDocument(next);
 if(JSON.stringify(d)===JSON.stringify(next))error("No change to apply");
 next={...next,engineeringRevision:d.engineeringRevision+(scope==="engineering"?1:0),presentationRevision:d.presentationRevision+(scope==="presentation"?1:0)};
 return {edit,scope,before:d,next:readNetworkDocument(next),affected:[...new Set(affected)],description};
}
export function startGraphHistory(d:NetworkDocument):GraphHistory{return {document:readNetworkDocument(d),undo:[],redo:[]};}
export function commitGraphPreview(h:GraphHistory,p:GraphPreview):GraphHistory{
 if(JSON.stringify(h.document)!==JSON.stringify(p.before))error("Draft changed; review edit again");
 const verified=previewGraphEdit(h.document,p.edit);
 if(JSON.stringify(verified.next)!==JSON.stringify(p.next)||verified.scope!==p.scope)error("Preview no longer matches edit");
 return {document:verified.next,undo:[...h.undo,{document:h.document,scope:p.scope}].slice(-NETWORK_LIMITS.history),redo:[]};
}
function restore(h:GraphHistory,entry:HistoryEntry):NetworkDocument{return readNetworkDocument({...entry.document,engineeringRevision:h.document.engineeringRevision+(entry.scope==="engineering"?1:0),presentationRevision:h.document.presentationRevision+(entry.scope==="presentation"?1:0)});}
export function undoGraph(h:GraphHistory):GraphHistory{const e=h.undo[h.undo.length-1];if(!e)return h;return {document:restore(h,e),undo:h.undo.slice(0,-1),redo:[...h.redo,{document:h.document,scope:e.scope}].slice(-NETWORK_LIMITS.history)};}
export function redoGraph(h:GraphHistory):GraphHistory{const e=h.redo[h.redo.length-1];if(!e)return h;return {document:restore(h,e),redo:h.redo.slice(0,-1),undo:[...h.undo,{document:h.document,scope:e.scope}].slice(-NETWORK_LIMITS.history)};}
export function syntheticGraph(documentId:string):NetworkDocument{
 return readNetworkDocument({schema:NETWORK_SCHEMA,documentId,engineeringRevision:0,presentationRevision:0,
 nodes:[{id:"RV-1",kind:"source",label:"Synthetic source 1",position:{x:100,y:90}},{id:"RV-2",kind:"source",label:"Synthetic source 2",position:{x:100,y:260}},{id:"J-1",kind:"junction",label:"Junction",position:{x:330,y:175}},{id:"B-1",kind:"boundary",label:"Synthetic boundary",position:{x:650,y:175}}],
 edges:[{id:"E-1",from:"RV-1",to:"J-1",label:"Branch 1",lengthM:10},{id:"E-2",from:"RV-2",to:"J-1",label:"Branch 2",lengthM:13},{id:"E-3",from:"J-1",to:"B-1",label:"Header",lengthM:28}],
 attachments:[{id:"A-1",kind:"assessment-point",label:"Draft assessment",hostEdgeId:"E-3",stationM:14}]});
}
