// Display-only bridge for the owner-supplied SupportGraphicMappingProtocol.v1.
// It never modifies the input support rows, engineering gaps, hosts or coordinates.
import {orthographic,type Orientation,type XYZ} from '../../workspace/engineeringViewport.ts';
import {compileSupportGraphicIR,type SupportGraphicIR} from './supports.js';
import {renderGraphicIrToSvg} from './svg-adapter.js';

export type GraphicSupportRow={kind:string;gapMm?:number|null;unilateral?:boolean;orientation?:{direction:string|null;frame?:string;vector?:XYZ};springRateNPerMm?:number|null;travelMm?:number|null;coldLoadN?:number|null;explicitSignedDirection?:XYZ;explicitBilateralDirection?:XYZ;uncertainDirection?:boolean;sourceGuideAxes?:readonly XYZ[]};
export type SupportGraphicInput={rows:readonly GraphicSupportRow[];start:XYZ;end:XYZ;odMm?:number;orientation:Orientation;yaw?:number;pitch?:number};
export type SupportGraphicResult={svgInner:string;scale:number;warnings:string[];irs:SupportGraphicIR[];hostAxis:{x:number;y:number;endOn:boolean}};
const values=(p:XYZ)=>[p.x,p.y,p.z];
const valid=(p:XYZ)=>values(p).every(Number.isFinite);
const norm=(v:number[])=>Math.hypot(...v);
const cross=(a:number[],b:number[])=>[a[1]!*b[2]!-a[2]!*b[1]!,a[2]!*b[0]!-a[0]!*b[2]!,a[0]!*b[1]!-a[1]!*b[0]!];
function viewProjection(orientation:Orientation,yaw?:number,pitch?:number){
 const axes=[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}].map(p=>orthographic(p,orientation,yaw,pitch));
 const right=axes.map(p=>p.x),up=axes.map(p=>-p.y);
 return {name:orientation,right,up,forward:cross(right,up)};
}
// Same 1° source convention as supportMapping.axisDirection, not the
// owner protocol's separate visual-vertical threshold.
function authorGuideAxes(row:GraphicSupportRow,tangent:number[]):number[][]|undefined{
 const axis=row.orientation?.direction?.toUpperCase();
 if(!row.orientation)return undefined; // generic schematic controls only
 if(row.orientation.frame!=='PIPE'||row.unilateral!==false||!['LATERAL','LATERAL_2'].includes(axis??''))return [];
 const t=tangent.map(v=>v/norm(tangent)),h=cross([0,0,1],t);
 if(norm(h)<Math.sin(Math.PI/180))return axis==='LATERAL'?[[1,0,0],[0,1,0]]:[];
 const v=axis==='LATERAL_2'?cross(t,h):h;
 return [v.map(x=>x/norm(v))];
}
function explicitDirection(r:GraphicSupportRow,tangent:number[]):number[]|undefined{
 if(r.unilateral!==true)return undefined;
 const d=r.orientation?.direction?.toUpperCase()??'';
 if(r.explicitSignedDirection&&valid(r.explicitSignedDirection)&&norm(values(r.explicitSignedDirection))>1e-9)return values(r.explicitSignedDirection);
 // CFDEI stores a signed source reaction; protocol signed vectors describe
 // blocked motion, which is the opposite direction. Explicit adapter vectors
 // above are already qualified blocked-motion directions.
 if(r.orientation?.frame==='PIPE'&&(d==='AXIAL+'||d==='AXIAL-'))return tangent.map(v=>v*(d.endsWith('-')?1:-1));
 const m=d.match(/^([XYZ])([+-])$/);if(m&&r.orientation?.frame==='GLOBAL'){const axis=['X','Y','Z'].indexOf(m[1]!);return [0,1,2].map(i=>i===axis?(m[2]==='-'?1:-1):0)}
 if(r.orientation?.frame==='GLOBAL'&&d==='CUSTOM'&&r.orientation.vector&&valid(r.orientation.vector)&&norm(values(r.orientation.vector))>1e-9)return values(r.orientation.vector).map(v=>-v);
 return undefined;
}
/** Returns null when a unique real host tangent and OD are not available. */
export function compileCfdeiSupportGraphic(input:SupportGraphicInput):SupportGraphicResult|null{
 if(!valid(input.start)||!valid(input.end)||!Number.isFinite(input.odMm)||!input.odMm||input.odMm<=0||!input.rows.length)return null;
 const tangent=values(input.end).map((v,i)=>v-values(input.start)[i]!);if(norm(tangent)<1e-9)return null;
 const warnings:string[]=[],irs:SupportGraphicIR[]=[];
 for(const [i,row] of input.rows.entries()){
  const kind=row.kind.toUpperCase().replace(/[\s_-]+/g,'');
  const signed=explicitDirection(row,tangent);
  const guideAxes=kind==='GUIDE'?(row.sourceGuideAxes!==undefined?row.sourceGuideAxes.map(values):authorGuideAxes(row,tangent)):undefined;
  const bilateral=row.unilateral===false&&row.explicitBilateralDirection&&valid(row.explicitBilateralDirection)&&norm(values(row.explicitBilateralDirection))>1e-9?values(row.explicitBilateralDirection):undefined;
  const generic=kind==='RESTRAINT'||kind==='SINGLEAXIS'||kind==='AXISRESTRAINT';
  const axis=row.orientation?.direction?.toUpperCase()??'';
  const globalAxis=row.orientation?.frame==='GLOBAL'&&/^[XYZ][+-]?$/.test(axis)?axis.slice(-1)==='+'||axis.slice(-1)==='-'?axis.slice(-1)+axis[0]:axis:'';
  const isSpring=kind.includes('SPRING');
  const springResolved=isSpring&&typeof row.springRateNPerMm==='number'&&Number.isFinite(row.springRateNPerMm)&&row.springRateNPerMm>0&&[row.travelMm,row.coldLoadN].every(v=>typeof v==='number'&&Number.isFinite(v));
  if(row.gapMm===null||row.gapMm===undefined||!Number.isFinite(row.gapMm)||row.gapMm<0)warnings.push('Source gap is unknown; symbol contact is schematic');
  if(row.uncertainDirection||(kind==='REST'&&row.unilateral===false)||(/[+-]$/.test(axis)&&row.unilateral!==true&&(generic||kind==='LINESTOP'||kind==='LIMITSTOP'))||(row.unilateral===true&&!signed&&['LINESTOP','LIMITSTOP','GUIDE'].includes(kind))||(generic&&!signed&&!bilateral&&!globalAxis)){warnings.push('Source restraint direction is unresolved or unsupported by this graphic');continue}
  if(isSpring&&!springResolved)warnings.push('Spring rate, travel or cold load is missing or unqualified');
  const family=kind==='SPRINGHANGER'?'SPRING_HANGER':kind==='SPRING'?'SPRING_CAN':generic?'SINGLE_AXIS':kind;
  const ir=compileSupportGraphicIR({family,...(globalAxis?{axis:globalAxis}:{}),...(signed?{explicitSignedDirection:signed}:{}),...(bilateral?{explicitBilateralDirection:bilateral}:{}),...(typeof row.gapMm==='number'&&Number.isFinite(row.gapMm)&&row.gapMm>=0?{gapMm:row.gapMm}:{}),springResolved,...(guideAxes!==undefined?{sourceGuideAxes:guideAxes}:{})},{point:[0,0,0],tangent,worldUp:[0,0,1],odMm:input.odMm,slotIndex:i});
  if(kind==='GUIDE'&&guideAxes!==undefined&&guideAxes.length!==1)warnings.push('Source guide direction requires review; dashed alternatives are not simultaneous constraints');
  if(ir.resolutionState!=='RESOLVED')warnings.push(`Support ${row.kind}: ${ir.resolutionState.replace(/_/g,' ').toLowerCase()}`);
  irs.push(ir);
 }
 const proj=orthographic({x:tangent[0]!,y:tangent[1]!,z:tangent[2]!},input.orientation,input.yaw,input.pitch),projectedLength=Math.hypot(proj.x,proj.y),ratio=Math.min(1,projectedLength/norm(tangent));
 const hostAxis={x:projectedLength?proj.x/projectedLength:0,y:projectedLength?proj.y/projectedLength:0,endOn:Math.sqrt(Math.max(0,1-ratio*ratio))>.88||ratio<.15};
 if(!irs.length)return {svgInner:'',scale:1,warnings:[...new Set(warnings)],irs,hostAxis};
 // Determine actual display scale before applying screen-pixel legibility
 // floors. Recompute bounds after expanding arrowheads; physical IR remains
 // unchanged and all glyph dimensions stay fixed when the viewport zooms.
 let svg='',scale=0;
 for(let pass=0;pass<3;pass++){
  svg=renderGraphicIrToSvg(irs,{view:viewProjection(input.orientation,input.yaw,input.pitch),paddingPx:8,minSizeMm:1,minStrokePx:scale?1.3/scale:1,minArrowHeadRadiusMm:scale?3/scale:0});
  const m=svg.match(/viewBox="([\d.eE+\-]+) ([\d.eE+\-]+) ([\d.eE+\-]+) ([\d.eE+\-]+)"/);if(!m)return null;
  const [x,y,w,h]=m.slice(1).map(Number),extent=Math.max(Math.abs(x!),Math.abs(y!),Math.abs(x!+w!),Math.abs(y!+h!),1);scale=12/extent;
 }
 const a=svg.indexOf('<g '),b=svg.lastIndexOf('</g>');
 if(a<0||b<a)return null;
 return {svgInner:svg.slice(a,b+4),scale,warnings:[...new Set(warnings)],irs,hostAxis};
}
