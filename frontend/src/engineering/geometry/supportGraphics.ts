// P3 renderer-independent graphic intermediate representation. Geometry
// contact/audit and display offsets are distinct; no boundary-condition DTO
// is produced or consumed here.
import {type PointMm,type GeometryDraft,unit,dot,cross,norm,sub,plus,scale} from "../uxml/model.ts";
import {type SourceSupportRow,type SupportFamily,sourceSupportRows,WORLD_UP} from "./supportMapping.ts";
export type ViewMode="Plan"|"Elevation"|"Isometric";
export type SupportFrame={tangent:PointMm;worldUp:PointMm;visualVertical:boolean;lateralH:PointMm;lateralV:PointMm;horizontal:[PointMm,PointMm]};
export type ArrowGraphic={kind:"arrow";role:string;direction:PointMm;physicalTipMm?:PointMm;nominalTipMm:PointMm;displayTipMm:PointMm;displayBaseMm:PointMm;axialContact:boolean;pipeParallel:boolean;laneOffsetMm:PointMm;laneDistMm:number};
export type CoilGraphic={kind:"coil";role:string;centerMm:PointMm;axis:PointMm;crossAxis:PointMm;nominalContactMm:PointMm;physicalContactMm?:PointMm;bracketEndMm:PointMm;lengthMm:number;radiusMm:number;warning:boolean};
export type AxisGraphic={kind:"axis-cue";direction:PointMm;startMm:PointMm;endMm:PointMm};
export type WarningGraphic={kind:"warning";pointMm:PointMm;reason:string};
export type Primitive=ArrowGraphic|CoilGraphic|AxisGraphic|WarningGraphic;
export type SupportGraphic={schema:"CFDEI-support-graphic/1";row:SourceSupportRow;frame?:SupportFrame;family:SupportFamily;pointMm:PointMm;odMm?:number;gapDisplayMm:number;rawTenXGapMm:number;visualGapSeparationMm:number;primitives:Primitive[];warning:boolean;label:string};
export const SUPPORT_COLORS:Record<SupportFamily,string>={REST:"#f8c34a",HOLDDOWN:"#f05ab9",GUIDE:"#18d5c0",ANCHOR:"#f2a93b",LINE_STOP:"#f2a93b",LIMIT_STOP:"#fb923c",SPRING_CAN:"#d273ff",SPRING_HANGER:"#d273ff",AXIS_SIGNED:"#f2a93b",AXIS_BILATERAL:"#60a5fa",SINGLE_AXIS_WARNING:"#ff8c73",UNKNOWN:"#ff8c73"};
const zero:PointMm={x:0,y:0,z:0},neg=(v:PointMm)=>scale(v,-1),clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const absdot=(a:PointMm,b:PointMm)=>Math.abs(dot(a,b));
/** Kit visual threshold, not the UXML directional resolution threshold. */
export function deriveGraphicFrame(tangent:PointMm,worldUp:PointMm):SupportFrame{
 const t=unit(tangent),up=unit(worldUp);
 const seed=absdot({x:1,y:0,z:0},up)<.9?{x:1,y:0,z:0}:{x:0,y:1,z:0};
 const h1=unit(sub(seed,scale(up,dot(seed,up)))),h2=unit(cross(up,h1));
 const vertical=absdot(t,up)>.92;
 const lateralH=vertical?h1:unit(cross(t,up)),baseV=vertical?h2:unit(cross(lateralH,t));
 const lateralV=!vertical&&dot(baseV,up)<0?neg(baseV):baseV;
 return {tangent:t,worldUp:up,visualVertical:vertical,lateralH,lateralV,horizontal:[h1,h2]};
}
// Physical contact is station plus the stated per-side clearance. The positive
// 10× clamp and the lane affect visual positions ONLY.
export function compileSupportGraphic(row:SourceSupportRow,worldUp:PointMm=WORLD_UP,slotIndex=0,occupied:PointMm[]=[]):SupportGraphic{
 const family=row.family,pointMm=row.host?.pointMm??row.pointMm,up=unit(worldUp),gap=row.gap.mm??0;
 const label=row.supportId+(row.rowIndex?"+"+row.rowIndex:"")+" "+row.sourceKind;
 const out:SupportGraphic={schema:"CFDEI-support-graphic/1",row,pointMm,family,gapDisplayMm:gap,rawTenXGapMm:gap*10,visualGapSeparationMm:0,primitives:[],warning:row.warnings.length>0,label};
 if(!row.host){out.primitives.push({kind:"warning",pointMm,reason:row.hostReason??"Unresolved geometric host"});out.warning=true;return out;}
 const host=row.host,od=host.odMm,frame=deriveGraphicFrame(host.tangent,up);out.frame=frame;out.odMm=od;
 out.visualGapSeparationMm=gap>0?clamp(gap*10,.25*od,2*od):0;
 const rad=od/2,len=Math.max(od*1.2,80),headRadius=Math.max(od*.08,8)*1.45;
 const laneDirections=[neg(frame.lateralV),frame.lateralH,neg(frame.lateralH),frame.lateralV,plus(frame.lateralH,frame.lateralV),sub(frame.lateralH,frame.lateralV),neg(plus(frame.lateralH,frame.lateralV)),neg(sub(frame.lateralH,frame.lateralV))].flatMap(v=>{
  const orthogonal=sub(v,scale(frame.tangent,dot(v,frame.tangent)));return norm(orthogonal)>1e-6?[unit(orthogonal)]:[];
 });
 const available=laneDirections.filter(v=>!occupied.some(x=>dot(x,v)>.85)),pool=available.length?available:laneDirections;
 const lane=pool[slotIndex%pool.length],laneDist=Math.max(od*2/3,rad+headRadius*1.2);
 function arrow(role:string,reaction:PointMm,axial=false,scaleLength=1){
   const dir=unit(reaction);
   const physical=row.gap.mm===undefined?undefined:plus(pointMm,scale(dir,-(axial?row.gap.mm:rad+row.gap.mm)));
   const nominal=plus(pointMm,scale(dir,-(axial?0:rad+gap)));
   const preLane=plus(pointMm,scale(dir,-(axial?out.visualGapSeparationMm/2:rad+gap)));
   const parallel=absdot(dir,frame.tangent)>.85,offset=parallel?scale(lane,laneDist):zero;
   const displayTip=plus(preLane,offset);
   out.primitives.push({kind:"arrow",role,direction:dir,physicalTipMm:physical,nominalTipMm:nominal,displayTipMm:displayTip,displayBaseMm:sub(displayTip,scale(dir,len*scaleLength)),axialContact:axial,pipeParallel:parallel,laneOffsetMm:offset,laneDistMm:parallel?laneDist:0});
 }
 const pair=(role:string,v:PointMm,axial=false,scaleLength=1)=>{arrow(role+"_PLUS",v,axial,scaleLength);arrow(role+"_MINUS",neg(v),axial,scaleLength);};
 function warn(reason:string){out.primitives.push({kind:"warning",pointMm,reason});out.warning=true;}
 if(family==="REST"&&row.sourceDirectionQualified&&row.unilateral===true)arrow("REST_UP",up);
 else if(family==="REST"&&row.sourceDirectionQualified)warn("Bilateral REST conflicts with the single upward REST graphic; review the source restraint");
 else if(family==="HOLDDOWN"&&row.sourceDirectionQualified)pair("HOLDDOWN",up);
 else if(family==="GUIDE"&&row.sourceDirectionQualified){
  if(row.sourceAxisCandidates.length===1)pair("GUIDE_1",row.sourceAxisCandidates[0]);
  else {const half=Math.max(od*1.15,110);for(const v of row.sourceAxisCandidates)out.primitives.push({kind:"axis-cue",direction:v,startMm:sub(pointMm,scale(v,half)),endMm:plus(pointMm,scale(v,half))});warn("Choose one source guide direction; alternatives are not simultaneous constraints");}
 }
 else if((family==="LINE_STOP"||family==="LIMIT_STOP")&&row.sourceDirectionQualified){
  if(row.unilateral===true&&row.reactionDirections.length===1)arrow(family+"_SIGNED_REACTION",row.reactionDirections[0],true);
  else if(row.unilateral===false)pair(family,frame.tangent,true);
  else warn("Unresolved axial sign; do not guess");
 }else if(family==="ANCHOR"&&row.sourceDirectionQualified){
  pair("ANCHOR_AXIAL",frame.tangent,true);(frame.visualVertical?frame.horizontal:[frame.lateralH,frame.lateralV]).forEach((v,i)=>pair("ANCHOR_RADIAL_"+(i+1),v,false,.85));
 }else if(family==="AXIS_SIGNED"&&row.sourceDirectionQualified&&row.reactionDirections.length===1){
  const v=row.reactionDirections[0];arrow("SIGNED_REACTION",v,absdot(v,frame.tangent)>.85);
 }else if(family==="AXIS_BILATERAL"&&row.sourceDirectionQualified&&row.sourceAxisCandidates.length===1){const v=row.sourceAxisCandidates[0];pair("DECLARED_BILATERAL",v,absdot(v,frame.tangent)>.85);}
 else if((family==="SPRING_CAN"||family==="SPRING_HANGER")&&row.sourceDirectionQualified){
   const outward=frame.visualVertical?frame.lateralH:scale(up,family==="SPRING_HANGER"?1:-1);
   const nominal=plus(pointMm,scale(outward,rad+gap)),length=Math.max(od*.72,len*.68),radius=Math.max(od*.24,24),center=plus(nominal,scale(outward,frame.visualVertical?Math.max(od*.48,42):len*.55));
   const crossAxis=frame.visualVertical?unit(cross(up,outward)):frame.lateralH;
   const bracketEnd=frame.visualVertical?center:sub(center,scale(outward,length/2));
   out.primitives.push({kind:"coil",role:family+(frame.visualVertical?"_OUTBOARD":""),centerMm:center,axis:up,crossAxis,nominalContactMm:nominal,physicalContactMm:row.gap.mm!==undefined?nominal:undefined,bracketEndMm:bracketEnd,lengthMm:length,radiusMm:radius,warning:row.warnings.length>0});
 }else if(family==="SINGLE_AXIS_WARNING"){
   const m=(row.rawAxis??"").match(/^([XYZ])$/),axis=m?({X:{x:1,y:0,z:0},Y:{x:0,y:1,z:0},Z:up})[m[1] as "X"|"Y"|"Z"]:undefined;
   if(axis)out.primitives.push({kind:"axis-cue",direction:axis,startMm:sub(pointMm,scale(axis,Math.max(od*1.15,110))),endMm:plus(pointMm,scale(axis,Math.max(od*1.15,110)))});
   warn("Unsigned axis; no plus/minus guessed");
 }else warn(row.sourceDirectionReason||"Unknown support");
 return out;
}
/** Co-located support rows share an independent visual allocation. Stable sort
 * by identity guarantees a deterministic axial lane without changing host. */
