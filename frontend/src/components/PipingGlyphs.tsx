// Unified screen-space semantic SVG symbol catalogue.
// Every symbol renders inside translate(x,y) scale(invScale) so 1 local SVG unit === 1.00 CSS px
// regardless of camera zoom (0.5x..8x+) or viewport aspect ratio.
// Hit target, halos, focus rings and badges use <path>/<rect> so node glyphs keep strictly one <circle>.
import {useId,useMemo,type ReactNode} from 'react';
import type {ComponentKind,SupportKind} from '../engineering/uxml/pipingAuthoring';
import {compileCfdeiSupportGraphic,type SupportGraphicInput,type SupportGraphicResult} from '../engineering/graphicMapping/cfdeiSupportGraphic';
export const GLYPH_METRICS={
 jointRadiusPx:4.2,
 endpointRadiusPx:5.8,
 glyphSpanPx:20,
 hitRadiusPx:14, // 28 CSS px hit target (within 24-32 px spec band)
 strokeWidthPx:1.8, // within 1.5-2.0 CSS px spec band
 selectionOffsetPx:2.5,
 focusOffsetPx:4.5,
 labelFontPx:12, // within 11-13 CSS px spec band
} as const;

export type GlyphStatus='declared'|'proposed'|'reviewed'|'inactive'|'held'|'unknown'|'caution'|'critical';
export type PipingGlyphKind=
 |'PIPE'|'ELBOW'|'ELBOW_TRUE_ARC'|'TEE'|'CROSS'|'REDUCER'|'ECCENTRIC_REDUCER'
 |'FLANGE'|'BLIND_FLANGE'|'GASKET'|'LINE_BLANK'|'VALVE'|'VALVE_CONTROL'|'VALVE_BUTTERFLY'|'VALVE_CHECK'|'VALVE_RELIEF'
 |'OLET'|'CAP'|'COUPLING'|'UNION'|'STRAINER'|'ORIFICE'|'EXPANSION_JOINT'|'INSTRUMENT'|'RIGID'|'EQUIPMENT'|'NOZZLE'|'WELD'|'UNKNOWN'
 |'ANCHOR'|'REST'|'GUIDE'|'LINESTOP'|'LIMITSTOP'|'HOLDDOWN'|'SPRING'|'SPRINGHANGER'|'RESTRAINT'
 |'NODE_JUNCTION'|'NODE_ENDPOINT'|'NODE_BOUNDARY'|'NODE_ASSESSMENT'|'NODE_SOURCE'|'NODE_OFFPAGE';

const circlePath=(r:number)=>`M ${-r} 0 A ${r} ${r} 0 1 0 ${r} 0 A ${r} ${r} 0 1 0 ${-r} 0 Z`;
const strokeDashForStatus=(status?:GlyphStatus):string|undefined=>{
 if(status==='proposed')return '4 2';
 if(status==='unknown')return '2 2';
 if(status==='inactive')return '3 2';
 return undefined;
};
const fillForKind=(kind:PipingGlyphKind,color:string,status?:GlyphStatus)=>{
 if(status==='inactive'||status==='unknown')return '#091521';
 if(kind==='NODE_JUNCTION'||kind==='NODE_ENDPOINT')return status==='proposed'?'#0f2438':color;
 if(kind==='UNKNOWN')return '#1f192f';
 return '#0d1f33';
};
const accentForStatus=(status?:GlyphStatus,fallback='#7dd3fc')=>{
 if(status==='critical'||status==='held')return '#f59e0b';
 if(status==='caution')return '#fb923c';
 if(status==='reviewed')return '#34d399';
 if(status==='proposed')return '#67e8f9';
 if(status==='inactive'||status==='unknown')return '#94a3b8';
 return fallback;
};

export function glyphKindForComponent(kind:ComponentKind,opts?:{elbowRepresentation?:string;subtype?:string}):PipingGlyphKind{
 if(kind==='ELBOW')return opts?.elbowRepresentation==='true-arc'?'ELBOW_TRUE_ARC':'ELBOW';
 if(kind==='VALVE'){
  const sub=(opts?.subtype??'').toUpperCase();
  if(sub.includes('CONTROL'))return 'VALVE_CONTROL';
  if(sub.includes('BUTTERFLY'))return 'VALVE_BUTTERFLY';
  if(sub.includes('CHECK'))return 'VALVE_CHECK';
  if(sub.includes('RELIEF')||sub.includes('PSV'))return 'VALVE_RELIEF';
  return 'VALVE';
 }
 return (kind as PipingGlyphKind)||'UNKNOWN';
}

