// Presentation-only coordinate transforms. Never writes engineering geometry,
// lengths, connectivity, source receipts or analysis revision.
import type {Point,NetworkDocument} from './networkDocument';
import type {GeometryDraft,PointMm} from '../engineering/uxml/model';
export type Orientation='iso'|'plan'|'front'|'side'|'orbit';
export type ViewportBox={x:number;y:number;width:number;height:number};
export type ViewportSize={width:number;height:number};
export type XYZ={x:number;y:number;z:number};
export const ISO_YAW=-Math.PI/4,ISO_PITCH=Math.asin(1/Math.sqrt(3));
export const validPoint=(p:XYZ|undefined):p is XYZ=>!!p&&[p.x,p.y,p.z].every(Number.isFinite);
export function orthographic(p:XYZ,orientation:Orientation,yaw=ISO_YAW,pitch=ISO_PITCH):Point{
 if(orientation==='plan')return {x:p.x,y:-p.y};
 if(orientation==='front')return {x:p.x,y:-p.z};
 if(orientation==='side')return {x:p.y,y:-p.z};
 if(orientation==='iso'){yaw=ISO_YAW;pitch=ISO_PITCH;}
 return {x:Math.cos(yaw)*p.x+Math.sin(yaw)*p.y,y:(-Math.sin(yaw)*p.x+Math.cos(yaw)*p.y)*Math.sin(pitch)-p.z*Math.cos(pitch)};
}
export function fitViewport(points:Point[],aspect=2,pad=65):ViewportBox{
 const valid=points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
 const ar=Number.isFinite(aspect)&&aspect>0?aspect:2;
 if(!valid.length)return {x:0,y:0,width:760,height:760/ar};
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const p of valid){l=Math.min(l,p.x);r=Math.max(r,p.x);t=Math.min(t,p.y);b=Math.max(b,p.y);}
 const width=Math.max(180,r-l+2*pad,(b-t+2*pad)*ar),height=width/ar;
 return {x:(l+r-width)/2,y:(t+b-height)/2,width,height};
}
export function zoomViewport(v:ViewportBox,f:number,anchor:Point={x:v.x+v.width/2,y:v.y+v.height/2}):ViewportBox{
 const width=Math.max(30,Math.min(2e6,v.width*f)),ratio=width/v.width;
 return {x:anchor.x+(v.x-anchor.x)*ratio,y:anchor.y+(v.y-anchor.y)*ratio,width,height:v.height*ratio};
}
export function resizeViewport(v:ViewportBox,aspect:number):ViewportBox{
 const height=v.width/aspect;return {...v,y:v.y+(v.height-height)/2,height};
}
// Uniform SVG user-unit to CSS-pixel scale for preserveAspectRatio="xMidYMid meet".
export function viewportScreenScale(v:ViewportBox,size:ViewportSize):number{
 if(!Number.isFinite(size.width)||!Number.isFinite(size.height)||size.width<=0||size.height<=0||v.width<=0||v.height<=0)return 1;
 return Math.min(size.width/v.width,size.height/v.height);
}
export function viewportInvScale(v:ViewportBox,size:ViewportSize):number{
 return 1/Math.max(1e-6,viewportScreenScale(v,size));
}
// Map CSS viewport pixels to SVG user units, including centered meet letterboxing.
export function viewportScreenPoint(v:ViewportBox,size:ViewportSize,p:Point):Point{
 const scale=viewportScreenScale(v,size);
 const offsetX=(size.width-v.width*scale)/2,offsetY=(size.height-v.height*scale)/2;
 return {x:v.x+(p.x-offsetX)/scale,y:v.y+(p.y-offsetY)/scale};
}
// Uniform normalization for display glyph units, with stable XYZ-based scale
// independent of camera orientation. The precise originals remain untouched.
export function projectNetwork(points:ReadonlyMap<string,XYZ>,orientation:Orientation,yaw=ISO_YAW,pitch=ISO_PITCH):Map<string,Point>{
 if(!points.size)return new Map();
 let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
 for(const p of points.values()){lx=Math.min(lx,p.x);ly=Math.min(ly,p.y);lz=Math.min(lz,p.z);hx=Math.max(hx,p.x);hy=Math.max(hy,p.y);hz=Math.max(hz,p.z);}
 const origin={x:(lx+hx)/2,y:(ly+hy)/2,z:(lz+hz)/2},factor=620/Math.max(hx-lx,hy-ly,hz-lz,1e-9);
 return new Map(Array.from(points,([id,p])=>{const q=orthographic({x:(p.x-origin.x)*factor,y:(p.y-origin.y)*factor,z:(p.z-origin.z)*factor},orientation,yaw,pitch);return [id,{x:q.x+380,y:q.y+180}];}));
}
// Resolve only exact anchor identities on matching immutable source. Ambiguous
// merged/derived tangent references remain schematic; never infer XYZ from SVG.
export function sourceNetworkPoints(d:NetworkDocument,g?:GeometryDraft|null):Map<string,XYZ>{
 const out=new Map<string,XYZ>();if(!g)return out;
 const anchors=new Map(g.anchors.map(a=>[a.id,a.pointMm]));
 for(const n of d.nodes){if(n.source?.sha256!==g.source.sha256||n.source.revision.split(';')[0]!==String(g.revision)||!n.source.locator.startsWith('Anchor '))continue;
 const id=n.source.locator.slice(7),point=anchors.get(id);if(validPoint(point))out.set(n.id,point);}
 return out;
}
export function completePoints(d:NetworkDocument,points:ReadonlyMap<string,XYZ>):boolean{return d.nodes.length>0&&d.nodes.every(n=>validPoint(points.get(n.id)));}
export type LabelCandidate={id:string;x:number;y:number;text:string;priority:number};
// Bounded greedy screen-space collision rejection. High-priority selected
// annotations get preference; suppressed entities remain searchable/pickable.
export function visibleLabels(candidates:LabelCandidate[],v:ViewportBox,size:ViewportSize,fontPx=12):Set<string>{
 const scale=Math.min(size.width/v.width,size.height/v.height);if(!Number.isFinite(scale)||scale<=0)return new Set();
 const offsetX=(size.width-v.width*scale)/2,offsetY=(size.height-v.height*scale)/2;
 const occupied:{l:number;r:number;t:number;b:number}[]=[],result=new Set<string>();
 for(const c of [...candidates].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
 const x=offsetX+(c.x-v.x)*scale,y=offsetY+(c.y-v.y)*scale,w=Math.max(20,c.text.length*fontPx*.6),box={l:x-w/2-3,r:x+w/2+3,t:y-fontPx-3,b:y+4};
 if(box.r<0||box.l>size.width||box.b<0||box.t>size.height)continue;
 if(c.priority<100&&occupied.some(q=>q.l<box.r&&q.r>box.l&&q.t<box.b&&q.b>box.t))continue;
 occupied.push(box);result.add(c.id);
 }
 return result;
}