export function compileDraftSupportGraphics(draft:GeometryDraft):SupportGraphic[]{
 const rows=draft.supports.slice(0,5000).flatMap(s=>sourceSupportRows(draft,s)),groups=new Map<string,SourceSupportRow[]>();
 const key=(p:PointMm)=>[p.x,p.y,p.z].map(x=>Math.round(x*1e4)).join(":"); // drawing-only clustering
 for(const row of rows){const k=key(row.pointMm);const g=groups.get(k);if(g)g.push(row);else groups.set(k,[row]);}
 const result:SupportGraphic[]=[];
 for(const group of groups.values()){
   const occupied:PointMm[]=[];
   const sorted=[...group].sort((a,b)=>a.rowId.localeCompare(b.rowId));
   // Radial directions first so axial lanes avoid existing co-located rests/guides.
   for(const r of sorted){if(!r.host)continue;const trial=compileSupportGraphic(r);for(const p of trial.primitives){if(p.kind==="arrow"&&!p.pipeParallel)occupied.push(neg(p.direction));if(p.kind==="coil"){const v=sub(p.centerMm,r.pointMm);if(norm(v)>1e-9)occupied.push(unit(v));}}}
   sorted.forEach((r,i)=>{const graphic=compileSupportGraphic(r,WORLD_UP,i,occupied);for(const p of graphic.primitives)if(p.kind==="arrow"&&p.pipeParallel&&p.laneDistMm>0)occupied.push(unit(p.laneOffsetMm));result.push(graphic);});
 }
 return result;
}
export const projectPoint=(p:PointMm,mode:ViewMode):[number,number]=>mode==="Plan"?[p.x,-p.y]:mode==="Elevation"?[p.x,-p.z]:[(p.x-p.y)*Math.sqrt(3)/2,(p.x+p.y)*.5-p.z];
/** Positive depth points toward viewer. Same authoring basis for all views. */
export const viewToward=(mode:ViewMode):PointMm=>mode==="Plan"?{x:0,y:0,z:1}:mode==="Elevation"?{x:0,y:-1,z:0}:unit({x:1,y:1,z:1});
export type ScreenPoint={x:number;y:number};
export type ScreenArrow={tip:ScreenPoint;base:ScreenPoint;endOn:"toward"|"away"|null;screenLane:boolean};
export function projectArrow(p:ArrowGraphic,mode:ViewMode,xy:(v:PointMm)=>ScreenPoint,center:PointMm,odMm:number,pxPerMm:number):ScreenArrow{
 let tip=xy(p.displayTipMm),base=xy(p.displayBaseMm);const depth=dot(p.direction,viewToward(mode)),d=projectPoint(p.direction,mode),n=Math.hypot(...d);
 const endOn=Math.abs(depth)>.88||n<1e-9?(depth>=0?"toward":"away"):null;
 let screenLane=false;
 if(p.pipeParallel&&!endOn&&n>1e-9){
  const anchor=xy(center),perp={x:-d[1]/n,y:d[0]/n},amount=Math.abs((tip.x-anchor.x)*perp.x+(tip.y-anchor.y)*perp.y);
  // The kit's collapse test is in world units; add a pixel floor for desktop schematic legibility.
  if(amount<Math.max(.35*odMm*pxPerMm,5)){const lane=Math.max(odMm*2/3*pxPerMm,10);tip={x:tip.x+perp.x*lane,y:tip.y+perp.y*lane};base={x:base.x+perp.x*lane,y:base.y+perp.y*lane};screenLane=true;}
 }
 if(!endOn){const dx=tip.x-base.x,dy=tip.y-base.y,L=Math.hypot(dx,dy);if(L<14){const u={x:d[0]/n,y:d[1]/n};base={x:tip.x-u.x*14,y:tip.y-u.y*14};}}
 return {tip,base,endOn,screenLane};
}
