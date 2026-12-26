import {specialtyKinds,type AuthorComponent,type AuthorProfile} from '../engineering/uxml/pipingAuthoring';
type ScreenPoint={x:number;y:number};
type Props={
 component:AuthorComponent;
 paths:ScreenPoint[][];
 color:string;
 isSelected:boolean;
 showLabels:boolean;
 lod:boolean;
 profile?:AuthorProfile;
 secondaryProfile?:AuthorProfile;
 pxPerMm:number;
 onSelect:(e:React.MouseEvent<SVGGElement>)=>void;
};
const unitVec=(a:ScreenPoint,b:ScreenPoint)=>{
 const dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);
 return l>1e-3?{dx:dx/l,dy:dy/l,len:l}:{dx:1,dy:0,len:0};
};
const perpVec=(u:{dx:number;dy:number})=>({px:-u.dy,py:u.dx});
const ptsStr=(pts:ScreenPoint[])=>pts.map(p=>`${p.x},${p.y}`).join(' ');
const halfOdPx=(odMm:number|undefined,pxPerMm:number)=>{
 const raw=(odMm??168)*0.5*pxPerMm;
 return Math.max(2.5,Math.min(14,raw));
};
export function PipingComponentSvg({component:c,paths,color,isSelected,showLabels,lod,profile,secondaryProfile,pxPerMm,onSelect}:Props){
 if(!paths.length)return null;
 const mainPath=paths[0]!;
 const start=mainPath[0]!,end=mainPath[mainPath.length-1]!,mid=mainPath.length===2?{x:(start.x+end.x)/2,y:(start.y+end.y)/2}:mainPath[Math.floor(mainPath.length/2)]!;
 const mainPts=ptsStr(mainPath);
 const u=unitVec(start,end),n=perpVec(u),hw=halfOdPx(profile?.odMm,pxPerMm);
 const secHw=halfOdPx(secondaryProfile?.odMm??profile?.odMm,pxPerMm);
 const kind=c.kind;

 const renderDetailed=()=>{
  if(kind==='EQUIPMENT'&&u.len>1){
   const rDia=Math.max(10,Math.min(55,(c.dimensions.diameterMm??1000)*0.5*pxPerMm));
   const p1a={x:start.x+n.px*rDia,y:start.y+n.py*rDia},p1b={x:start.x-n.px*rDia,y:start.y-n.py*rDia};
   const p2a={x:end.x+n.px*rDia,y:end.y+n.py*rDia},p2b={x:end.x-n.px*rDia,y:end.y-n.py*rDia};
   const dome=Math.max(6,rDia*0.55);
   const h1={x:start.x-u.dx*dome,y:start.y-u.dy*dome},h2={x:end.x+u.dx*dome,y:end.y+u.dy*dome};
   const d=`M ${p1a.x} ${p1a.y} L ${p2a.x} ${p2a.y} Q ${h2.x+n.px*rDia*0.4} ${h2.y+n.py*rDia*0.4} ${p2b.x} ${p2b.y} L ${p1b.x} ${p1b.y} Q ${h1.x-n.px*rDia*0.4} ${h1.y-n.py*rDia*0.4} ${p1a.x} ${p1a.y} Z`;
   return <g>
    <path d={d} fill="rgba(56,189,248,0.12)" stroke="#38bdf8" strokeWidth={isSelected?2.8:2}/>
    <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="#7dd3fc" strokeWidth={1} strokeDasharray="4 4"/>
    <text x={mid.x} y={mid.y+4} fontSize="11" fontWeight="bold" textAnchor="middle" fill="#e0f2fe">{c.equipmentMeta?.tag??c.id}</text>
   </g>;
  }
  if(kind==='PIPE'){
   const insPx=profile?.insulationMm?Math.min(6,Math.max(1.5,profile.insulationMm*pxPerMm)):0;
   const sw=Math.max(2,Math.min(9,hw*0.9));
   return <g>
    {insPx>0&&<polyline points={mainPts} stroke="#94a3b8" strokeOpacity=".35" strokeWidth={sw+insPx*2} fill="none" strokeLinecap="butt"/>}
    <polyline points={mainPts} stroke={color} strokeWidth={sw} fill="none"/>
    <polyline points={mainPts} stroke="#0b1724" strokeOpacity=".45" strokeWidth={Math.max(1,sw*0.28)} strokeDasharray="6 4" fill="none"/>
   </g>;
  }
  if(kind==='ELBOW'){
   const sw=Math.max(2.5,Math.min(9,hw*0.95));
   return <g>
    <polyline points={mainPts} stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    {c.elbowRepresentation==='true-arc'&&<circle cx={mid.x} cy={mid.y} r="3" fill="#fde047"/>}
   </g>;
  }
  if(kind==='VALVE'){
   const vSpan=Math.max(6,Math.min(18,u.len*0.45)),vH=Math.max(6,hw*1.35);
   const a1={x:mid.x-u.dx*vSpan+n.px*vH,y:mid.y-u.dy*vSpan+n.py*vH};
   const a2={x:mid.x-u.dx*vSpan-n.px*vH,y:mid.y-u.dy*vSpan-n.py*vH};
   const b1={x:mid.x+u.dx*vSpan+n.px*vH,y:mid.y+u.dy*vSpan+n.py*vH};
   const b2={x:mid.x+u.dx*vSpan-n.px*vH,y:mid.y+u.dy*vSpan-n.py*vH};
   const stemTop={x:mid.x-n.px*(vH+9),y:mid.y-n.py*(vH+9)};
   const isBfly=(c.catalogue?.subtype??'').includes('BUTTERFLY');
   const isControl=(c.catalogue?.subtype??'').includes('CONTROL');
   return <g>
    <polyline points={mainPts} stroke={color} strokeWidth="2.5" fill="none"/>
    <polygon points={`${a1.x},${a1.y} ${a2.x},${a2.y} ${b1.x},${b1.y} ${b2.x},${b2.y}`} fill="#0f2336" stroke={color} strokeWidth="2"/>
    <line x1={mid.x} y1={mid.y} x2={stemTop.x} y2={stemTop.y} stroke={color} strokeWidth="2"/>
    {isBfly?<circle cx={mid.x} cy={mid.y} r={Math.max(3,vH*0.45)} fill={color}/>:null}
    {isControl?<path d={`M ${stemTop.x-u.dx*8} ${stemTop.y-u.dy*8} Q ${stemTop.x-n.px*7} ${stemTop.y-n.py*7} ${stemTop.x+u.dx*8} ${stemTop.y+u.dy*8} Z`} fill={color}/>:<line x1={stemTop.x-u.dx*7} y1={stemTop.y-u.dy*7} x2={stemTop.x+u.dx*7} y2={stemTop.y+u.dy*7} stroke={color} strokeWidth="2.5"/>}
   </g>;
  }
  if(kind==='FLANGE'||kind==='BLIND_FLANGE'||kind==='GASKET'||kind==='LINE_BLANK'){
   const fH=Math.max(7,hw*1.65);
   const tick1a={x:start.x+n.px*fH,y:start.y+n.py*fH},tick1b={x:start.x-n.px*fH,y:start.y-n.py*fH};
   const tick2a={x:end.x+n.px*fH,y:end.y+n.py*fH},tick2b={x:end.x-n.px*fH,y:end.y-n.py*fH};
   if(kind==='GASKET')return <g><polyline points={mainPts} stroke={color} strokeWidth="2" fill="none"/><line x1={mid.x+n.px*fH*0.9} y1={mid.y+n.py*fH*0.9} x2={mid.x-n.px*fH*0.9} y2={mid.y-n.py*fH*0.9} stroke="#34d399" strokeWidth="3"/></g>;
   if(kind==='LINE_BLANK')return <g>
    <polyline points={mainPts} stroke={color} strokeWidth="2.5" fill="none"/>
    <circle cx={mid.x+n.px*6} cy={mid.y+n.py*6} r="4.5" fill="none" stroke="#c4b5fd" strokeWidth="2"/>
    <circle cx={mid.x-n.px*6} cy={mid.y-n.py*6} r="4.5" fill="#c4b5fd" stroke="#c4b5fd" strokeWidth="1.5"/>
   </g>;
   return <g>
    <polyline points={mainPts} stroke={color} strokeWidth={Math.max(2.5,hw*0.8)} fill="none"/>
    <line x1={tick1a.x} y1={tick1a.y} x2={tick1b.x} y2={tick1b.y} stroke={color} strokeWidth="2.6"/>
    <line x1={tick2a.x} y1={tick2a.y} x2={tick2b.x} y2={tick2b.y} stroke={kind==='BLIND_FLANGE'?'#f87171':color} strokeWidth={kind==='BLIND_FLANGE'?'3.5':'2.2'}/>
   </g>;
  }
  if(kind==='REDUCER'||kind==='ECCENTRIC_REDUCER'){
   const h1=Math.max(4,hw),h2=Math.max(2.5,secHw);
   const off=kind==='ECCENTRIC_REDUCER'?(h1-h2)*0.65:0;
   const p1={x:start.x+n.px*h1,y:start.y+n.py*h1},p2={x:end.x+n.px*(h2+off),y:end.y+n.py*(h2+off)},p3={x:end.x-n.px*(h2-off),y:end.y-n.py*(h2-off)},p4={x:start.x-n.px*h1,y:start.y-n.py*h1};
   return <g>
    <polyline points={mainPts} stroke="transparent" strokeWidth="1" fill="none"/>
    <polygon points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`} fill="#132b42" stroke={color} strokeWidth="2.2"/>
   </g>;
  }
  if(kind==='CAP'){
   const rH=Math.max(4,hw);
   const c1={x:start.x+n.px*rH,y:start.y+n.py*rH},c2={x:start.x-n.px*rH,y:start.y-n.py*rH};
   return <g>
    <polyline points={mainPts} stroke="transparent" strokeWidth="1" fill="none"/>
    <path d={`M ${c1.x} ${c1.y} Q ${end.x+n.px*rH*0.5} ${end.y+n.py*rH*0.5} ${end.x} ${end.y} Q ${end.x-n.px*rH*0.5} ${end.y-n.py*rH*0.5} ${c2.x} ${c2.y} Z`} fill="#1e3a5f" stroke={color} strokeWidth="2.2"/>
   </g>;
  }
  if(kind==='NOZZLE'){
   const fH=Math.max(6,hw*1.4);
   return <g>
    <polyline points={mainPts} stroke="#38bdf8" strokeWidth={Math.max(3,hw*0.85)} fill="none"/>
    <line x1={start.x+n.px*fH} y1={start.y+n.py*fH} x2={start.x-n.px*fH} y2={start.y-n.py*fH} stroke="#fde047" strokeWidth="2.5"/>
   </g>;
  }
  return <g>
   {paths.map((pth,i)=><polyline key={i} points={ptsStr(pth)} stroke={color} strokeWidth={Math.max(3,hw*0.95)} strokeDasharray={kind==='OLET'?'6 3':kind==='EXPANSION_JOINT'?'3 2':kind==='RIGID'?'8 3':undefined} fill="none"/>)}
   <circle cx={mid.x} cy={mid.y} r="4" fill="#10263a" stroke={color} strokeWidth="2"/>
  </g>;
 };

 return <g role="button" tabIndex={0} aria-label={'Drawn component '+c.id+' '+c.kind} data-author-entity onClick={onSelect} onKeyDown={e=>{if(e.key==='Enter')onSelect(e as unknown as React.MouseEvent<SVGGElement>)}}>
  <polyline points={mainPts} stroke="transparent" strokeWidth="18" fill="none"/>
  {lod
   ?paths.map((pth,i)=><polyline key={i} points={ptsStr(pth)} stroke={color} strokeWidth={c.kind==='PIPE'?3:4} strokeDasharray={c.kind==='OLET'?'6 3':c.kind==='RIGID'?'8 3':undefined} fill="none"/>)
   :renderDetailed()}
  {!lod&&specialtyKinds.includes(c.kind)&&<text x={mid.x} y={mid.y+15} fontSize="10" textAnchor="middle" fill="#c4b5fd">{c.kind.replace(/_/g,' ')}</text>}
  {showLabels&&<text className="spatial-svg-label" x={mid.x+8} y={mid.y-8}>{c.id}</text>}
 </g>;
}