export function glyphKindForSupport(kind:SupportKind|string):PipingGlyphKind{
 const k=kind.toUpperCase();
 if(k==='ANCHOR')return 'ANCHOR';
 if(k==='REST')return 'REST';
 if(k==='GUIDE')return 'GUIDE';
 if(k==='LINESTOP')return 'LINESTOP';
 if(k==='LIMITSTOP')return 'LIMITSTOP';
 if(k==='HOLDDOWN')return 'HOLDDOWN';
 if(k==='SPRING')return 'SPRING';
 if(k==='SPRINGHANGER')return 'SPRINGHANGER';
 if(k==='RESTRAINT'||k==='SUPPORT-REFERENCE')return 'RESTRAINT';
 return 'UNKNOWN';
}

export function renderGlyphShape(kind:PipingGlyphKind,color:string,status?:GlyphStatus):ReactNode{
 const sw=GLYPH_METRICS.strokeWidthPx;
 const dash=strokeDashForStatus(status);
 const fill=fillForKind(kind,color,status);
 const stroke=status==='unknown'?'#94a3b8':status==='critical'?'#f87171':status==='held'?'#fbbf24':color;
 const cp={stroke,strokeWidth:sw,strokeDasharray:dash,strokeLinecap:'round' as const,strokeLinejoin:'round' as const};

 switch(kind){
  // Joints / Nodes (strictly one <circle> so .locator('circle') stays unambiguous)
  case 'NODE_JUNCTION':
   return <circle r={GLYPH_METRICS.jointRadiusPx} fill={fill} {...cp}/>;
  case 'NODE_ENDPOINT':
   return <g>
    <circle r={GLYPH_METRICS.endpointRadiusPx} fill="#0b1726" {...cp}/>
    <path d={circlePath(2.2)} fill={stroke}/>
   </g>;
  case 'NODE_BOUNDARY':
   return <rect x={-9} y={-9} width={18} height={18} rx={2.5} fill={fill} {...cp}/>;
  case 'NODE_ASSESSMENT':
   return <path d="M0 -9.5 L9.5 0 L0 9.5 L-9.5 0 Z" fill={fill} {...cp}/>;
  case 'NODE_OFFPAGE':
   return <path d="M-9.5 -7 H3.5 L10 0 L3.5 7 H-9.5 Z" fill={fill} {...cp}/>;

  // Fittings & Inline Components (16-22 CSS px footprint)
  case 'PIPE':
   return <g>
    <line x1={-9} y1={0} x2={9} y2={0} {...cp} strokeWidth={2.2}/>
    <path d={circlePath(2)} transform="translate(-9,0)" fill={stroke}/>
    <path d={circlePath(2)} transform="translate(9,0)" fill={stroke}/>
   </g>;
  case 'ELBOW':
   return <g>
    <path d="M-8 6 V-6 H4" fill="none" {...cp} strokeWidth={2}/>
    <path d={circlePath(2.3)} transform="translate(-8,-6)" fill="#fde047" stroke={stroke} strokeWidth={1.2}/>
   </g>;
  case 'ELBOW_TRUE_ARC':
   return <g>
    <path d="M-8 8 A14 14 0 0 1 6 -6" fill="none" {...cp} strokeWidth={2}/>
    <line x1={-8} y1={4} x2={-8} y2={10} {...cp} strokeWidth={1.3}/>
    <line x1={2} y1={-6} x2={8} y2={-6} {...cp} strokeWidth={1.3}/>
    <path d={circlePath(2.2)} transform="translate(-8,-6)" fill="#fde047"/>
   </g>;
  case 'TEE':
   return <g>
    <line x1={-10} y1={0} x2={10} y2={0} {...cp}/>
    <line x1={0} y1={0} x2={0} y2={-9} {...cp}/>
    <path d={circlePath(2.5)} fill={stroke}/>
   </g>;
  case 'CROSS':
   return <g>
    <line x1={-10} y1={0} x2={10} y2={0} {...cp}/>
    <line x1={0} y1={-10} x2={0} y2={10} {...cp}/>
    <path d={circlePath(2.5)} fill={stroke}/>
   </g>;
  case 'REDUCER':
   return <polygon points="-9,-8 9,-4 9,4 -9,8" fill={fill} {...cp}/>;
  case 'ECCENTRIC_REDUCER':
   return <polygon points="-9,-7 9,-7 9,1 -9,8" fill={fill} {...cp}/>;
  case 'FLANGE':
   return <g>
    <line x1={-8} y1={0} x2={-2.5} y2={0} {...cp}/>
    <line x1={2.5} y1={0} x2={8} y2={0} {...cp}/>
    <line x1={-2.5} y1={-9} x2={-2.5} y2={9} {...cp} strokeWidth={2.1}/>
    <line x1={2.5} y1={-9} x2={2.5} y2={9} {...cp} strokeWidth={2.1}/>
   </g>;
  case 'BLIND_FLANGE':
   return <g>
    <line x1={-9} y1={0} x2={-2} y2={0} {...cp}/>
    <line x1={-2} y1={-9} x2={-2} y2={9} {...cp} strokeWidth={2}/>
    <rect x={1.5} y={-9} width={3.5} height={18} fill="#f87171" stroke="#f87171" strokeWidth={1}/>
   </g>;
  case 'GASKET':
   return <g>
    <line x1={-8} y1={0} x2={-3} y2={0} {...cp}/>
    <line x1={3} y1={0} x2={8} y2={0} {...cp}/>
    <path d="M-2.5 -8 V8 M2.5 -8 V8" fill="none" stroke="#34d399" strokeWidth={1.6}/>
    <line x1={0} y1={-6} x2={0} y2={6} stroke="#34d399" strokeWidth={2.2} strokeDasharray="2 2"/>
   </g>;
  case 'LINE_BLANK':
   return <g>
    <line x1={-9} y1={0} x2={9} y2={0} {...cp}/>
    <path d={circlePath(4)} transform="translate(0,-5.5)" fill="none" stroke="#c4b5fd" strokeWidth={1.8}/>
    <path d={circlePath(4)} transform="translate(0,5.5)" fill="#c4b5fd" stroke="#c4b5fd" strokeWidth={1.5}/>
   </g>;
  case 'NODE_SOURCE':
  case 'VALVE':
   return <g>
    <polygon points="-9,-6.5 9,6.5 9,-6.5 -9,6.5" fill={fill} {...cp}/>
    <line x1={0} y1={0} x2={0} y2={-9.5} {...cp}/>
    <line x1={-5.5} y1={-9.5} x2={5.5} y2={-9.5} {...cp}/>
   </g>;
  case 'VALVE_CONTROL':
   return <g>
    <polygon points="-9,-6.5 9,6.5 9,-6.5 -9,6.5" fill={fill} {...cp}/>
    <line x1={0} y1={0} x2={0} y2={-6} {...cp}/>
    <path d="M-6 -6 A6 5 0 0 1 6 -6 Z" fill={stroke} stroke={stroke} strokeWidth={1.2}/>
   </g>;
  case 'VALVE_BUTTERFLY':
   return <g>
    <line x1={-9} y1={0} x2={9} y2={0} {...cp}/>
    <line x1={-4} y1={-7} x2={4} y2={7} {...cp}/>
    <path d={circlePath(4.2)} fill={fill} {...cp}/>
   </g>;
  case 'VALVE_CHECK':
   return <g>
    <polygon points="-9,-6 9,6 9,-6 -9,6" fill={fill} {...cp}/>
    <line x1={6.5} y1={-7.5} x2={6.5} y2={7.5} {...cp} strokeWidth={2.1}/>
   </g>;
  case 'VALVE_RELIEF':
   return <g>
    <path d="M-9 0 H0 V-9 M-4 -10 H4" fill="none" {...cp}/>
    <polygon points="-9,-5 -1,0 -9,5" fill={fill} {...cp}/>
    <polygon points="-5,-9 5,-9 0,-1" fill={fill} {...cp}/>
   </g>;
  case 'OLET':
   return <g>
    <path d="M-9 4 Q0 1 9 4" fill="none" {...cp}/>
    <path d="M-4 3 V-8 H4 V3" fill={fill} {...cp}/>
   </g>;
  case 'CAP':
   return <path d="M-8 -7 H1 A8 7 0 0 1 1 7 H-8 Z" fill={fill} {...cp}/>;
  case 'COUPLING':
   return <g>
    <rect x={-8} y={-5.5} width={16} height={11} rx={1.5} fill={fill} {...cp}/>
    <line x1={0} y1={-5.5} x2={0} y2={5.5} {...cp}/>
   </g>;
  case 'UNION':
   return <g>
    <line x1={-9} y1={0} x2={9} y2={0} {...cp}/>
    <polygon points="-4,-7 4,-7 6,0 4,7 -4,7 -6,0" fill={fill} {...cp}/>
   </g>;
  case 'STRAINER':
   return <g>
    <line x1={-9} y1={0} x2={9} y2={0} {...cp}/>
    <path d="M-3 0 L4 9 L8 6 L1 0" fill={fill} {...cp}/>
    <line x1={2} y1={4.5} x2={5.5} y2={2} {...cp}/>
   </g>;
  case 'ORIFICE':
   return <g>
    <line x1={-9} y1={0} x2={9} y2={0} {...cp}/>
    <line x1={-3.5} y1={-9} x2={-3.5} y2={9} {...cp}/>
    <line x1={3.5} y1={-9} x2={3.5} y2={9} {...cp}/>
    <line x1={0} y1={-6} x2={0} y2={-2} stroke={stroke} strokeWidth={2}/>
    <line x1={0} y1={2} x2={0} y2={6} stroke={stroke} strokeWidth={2}/>
   </g>;
  case 'EXPANSION_JOINT':
   return <g>
    <line x1={-9.5} y1={-6} x2={-9.5} y2={6} {...cp}/>
    <path d="M-8 0 L-5 -6 L-1 6 L3 -6 L7 6 L9.5 0" fill="none" {...cp}/>
    <line x1={9.5} y1={-6} x2={9.5} y2={6} {...cp}/>
   </g>;
  case 'INSTRUMENT':
   return <g>
    <line x1={-8} y1={0} x2={8} y2={0} {...cp}/>
    <line x1={0} y1={0} x2={0} y2={-3} {...cp}/>
    <path d={circlePath(5.5)} transform="translate(0,-5.5)" fill={fill} {...cp}/>
   </g>;
  case 'RIGID':
   return <g>
    <rect x={-9} y={-5} width={18} height={10} fill={fill} {...cp}/>
    <line x1={-9} y1={-5} x2={9} y2={5} {...cp} strokeWidth={1.3}/>
    <line x1={-9} y1={5} x2={9} y2={-5} {...cp} strokeWidth={1.3}/>
   </g>;
  case 'EQUIPMENT':
   return <g>
    <rect x={-10} y={-7} width={20} height={14} rx={6} fill={fill} {...cp}/>
    <line x1={-6} y1={0} x2={6} y2={0} stroke={stroke} strokeWidth={1.2} strokeDasharray="3 2"/>
   </g>;
  case 'NOZZLE':
   return <g>
    <line x1={-9} y1={0} x2={7} y2={0} {...cp} strokeWidth={2.2}/>
    <line x1={-9} y1={-7} x2={-9} y2={7} {...cp} strokeWidth={2.1}/>
    <line x1={7} y1={-8} x2={7} y2={8} stroke="#fde047" strokeWidth={2.1}/>
   </g>;
  case 'WELD':
   return <g>
    <path d="M-7 -6 L0 0 L7 -6 M-7 6 L0 0 L7 6" fill="none" {...cp}/>
    <path d={circlePath(3)} fill={stroke}/>
   </g>;

  // Supports & Restraints (distinct silhouette per structural restraint family)
  case 'ANCHOR':
   return <g>
    <polygon points="0,-7 -8,6 8,6" fill={fill} {...cp}/>
    <line x1={-10} y1={6} x2={10} y2={6} {...cp} strokeWidth={2}/>
    <path d="M-8 6 L-10 9.5 M-2 6 L-4 9.5 M4 6 L2 9.5 M9 6 L7 9.5" stroke={stroke} strokeWidth={1.4}/>
   </g>;
  case 'REST':
  case 'RESTRAINT':
   return <g>
    <polygon points="0,-6 -7.5,5 7.5,5" fill={fill} {...cp}/>
    <line x1={-9} y1={8} x2={9} y2={8} {...cp}/>
   </g>;
  case 'GUIDE':
   return <g>
    <line x1={-9} y1={-6} x2={9} y2={-6} {...cp} strokeWidth={2}/>
    <line x1={-9} y1={6} x2={9} y2={6} {...cp} strokeWidth={2}/>
    <line x1={-6} y1={-9} x2={-6} y2={-6} {...cp}/>
    <line x1={6} y1={6} x2={6} y2={9} {...cp}/>
   </g>;
  case 'LINESTOP':
  case 'LIMITSTOP':
   return <g>
    <line x1={-8} y1={-7} x2={-8} y2={7} {...cp} strokeWidth={2}/>
    <line x1={8} y1={-7} x2={8} y2={7} {...cp} strokeWidth={2}/>
    <line x1={-4} y1={0} x2={4} y2={0} {...cp} strokeDasharray="2 2"/>
   </g>;
  case 'HOLDDOWN':
   return <g>
    <path d="M-7 -8 H7 M-7 8 H7 M-7 -8 V8" fill="none" {...cp} strokeWidth={2}/>
    <path d={circlePath(2.5)} fill={stroke}/>
   </g>;
  case 'SPRING':
  case 'SPRINGHANGER':
   return <g>
    <line x1={-6} y1={-9} x2={6} y2={-9} {...cp}/>
    <path d="M0 -9 L-5 -5 L5 -2 L-5 1 L5 4 L-5 7 L0 9" fill="none" {...cp}/>
   </g>;

  case 'UNKNOWN':
  default:
   return <g>
    <polygon points="-5,-9 5,-9 9,-5 9,5 5,9 -5,9 -9,5 -9,-5" fill={fill} {...cp}/>
    <text x={0} y={4} textAnchor="middle" fontSize={11} fontWeight="bold" fill="#fbbf24" pointerEvents="none">?</text>
   </g>;
 }
}