// Explicit nonphysical topology layout, deterministic by ID. Separate connected
// components and BFS levels; original editable drawing positions are unchanged.
export function topologySchematic(d:Pick<NetworkDocument,'nodes'|'edges'>):Map<string,Point>{
 const adj=new Map(d.nodes.map(n=>[n.id,[] as string[]]));for(const e of d.edges){adj.get(e.from)?.push(e.to);adj.get(e.to)?.push(e.from);}
 const all=new Set(adj.keys()),out=new Map<string,Point>();let groupTop=70;
 while(all.size){
  const ids=[...all].sort(),root=ids.find(id=>(adj.get(id)?.length??0)<=1)??ids[0]!;const queue=[root],level=new Map<string,number>([[root,0]]);all.delete(root);
  for(let i=0;i<queue.length;i++){const id=queue[i]!;for(const next of [...(adj.get(id)??[])].sort())if(all.has(next)){all.delete(next);level.set(next,level.get(id)!+1);queue.push(next)}}
  const columns=new Map<number,string[]>();for(const id of queue){const l=level.get(id)!;const col=columns.get(l)??[];col.push(id);columns.set(l,col);}
  let height=1;for(const [l,col] of columns){height=Math.max(height,col.length);col.forEach((id,i)=>out.set(id,{x:70+l*100,y:groupTop+i*78}));}
  groupTop+=height*78+60;
 }
 return out;
}
export function pointSegmentDistance(p:Point,a:Point,b:Point):number{
 const dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
 if(!den)return Math.hypot(p.x-a.x,p.y-a.y);
 const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/den));
 return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}
