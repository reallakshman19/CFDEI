import type {NetworkDocument,Selection} from './networkDocument.ts';
import type {Bundle,Row,State} from './resultInventory.ts';
export const selectionKey=(s:Selection)=>JSON.stringify([s.kind,s.id]);
export type DesktopEntity={selection:Selection;kind:string;label:string};
export function desktopEntityRows(d:NetworkDocument,query:string,kind:string):DesktopEntity[]{
 const rows:DesktopEntity[]=[...d.nodes.map(n=>({selection:{kind:'node' as const,id:n.id},kind:n.kind,label:n.label})),...d.edges.map(e=>({selection:{kind:'edge' as const,id:e.id},kind:'reach',label:e.label+' · '+e.from+' → '+e.to})),...d.attachments.map(a=>({selection:{kind:'attachment' as const,id:a.id},kind:a.kind,label:a.label+' @ '+a.stationM+' m'}))];
 const q=query.trim().toLowerCase();return rows.filter(r=>(!kind||r.selection.kind===kind)&&(!q||[r.selection.id,r.kind,r.label].some(x=>x.toLowerCase().includes(q))));
}
export function stepSelection(rows:DesktopEntity[],selection:Selection|null,delta:number):Selection|null{
 if(!rows.length)return null;const ix=selection?rows.findIndex(r=>selectionKey(r.selection)===selectionKey(selection)):-1;return rows[ix<0?(delta<0?rows.length-1:0):Math.max(0,Math.min(rows.length-1,ix+delta))]!.selection;
}
export function desktopResultRows(bundles:Bundle[],family:string,state:State|'',query:string):Row[]{
 const q=query.trim().toLowerCase();return bundles.flatMap(b=>b.rows).filter(r=>(family==='all'||r.family===family||(family==='FIT'&&r.family==='FIT_NETWORK')||(family==='TRANS'&&r.family==='SLUG'))&&(!state||r.status===state)&&(!q||[r.caseId,r.objectId,r.documentId,r.method,r.status,r.reason].some(v=>v.toLowerCase().includes(q))));
}
export type NormalizedModeOverlay={stations:{nodeId:string;stationM:number}[];stationM:number[];normalized:number[]};
/** The solver stations are authoritative; drawing interpolation is only a
 * normalized schematic projection, never a physical displacement prediction. */
export function projectNormalizedMode(d:NetworkDocument,o:NormalizedModeOverlay,scale=32):{x:number;y:number}[]{
 if(o.stationM.length!==o.normalized.length||!o.stationM.length||o.stations.length<2||!Number.isFinite(scale))return [];
 const points=o.stations.map(s=>({s:s.stationM,p:d.nodes.find(n=>n.id===s.nodeId)?.position}));
 if(points.some((p,i)=>!p.p||!Number.isFinite(p.s)||i>0&&p.s<=points[i-1]!.s))return [];
 const out:{x:number;y:number}[]=[];
 for(let i=0;i<o.stationM.length;i++){const s=o.stationM[i]!,q=o.normalized[i]!;if(!Number.isFinite(s)||!Number.isFinite(q)||s<points[0]!.s-1e-9||s>points[points.length-1]!.s+1e-9)return [];
  let j=points.findIndex(p=>p.s>=s);if(j===0)j=1;if(j<0)j=points.length-1;
  const a=points[j-1]!,b=points[j]!,dx=b.p!.x-a.p!.x,dy=b.p!.y-a.p!.y,l=Math.hypot(dx,dy);if(l<1e-9)return [];
  const t=Math.max(0,Math.min(1,(s-a.s)/(b.s-a.s)));out.push({x:a.p!.x+dx*t-dy/l*scale*q,y:a.p!.y+dy*t+dx/l*scale*q});
 }
 return out;
}
