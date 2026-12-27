import {memo,type MouseEvent,type KeyboardEvent} from 'react';
import {ScreenSpaceSymbol,glyphKindForSupport} from './PipingGlyphs';
import type {SpatialTopology} from '../workspace/sourceSpatialTopology';
import type {sourceSupportGraphic} from '../engineering/graphicMapping/sourceSupportGraphic';
import type {compileCfdeiSupportGraphic} from '../engineering/graphicMapping/cfdeiSupportGraphic';
type Point={x:number;y:number};
type Node=SpatialTopology['nodes'][number];
type Edge=SpatialTopology['edges'][number];
export type SpatialGraphic={input:ReturnType<typeof sourceSupportGraphic>;result:ReturnType<typeof compileCfdeiSupportGraphic>};
export type EntityHandlers={
 nodeClick:(id:string,event:MouseEvent<SVGGElement>)=>void,
 edgeClick:(id:string)=>void,
 context:(kind:'node'|'edge',id:string,event:MouseEvent<SVGGElement>)=>void,
 key:(kind:'node'|'edge',id:string,event:KeyboardEvent<SVGGElement>)=>void
};
// Memoized individual glyphs preserve DOM identity. Changing the selected
// item updates its halo/incident members, not every static glyph and handler.
export const SpatialNodeGlyph=memo(function SpatialNodeGlyph({
 n,actual,q,active,terminal,support,reviewedSup,compactJoints,showFits,hasHandle,hitCssR,invScale,sourceGraphic,descriptionPrefix,handlers
}:{n:Node;actual:Point;q:Point;active:boolean;terminal:boolean;support:boolean;reviewedSup:boolean;compactJoints:boolean;showFits:boolean;hasHandle:boolean;hitCssR:number;invScale:number;sourceGraphic?:SpatialGraphic;descriptionPrefix:string;handlers:EntityHandlers}){
 const gk=support?glyphKindForSupport(n.sourceSupports[0]?.sourceKind??'UNKNOWN'):showFits&&n.corners.length>0?'ELBOW':null;
 const col=support?(reviewedSup?'#facc15':'#a7f3d0'):'#fbbf24',nodeR=(terminal?5.8:active?5.5:compactJoints&&!support&&!n.corners.length?2.4:4.2)*invScale,hitR=hitCssR*invScale,focusR=(terminal?11:9.5)*invScale,selR=(terminal?8.5:7.5)*invScale;
 const supportDescriptionId=descriptionPrefix+'-'+encodeURIComponent(n.id);
 const supportDescription=support?[...new Set([...n.sourceSupports.flatMap(r=>r.warnings.length?r.warnings:[r.sourceDirectionReason]),...(sourceGraphic?.result?.warnings??['Support host tangent or pipe OD is unknown; symbol is schematic'])])].join(' · '):'';
 return <g data-spatial-entity role="button" tabIndex={0} aria-label={'Joint '+n.id+(terminal?' terminal':'')} aria-describedby={support?supportDescriptionId:undefined} className="cfdei-screen-glyph"
  onClick={ev=>handlers.nodeClick(n.id,ev)} onContextMenu={ev=>handlers.context('node',n.id,ev)} onKeyDown={ev=>handlers.key('node',n.id,ev)}>
  {support&&<><desc id={supportDescriptionId}>{supportDescription}</desc><title>{supportDescription}</title></>}
  {hasHandle&&<line x1={actual.x} y1={actual.y} x2={q.x} y2={q.y} stroke="#fbbf24" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
  <rect x={q.x-hitR} y={q.y-hitR} width={hitR*2} height={hitR*2} rx={hitR} ry={hitR} fill="transparent" stroke="none" data-hit-target="true"/>
  {active&&<rect x={q.x-selR} y={q.y-selR} width={selR*2} height={selR*2} rx={selR} ry={selR} fill="none" stroke="#fde047" strokeWidth={2*invScale} className="cfdei-selection-halo" pointerEvents="none"/>}
  <rect x={q.x-focusR} y={q.y-focusR} width={focusR*2} height={focusR*2} rx={focusR} ry={focusR} fill="none" stroke="#7dd3fc" strokeWidth={2*invScale} strokeDasharray={`${3*invScale} ${2*invScale}`} className="cfdei-focus-ring" pointerEvents="none"/>
  <circle cx={q.x} cy={q.y} r={nodeR} fill={active?'#fff':'#10263a'} stroke={active?'#facc15':terminal?'#f1f5f9':'#7dd3fc'} strokeWidth={1.8*invScale} className="cfdei-glyph-shape" pointerEvents="none"/>
  {gk&&<ScreenSpaceSymbol x={q.x} y={q.y} invScale={invScale} kind={gk} color={col} selected={active} status={reviewedSup?'reviewed':'declared'} badgeCount={support&&n.sourceSupports.length>1?n.sourceSupports.length:undefined} supportGraphic={support?sourceGraphic?.input??null:undefined} supportGraphicResult={support?sourceGraphic?.result??null:undefined} role="presentation" tabIndex={-1}/>}
 </g>;
});
export const SpatialEdgeGlyph=memo(function SpatialEdgeGlyph({e,pts,color,active,dimmed,showFits,handlers}:{e:Edge;pts:string;color:string;active:boolean;dimmed:boolean;showFits:boolean;handlers:EntityHandlers}){
 return <g data-spatial-entity role="button" tabIndex={0} aria-label={'Member '+e.id+' '+e.kind}
  onClick={()=>handlers.edgeClick(e.id)} onContextMenu={ev=>handlers.context('edge',e.id,ev)} onKeyDown={ev=>handlers.key('edge',e.id,ev)}>
  <polyline points={pts} stroke="transparent" strokeWidth={24} vectorEffect="non-scaling-stroke" fill="none"/>
  {active&&<polyline points={pts} stroke="#fde047" strokeOpacity={0.55} strokeWidth={7} vectorEffect="non-scaling-stroke" fill="none" pointerEvents="none"/>}
  <polyline points={pts} stroke={active?'#fff':color} opacity={dimmed&&!active ? .35 : 1} strokeWidth={active?3.2:e.structural==='pipe'?2.6:showFits?2.6:1.6} vectorEffect="non-scaling-stroke" strokeDasharray={e.structural==='outlet-offset-review'?'7 4':undefined} fill="none"/>
 </g>;
});
