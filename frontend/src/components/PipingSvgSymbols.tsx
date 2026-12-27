// Physical-scale piping members paired with unified screen-space semantic SVG glyphs.
// Keeps pipe/reducer/equipment axes in world projection while fittings stay 16-22 CSS px on screen.
import {useId} from 'react';
import {type AuthorComponent,type AuthorProfile} from '../engineering/uxml/pipingAuthoring';
import {glyphKindForComponent,ScreenSpaceSymbol,type GlyphStatus} from './PipingGlyphs';
type ScreenPoint={x:number;y:number};
type Props={
 component:AuthorComponent;
 paths:ScreenPoint[][];
 color:string;
 isSelected:boolean;
 lod:boolean;
 invScale?:number;
 profile?:AuthorProfile;
 secondaryProfile?:AuthorProfile;
 pxPerMm:number;
 status?:GlyphStatus;
 advisoryLabel?:string;
 onSelect:(e:React.MouseEvent<SVGGElement>)=>void;
};
const unitVec=(a:ScreenPoint,b:ScreenPoint)=>{
 const dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);
 return l>1e-3?{dx:dx/l,dy:dy/l,len:l}:{dx:1,dy:0,len:0};
};
const perpVec=(u:{dx:number;dy:number})=>({px:-u.dy,py:u.dx});
const ptsStr=(pts:ScreenPoint[])=>pts.map(p=>`${p.x},${p.y}`).join(' ');
const halfOdPx=(odMm:number|undefined,pxPerMm:number)=>{
 if(odMm===undefined)return 2.5; // neutral schematic stroke; size remains unknown
 const raw=odMm*0.5*pxPerMm;
 return Math.max(2.5,Math.min(14,raw));
};
export function PipingComponentSvg({component:c,paths,color,isSelected,lod,invScale=1,profile,secondaryProfile,pxPerMm,status='declared',advisoryLabel,onSelect}:Props){
 const advisoryId=useId();
 if(!paths.length)return null;
 const mainPath=paths[0]!;
 const start=mainPath[0]!,end=mainPath[mainPath.length-1]!;
 const mid=mainPath.length===2?{x:(start.x+end.x)/2,y:(start.y+end.y)/2}:mainPath[Math.floor(mainPath.length/2)]!;
 const mainPts=ptsStr(mainPath);
 const u=unitVec(start,end),n=perpVec(u),hw=halfOdPx(profile?.odMm,pxPerMm);
 const secHw=halfOdPx(secondaryProfile?.odMm,pxPerMm);
 const kind=c.kind;
 const unknownSize=kind==='EQUIPMENT'?c.dimensions.diameterMm===undefined:profile?.odMm===undefined;
 const angleDeg=u.len>1e-3?Math.atan2(u.dy,u.dx)*180/Math.PI:0;

 const renderPhysicalSpan=()=>{
  if(kind==='EQUIPMENT'&&u.len>1){
   const rDia=unknownSize?10:Math.max(10,Math.min(55,c.dimensions.diameterMm!*0.5*pxPerMm));
   const p1a={x:start.x+n.px*rDia,y:start.y+n.py*rDia},p1b={x:start.x-n.px*rDia,y:start.y-n.py*rDia};
   const p2a={x:end.x+n.px*rDia,y:end.y+n.py*rDia},p2b={x:end.x-n.px*rDia,y:end.y-n.py*rDia};
   const dome=Math.max(6,rDia*0.55);
   const h1={x:start.x-u.dx*dome,y:start.y-u.dy*dome},h2={x:end.x+u.dx*dome,y:end.y+u.dy*dome};
   const d=`M ${p1a.x} ${p1a.y} L ${p2a.x} ${p2a.y} Q ${h2.x+n.px*rDia*0.4} ${h2.y+n.py*rDia*0.4} ${p2b.x} ${p2b.y} L ${p1b.x} ${p1b.y} Q ${h1.x-n.px*rDia*0.4} ${h1.y-n.py*rDia*0.4} ${p1a.x} ${p1a.y} Z`;
   return <g pointerEvents="none">
    <polyline points={mainPts} stroke="transparent" strokeWidth={1} fill="none"/>
    <path d={d} fill="rgba(56,189,248,0.12)" stroke={isSelected?'#fde047':'#38bdf8'} strokeWidth={isSelected?2.4:1.8} strokeDasharray={unknownSize?'4 4':undefined} vectorEffect="non-scaling-stroke"/>
    <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="#7dd3fc" strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>
   </g>;
  }
  if(kind==='PIPE'){
   const sw=Math.max(2,Math.min(7,hw*0.8));
   const insPx=profile?.insulationMm?Math.min(4,Math.max(1.5,profile.insulationMm*pxPerMm)):0;
   return <g pointerEvents="none">
    {isSelected&&<polyline points={mainPts} stroke="#fde047" strokeOpacity={0.65} strokeWidth={sw+5} fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>}
    {insPx>0&&<polyline points={mainPts} stroke="#94a3b8" strokeOpacity={0.32} strokeWidth={sw+insPx*2} fill="none" strokeLinecap="butt" vectorEffect="non-scaling-stroke"/>}
    <polyline points={mainPts} stroke={color} strokeWidth={sw} fill="none" vectorEffect="non-scaling-stroke"/>
    <polyline points={mainPts} stroke="#0b1724" strokeOpacity={0.45} strokeWidth={Math.max(1,sw*0.28)} strokeDasharray="6 4" fill="none" vectorEffect="non-scaling-stroke"/>
   </g>;
  }
  if(kind==='ELBOW'){
   const sw=Math.max(2.2,Math.min(7,hw*0.85));
   return <g pointerEvents="none">
    {isSelected&&<polyline points={mainPts} stroke="#fde047" strokeOpacity={0.65} strokeWidth={sw+5} fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>}
    <polyline points={mainPts} stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
   </g>;
  }
  if(kind==='REDUCER'||kind==='ECCENTRIC_REDUCER'){
   const h1=Math.max(4,hw),h2=Math.max(2.5,secHw),off=kind==='ECCENTRIC_REDUCER'?(h1-h2)*0.65:0;
   const p1={x:start.x+n.px*h1,y:start.y+n.py*h1},p2={x:end.x+n.px*(h2+off),y:end.y+n.py*(h2+off)},p3={x:end.x-n.px*(h2-off),y:end.y-n.py*(h2-off)},p4={x:start.x-n.px*h1,y:start.y-n.py*h1};
   return <g pointerEvents="none">
    <polyline points={mainPts} stroke="transparent" strokeWidth={1} fill="none"/>
    <polygon points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`} fill="#132b42" stroke={isSelected?'#fde047':color} strokeWidth={2} vectorEffect="non-scaling-stroke"/>
   </g>;
  }
  return <g pointerEvents="none">
   {paths.map((pth,i)=><polyline key={i} points={ptsStr(pth)} stroke={isSelected?'#fde047':color} strokeWidth={2} strokeDasharray={kind==='OLET'?'6 3':kind==='RIGID'?'8 3':undefined} fill="none" vectorEffect="non-scaling-stroke"/>)}
  </g>;
 };

 const glyphKind=glyphKindForComponent(c.kind,{elbowRepresentation:c.elbowRepresentation,subtype:c.catalogue?.subtype});
 const upright=c.kind==='EQUIPMENT'||c.kind==='ELBOW';

 return <g data-author-entity-wrap={c.id} data-method-advisory={advisoryLabel?'warning':undefined} data-render-mode={lod?'simplified':'full'} className={isSelected?'cfdei-comp-selected':''}>
  <g role="button" tabIndex={0} aria-label={'Drawn component '+c.id+' '+c.kind+(unknownSize?' (size unknown; schematic)':'')} data-author-entity
   className="cfdei-entity-focus-target" aria-describedby={advisoryLabel?advisoryId:undefined}
   onClick={onSelect} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(e as unknown as React.MouseEvent<SVGGElement>);}}}>
   {advisoryLabel&&<desc id={advisoryId}>Model advisory: {advisoryLabel}</desc>}
   {advisoryLabel&&<g pointerEvents="none" data-method-warning="true" transform={`translate(${mid.x},${mid.y}) scale(${invScale})`}><circle cx="9" cy="-9" r="6" fill="#27354b" stroke="#fbbf24" strokeWidth="1.2"/><text x="9" y="-6" fill="#fbbf24" textAnchor="middle" fontSize="9">!</text><title>Model advisory: {advisoryLabel}</title></g>}
   <polyline points={mainPts} stroke="transparent" strokeWidth={24} fill="none" vectorEffect="non-scaling-stroke"/>
   {lod
    ?paths.map((pth,i)=><polyline key={i} points={ptsStr(pth)} stroke={isSelected?'#fde047':color} strokeWidth={c.kind==='PIPE'?2.5:3.5} strokeDasharray={c.kind==='OLET'?'6 3':c.kind==='RIGID'?'8 3':undefined} fill="none" vectorEffect="non-scaling-stroke"/>)
    :renderPhysicalSpan()}
   {!lod&&c.kind!=='PIPE'&&<ScreenSpaceSymbol
    x={mid.x} y={mid.y} invScale={invScale} kind={glyphKind} color={color}
    angleDeg={upright?0:angleDeg} selected={isSelected} status={status}
    role="presentation" tabIndex={-1}
   />}
  </g>
 </g>;
}
