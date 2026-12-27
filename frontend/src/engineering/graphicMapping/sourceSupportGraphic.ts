// Bridge only previously accepted, exact source hosts into the visual protocol.
import type {SourceSupportRow} from '../geometry/supportMapping.ts';
import type {Orientation} from '../../workspace/engineeringViewport.ts';
import type {GraphicSupportRow,SupportGraphicInput} from './cfdeiSupportGraphic.ts';

const numeric=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:null;
export function sourceSupportGraphic(rows:readonly SourceSupportRow[],orientation:Orientation,yaw?:number,pitch?:number):SupportGraphicInput|null{
 const host=rows[0]?.host;if(!host||!rows.length)return null;
 // Do not combine rows hosted by different source segments or substitute the
 // nearest edge: a node can carry several physically distinct source records.
 if(rows.some(r=>!r.host||r.host.segmentId!==host.segmentId||r.host.componentId!==host.componentId||r.host.odMm!==host.odMm||r.host.tangent.x!==host.tangent.x||r.host.tangent.y!==host.tangent.y||r.host.tangent.z!==host.tangent.z))return null;
 const mapped:GraphicSupportRow[]=rows.map(r=>{
  // An explicit, unsigned global axis is still useful visual evidence. Let
  // the protocol draw its dashed cue and warning; never assign a sign or DOF.
  const explicitUnsignedAxis=r.family==='SINGLE_AXIS_WARNING'&&r.frame==='GLOBAL'&&/^[XYZ]$/.test(r.rawAxis??'')&&!r.warnings.some(w=>w.startsWith('Primary restraint kind differs'));
  return {kind:r.sourceKind,gapMm:r.gap.state==='value'||r.gap.state==='zero'?r.gap.mm??null:null,
   unilateral:r.unilateral,orientation:r.rawAxis?{direction:r.rawAxis,frame:r.frame}:undefined,
   explicitSignedDirection:r.sourceDirectionQualified?r.blockedMotionDirections[0]:undefined,
   ...(r.family==='AXIS_BILATERAL'&&r.sourceDirectionQualified&&r.sourceAxisCandidates?.length===1?{explicitBilateralDirection:r.sourceAxisCandidates[0]}:{}),
   ...(r.family==='GUIDE'?{sourceGuideAxes:r.sourceDirectionQualified?r.sourceAxisCandidates??[]:[]}:{}),
   uncertainDirection:!r.sourceDirectionQualified&&!explicitUnsignedAxis&&r.family!=='GUIDE',
   springRateNPerMm:r.springRate.newtonsPerMetre===undefined?null:r.springRate.newtonsPerMetre/1000,
   travelMm:numeric(r.raw.travelMm??r.raw.displacementMm??r.raw.springTravelMm),coldLoadN:numeric(r.raw.coldLoadN??r.raw.load)};
 });
 return {rows:mapped,start:{x:0,y:0,z:0},end:host.tangent,odMm:host.odMm,orientation,yaw,pitch};
}