export function ScreenSpaceSymbol({
 x,y,invScale,kind,color,angleDeg=0,selected=false,status,badgeCount,
 entityId,role='button',tabIndex=0,ariaLabel,ariaHasPopup,title,
 onClick,onContextMenu,onPointerDown,onKeyDown,extraClass='',
 dataAttributes,children,supportGraphic,supportGraphicResult,
}:{
 x:number;y:number;invScale:number;kind:PipingGlyphKind;color:string;angleDeg?:number;
 selected?:boolean;status?:GlyphStatus;badgeCount?:number;entityId?:string;
 role?:string;tabIndex?:number;ariaLabel?:string;ariaHasPopup?:boolean|'menu';title?:string;
 onClick?:(e:React.MouseEvent<SVGGElement>)=>void;
 onContextMenu?:(e:React.MouseEvent<SVGGElement>)=>void;
 onPointerDown?:(e:React.PointerEvent<SVGGElement>)=>void;
 onKeyDown?:(e:React.KeyboardEvent<SVGGElement>)=>void;
 extraClass?:string;
 dataAttributes?:Record<string,string|undefined>;
 /** null explicitly denotes a support whose physical host is unresolved. */
 supportGraphic?:SupportGraphicInput|null;
 supportGraphicResult?:SupportGraphicResult|null;
 children?:ReactNode;
}){
 const protocol=useMemo(()=>supportGraphic?(supportGraphicResult??compileCfdeiSupportGraphic(supportGraphic)):null,[supportGraphicResult,supportGraphic?.rows,supportGraphic?.start,supportGraphic?.end,supportGraphic?.odMm,supportGraphic?.orientation,supportGraphic?.yaw,supportGraphic?.pitch]);
 const supportWarnings=supportGraphic===undefined?[]:protocol?.warnings??['Support host tangent or pipe OD is unknown; symbol is schematic'];
 const warningId=useId();
 const isJoint=kind==='NODE_JUNCTION'||kind==='NODE_ENDPOINT';
 const selRadius=isJoint?GLYPH_METRICS.endpointRadiusPx+GLYPH_METRICS.selectionOffsetPx+1:11.5;
 const focusRadius=isJoint?GLYPH_METRICS.endpointRadiusPx+GLYPH_METRICS.focusOffsetPx+1:14.5;
 const accent=accentForStatus(status,color);
 const showReviewed=status==='reviewed';
 const showHeld=status==='held'||status==='critical';

 return <g transform={`translate(${x},${y}) scale(${invScale})`}
  role={role} aria-haspopup={ariaHasPopup} tabIndex={tabIndex} aria-label={ariaLabel} aria-describedby={supportWarnings.length?warningId:undefined}
  data-glyph-kind={kind} data-glyph-status={status}
  {...(entityId?{'data-glyph-entity':entityId}:{})}
  {...dataAttributes}
  pointerEvents={role==='presentation'?'none':undefined}
  className={`cfdei-screen-glyph ${selected?'cfdei-glyph-selected':''} ${extraClass}`.trim()}
  onPointerDown={onPointerDown} onClick={onClick} onContextMenu={onContextMenu} onKeyDown={onKeyDown}>
  {supportWarnings.length>0&&<desc id={warningId}>{supportWarnings.join(' · ')}</desc>}
  <rect x={-GLYPH_METRICS.hitRadiusPx} y={-GLYPH_METRICS.hitRadiusPx} width={GLYPH_METRICS.hitRadiusPx*2} height={GLYPH_METRICS.hitRadiusPx*2} rx={GLYPH_METRICS.hitRadiusPx} ry={GLYPH_METRICS.hitRadiusPx} fill="transparent" stroke="none" data-hit-target="true"/>
  {showHeld&&<rect x={-(selRadius+1)} y={-(selRadius+1)} width={(selRadius+1)*2} height={(selRadius+1)*2} rx={selRadius+1} ry={selRadius+1} fill="none" stroke="#f59e0b" strokeWidth={1.6} strokeDasharray="3 2" pointerEvents="none"/>}
  {selected&&<rect x={-selRadius} y={-selRadius} width={selRadius*2} height={selRadius*2} rx={selRadius} ry={selRadius} fill="none" stroke="#fde047" strokeWidth={2} className="cfdei-selection-halo" pointerEvents="none"/>}
  <rect x={-focusRadius} y={-focusRadius} width={focusRadius*2} height={focusRadius*2} rx={focusRadius} ry={focusRadius} fill="none" stroke="#7dd3fc" strokeWidth={2} strokeDasharray="3 2" className="cfdei-focus-ring" pointerEvents="none"/>
  <g transform={supportGraphic===undefined&&angleDeg?`rotate(${angleDeg})`:undefined} className="cfdei-glyph-shape">
   {supportGraphic===undefined?renderGlyphShape(kind,color,status):protocol?.svgInner?<>
    {protocol.hostAxis.endOn?<path data-support-host-axis="end-on" d={circlePath(8)} fill="none" stroke="#7dd3fc" strokeWidth={1.3}/>:<line data-support-host-axis="projected" x1={-8*protocol.hostAxis.x} y1={-8*protocol.hostAxis.y} x2={8*protocol.hostAxis.x} y2={8*protocol.hostAxis.y} stroke="#7dd3fc" strokeWidth={1.3}/>}
    <g data-support-protocol="SupportGraphicMappingProtocol.v1" transform={`scale(${protocol.scale})`} dangerouslySetInnerHTML={{__html:protocol.svgInner}}/>
   </>:renderGlyphShape('UNKNOWN','#fb923c','unknown')}
  </g>
  {supportWarnings.length>0&&<g data-support-warning="true" transform="translate(-9,-9)" pointerEvents="none"><path d="M0 -5 L5 4 H-5 Z" fill="#f97316" stroke="#0f172a" strokeWidth={1}/><text x={0} y={2} textAnchor="middle" fontSize={6} fontWeight={700} fill="#0f172a">!</text></g>}
  {showReviewed&&<g transform="translate(8,-8)" pointerEvents="none">
   <ellipse rx={4.2} ry={4.2} fill="#064e3b" stroke={accent} strokeWidth={1.2}/>
   <polyline points="-2,0 -0.4,1.6 2.2,-1.6" fill="none" stroke="#a7f3d0" strokeWidth={1.4} strokeLinecap="round"/>
  </g>}
  {badgeCount!==undefined&&badgeCount>1&&<g transform="translate(8,-8)" pointerEvents="none">
   <rect x={-7} y={-5.5} width={14} height={11} rx={4} fill="#0f172a" stroke="#7dd3fc" strokeWidth={1.2}/>
   <text x={0} y={3} textAnchor="middle" fontSize={8.5} fontWeight={700} fill="#e0f2fe">{'+'+badgeCount}</text>
  </g>}
  {children}
  {(title||supportWarnings.length>0)&&<title>{[title,...supportWarnings].filter(Boolean).join(' · ')}</title>}
 </g>;
}

export function ScreenSpaceLabel({
 x,y,invScale,dxPx=0,dyPx=0,textAnchor='middle',className='cfdei-screen-label',fill,onClick,children,
}:{
 x:number;y:number;invScale:number;dxPx?:number;dyPx?:number;textAnchor?:'start'|'middle'|'end';
 className?:string;fill?:string;onClick?:(e:React.MouseEvent<SVGTextElement>)=>void;children:ReactNode;
}){
 return <g transform={`translate(${x},${y}) scale(${invScale})`} pointerEvents={onClick?'auto':'none'}>
  <text x={dxPx} y={dyPx} textAnchor={textAnchor} className={className} fill={fill} fontSize={GLYPH_METRICS.labelFontPx} onClick={onClick}>{children}</text>
 </g>;
}
