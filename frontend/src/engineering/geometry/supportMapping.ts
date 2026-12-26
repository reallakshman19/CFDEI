// P3: source records and an explicitly reviewed engineering scenario. This
// module has no renderer dependency and never derives a solver restraint from a glyph.
import {type GeometryDraft,type PointMm,type RawRecord,type SupportRecord,finite,rec,str,unit,norm,dot,cross,sub,plus,scale,distance,interpolate} from "../uxml/model.ts";
export const SUPPORT_MAPPING_SCHEMA="CFDEI-support-mapping/1";
export const WORLD_UP:PointMm={x:0,y:0,z:1};
const AXES:Record<string,PointMm>={X:{x:1,y:0,z:0},Y:{x:0,y:1,z:0},Z:WORLD_UP};
const CERTAIN=new Set(["EXPLICIT_ENGINEERING","EXACT_SOURCE"]);
const TOL=1e-6;
export type QuantityState="absent"|"null"|"zero"|"value"|"sentinel"|"uninterpreted"|"conflict";
export type SourceQuantity={state:QuantityState;raw?:unknown;field:string;unit?:string;value?:number;mm?:number;newtonsPerMetre?:number;reason?:string};
export type SupportFamily="REST"|"HOLDDOWN"|"GUIDE"|"ANCHOR"|"LINE_STOP"|"LIMIT_STOP"|"SPRING_CAN"|"SPRING_HANGER"|"AXIS_SIGNED"|"AXIS_BILATERAL"|"SINGLE_AXIS_WARNING"|"UNKNOWN";
export type HostBasis={componentId:string;segmentId:string;stationMm:number;pointMm:PointMm;tangent:PointMm;odMm:number;evidence:string};
export type SourceSupportRow={
 schema:typeof SUPPORT_MAPPING_SCHEMA;geometryId:string;geometryRevision:number;sourceDigest:string;
 supportId:string;componentId:string;rowId:string;rowIndex:number;sourceKind:string;family:SupportFamily;
 pointMm:PointMm;host?:HostBasis;hostReason?:string;raw:RawRecord;provenance:RawRecord;
 frame:string;rawAxis:string|null;unilateral?:boolean;gap:SourceQuantity;stiffness:SourceQuantity;springRate:SourceQuantity;
 sourceAxisCandidates:PointMm[];reactionDirections:PointMm[];blockedMotionDirections:PointMm[];
 sourceDirectionQualified:boolean;sourceDirectionReason:string;engineeringVertical:boolean;
 warnings:string[];
};
const own=(r:RawRecord,key:string)=>Object.prototype.hasOwnProperty.call(r,key);
const text=(v:unknown)=>typeof v==="string"?v.trim():"";
const alias=(v:unknown)=>text(v).toUpperCase().replace(/[\s_-]+/g,"");
const negate=(v:PointMm)=>scale(v,-1);
const absdot=(a:PointMm,b:PointMm)=>Math.abs(dot(a,b));
function normalizedVector(v:unknown):PointMm|undefined{
 const r=rec(v);if(!finite(r.x)||!finite(r.y)||!finite(r.z))return undefined;
 const p={x:r.x,y:r.y,z:r.z};return norm(p)>TOL?unit(p):undefined;
}
/** Current-row-only quantity decoder. No carry-forward, wildcard guessing, or
 * fallback from a null/zero to another row or parent component. */
function parseQuantity(row:RawRecord,kind:"gap"|"stiffness"):SourceQuantity{
 const names=kind==="gap"?["gap","gapMm"]:["stiffness"];
 const keys=names.filter(k=>own(row,k));
 if(!keys.length)return {state:"absent",field:names[0],reason:"Not supplied"};
 const key=keys[0],raw=row[key];
 if(keys.length>1&&(row[keys[1]]!==raw||(kind==="gap"&&text(row.gapUnit)&&text(row.gapUnit).toLowerCase()!=="mm")))return {state:"conflict",field:keys.join(" / "),raw:keys.map(k=>row[k]),reason:"Conflicting declared values; do not select one silently"};
 const unitField=kind==="gap"?"gapUnit":"stiffnessUnit",declared=text(row[unitField])||text(rec(row.units)[kind])||(key==="gapMm"?"mm":"");
 if(raw===null)return {state:"null",field:key,raw,unit:declared||undefined,reason:"Explicit null; no engagement or rigidity inferred"};
 let value:number,suffix="";
 if(finite(raw))value=raw;
 else if(typeof raw==="string"){
   const m=raw.trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(mm|in|inch|inches|"|N\s*\/\s*mm|N\s*\/\s*m|kN\s*\/\s*mm|kN\s*\/\s*m)?$/i);
   if(!m||!Number.isFinite(Number(m[1])))return {state:"uninterpreted",field:key,raw,unit:declared||undefined,reason:"Not a numeric quantity in an explicit supported unit"};
   value=Number(m[1]);suffix=m[2]??"";
 }else return {state:"uninterpreted",field:key,raw,unit:declared||undefined,reason:"Not a finite numeric quantity"};
 const canonical=(u:string)=>u.trim().toLowerCase().replace(/\s/g,"").replace(/^(inches|inch|")$/,"in");
 const expected=canonical(declared||suffix||(kind==="gap"?"mm":"N/mm"));
 if(declared&&suffix&&canonical(declared)!==canonical(suffix))return {state:"conflict",field:key,raw,unit:declared,reason:"Explicit unit disagrees with quantity suffix"};
 if(value<0)return {state:"sentinel",field:key,raw,value,unit:expected,reason:"Negative sentinel retained; graphic alone may use zero display clearance"};
 const factor=kind==="gap"?(expected==="mm"?1:expected==="in"?25.4:undefined):({"n/mm":1000,"n/m":1,"kn/mm":1e6,"kn/m":1000} as Record<string,number>)[expected];
 if(factor===undefined)return {state:"uninterpreted",field:key,raw,value,unit:expected,reason:"Unit not qualified"};
 const converted=value*factor;if(!finite(converted))return {state:"uninterpreted",field:key,raw,value,unit:expected,reason:"Converted quantity outside finite range"};
 return {state:value===0?"zero":"value",field:key,raw,value,unit:expected,...(kind==="gap"?{mm:converted}:{newtonsPerMetre:converted})};
}
export const quantityLabel=(q:SourceQuantity,kind:"gap"|"stiffness"):string=>{
 const raw=q.raw===undefined?"":q.raw===null?"null":typeof q.raw==="object"?JSON.stringify(q.raw):String(q.raw);
 return q.state==="absent"?"absent":q.state==="null"?"null (source)":q.state==="value"||q.state==="zero"?`${raw} ${q.unit??""} → ${kind==="gap"?q.mm+" mm":q.newtonsPerMetre+" N/m"}`:`${q.state}: ${raw} ${q.unit??""}`.trim();
};
function hostFor(draft:GeometryDraft,support:SupportRecord):{host?:HostBasis;reason?:string}{
 const certain=support.hostCandidates.filter(h=>CERTAIN.has(h.confidence));
 if(certain.length!==1)return {reason:`Expected one certain host; found ${certain.length}`};
 const h=certain[0],a=support.acceptedHost;
 if(!a||a.segmentId!==h.segmentId||a.componentId!==h.componentId||a.stationMm!==h.stationMm||a.evidence!==h.confidence)return {reason:"Source host not accepted by P2 geometry gate"};
 const seg=draft.segments.find(s=>s.id===h.segmentId);
 if(!seg?.straightEligible||seg.componentId!==h.componentId||!seg.endMm||!seg.section||!finite(seg.lengthMm)||seg.lengthMm<=0)return {reason:"No qualified straight host with physical section"};
 if(!finite(h.stationMm)||h.stationMm<0||h.stationMm>seg.lengthMm)return {reason:"Station outside EP1-to-EP2 span"};
 if(!finite(seg.section.odMm)||seg.section.odMm<=0)return {reason:"Physical OD missing; no nominal/default fallback"};
 const pointMm=interpolate(seg.startMm,seg.endMm,h.stationMm);
 if(distance(pointMm,support.pointMm)>TOL)return {reason:"Support anchor does not match host station"};
 return {host:{componentId:h.componentId,segmentId:h.segmentId,stationMm:h.stationMm,pointMm,tangent:unit(sub(seg.endMm,seg.startMm)),odMm:seg.section.odMm,evidence:h.confidence}};
}
type Direction={line?:PointMm;sign?:1|-1};
function axisDirection(token:string,frame:string,host:HostBasis|undefined,row:RawRecord):Direction{
 const m=token.match(/^([XYZ]|AXIAL|LATERAL|LATERAL_2)([+-]?)$/i);if(token.toUpperCase()==="CUSTOM"&&frame==="GLOBAL"){const line=normalizedVector(row.vector);return line?{line,...(row.unilateral===true?{sign:1 as const}:{})}:{};}
 if(!m)return {};
 const axis=m[1].toUpperCase(),sign=m[2]==="+"?1:m[2]==="-"?-1:undefined;
 if(frame==="GLOBAL"&&AXES[axis])return {line:AXES[axis],sign};
 if(frame==="PIPE"&&host){
   if(axis==="AXIAL")return {line:host.tangent,sign};
   const lateral=cross(WORLD_UP,host.tangent);if(norm(lateral)<Math.sin(Math.PI/180))return {};
   if(axis==="LATERAL")return {line:unit(lateral),sign};
   if(axis==="LATERAL_2")return {line:unit(cross(host.tangent,lateral)),sign};
 }
 return {};
}
function familyOf(kind:string,direction:Direction,unilateral:unknown):SupportFamily{
 const k=alias(kind);
 switch(k){
 case "REST":return "REST";
 case "HOLDDOWN":return "HOLDDOWN";
 case "GUIDE":return "GUIDE";
 case "ANCHOR":return "ANCHOR";
 case "LINESTOP":return "LINE_STOP";
 case "LIMITSTOP":case "LIMIT":case "LIM":return "LIMIT_STOP";
 case "SPRING":case "SPRINGCAN":case "CANSPRING":return "SPRING_CAN";
 case "SPRINGHANGER":case "HANGERSPRING":return "SPRING_HANGER";
 case "RESTRAINT":case "AXISRESTRAINT":case "SINGLEAXIS":case "AXISRESTRAINTUNRESOLVED":
   if(direction.line&&direction.sign!==undefined&&unilateral===true)return "AXIS_SIGNED";
   if(k==="RESTRAINT"&&direction.line&&direction.sign===undefined&&unilateral===false)return "AXIS_BILATERAL";
   return "SINGLE_AXIS_WARNING";
 default:return "UNKNOWN";
 }
}
function makeRow(draft:GeometryDraft,s:SupportRecord,row:RawRecord,i:number,hostInfo:{host?:HostBasis;reason?:string}):SourceSupportRow{
 const host=hostInfo.host,sourceKind=str(row.kind)||(!i?s.kind:"")||"UNSTATED",frame=str(row.frame).toUpperCase(),rawAxis=row.direction===null?null:text(row.direction)||null;
 const u=typeof row.unilateral==="boolean"?row.unilateral:undefined,direction=axisDirection(rawAxis??"",frame,host,row),family=familyOf(sourceKind,direction,u);
 const gap=parseQuantity(row,"gap"),stiffness=parseQuantity(row,"stiffness");
 const springRate:SourceQuantity={...parseQuantity(own(row,"springRateNPerMm")?{stiffness:row.springRateNPerMm,stiffnessUnit:"N/mm"}:{},"stiffness"),field:"springRateNPerMm"};
 const warnings:string[]=[];
 if(hostInfo.reason)warnings.push(hostInfo.reason);
 if(!["zero","value"].includes(gap.state))warnings.push("Physical gap not established; any zero clearance is display only");
 if(gap.state==="conflict"||gap.state==="uninterpreted")warnings.push(gap.reason??"Unqualified gap");
 if(stiffness.state==="conflict"||stiffness.state==="uninterpreted")warnings.push(stiffness.reason??"Unqualified stiffness");
 const familyConflict=Boolean(i===0&&str(row.kind)&&str(s.kind)&&alias(row.kind)!==alias(s.kind));
 if(familyConflict)warnings.push("Primary restraint kind differs from source support family; inspect before mapping");
 const vertical=Boolean(host&&norm(cross(WORLD_UP,host.tangent))<Math.sin(Math.PI/180)),axes:PointMm[]=[],reactions:PointMm[]=[];
 let qualified=false,reason="Source direction unresolved";
 function pair(v:PointMm){axes.push(v);reactions.push(v,negate(v));qualified=true;reason="Explicit two-way source direction; engagement not inferred";}
 function single(v:PointMm){axes.push(v);reactions.push(v);qualified=true;reason="Explicit source reaction direction; blocked motion is opposite";}
 if(family==="REST"&&frame==="GLOBAL"&&rawAxis==="Z"&&u!==undefined){if(u)single(WORLD_UP);else pair(WORLD_UP);}
 else if(family==="HOLDDOWN"&&frame==="GLOBAL"&&rawAxis==="Z"&&u===false)pair(WORLD_UP);
 else if(family==="ANCHOR"&&frame==="GLOBAL"&&(!rawAxis)&&u===false){for(const a of Object.values(AXES))pair(a);}
 else if(family==="GUIDE"&&frame==="PIPE"&&(rawAxis==="LATERAL"||rawAxis==="LATERAL_2")&&u===false&&!row.reference&&host){
   if(vertical&&rawAxis==="LATERAL"){axes.push(AXES.X,AXES.Y);qualified=true;reason="Near-vertical source guide: choose one explicit horizontal analysis direction; no automatic constraints";}
   else if(direction.line)pair(direction.line);
 }else if((family==="LINE_STOP"||family==="LIMIT_STOP")&&host&&direction.line&&absdot(direction.line,host.tangent)>1-TOL){
   if(u===false&&direction.sign===undefined&&frame==="PIPE"&&rawAxis==="AXIAL")pair(host.tangent);
   else if(u===true&&direction.sign!==undefined){single(scale(direction.line,direction.sign));warnings.push("Signed stop interpreted as explicit UXML reaction; confirm legacy extension in an equivalent scenario");}
 }else if(family==="AXIS_SIGNED"&&direction.line&&direction.sign!==undefined&&frame==="GLOBAL"&&u===true)single(scale(direction.line,direction.sign));
 else if(family==="AXIS_BILATERAL"&&direction.line&&frame==="GLOBAL"&&u===false)pair(direction.line);
 else if((family==="SPRING_CAN"||family==="SPRING_HANGER")&&frame==="GLOBAL"&&rawAxis==="Z"&&u!==undefined){if(u)single(WORLD_UP);else pair(WORLD_UP);}
 if(family==="SPRING_CAN"||family==="SPRING_HANGER"){
   if(alias(sourceKind)==="SPRING")warnings.push("Generic spring mounting unspecified; can symbol below/outboard is display convention only");
   const rate=springRate.newtonsPerMetre??stiffness.newtonsPerMetre,travel=row.displacementMm??row.travelMm??row.springTravelMm,cold=row.coldLoadN??row.load;
   if(springRate.newtonsPerMetre!==undefined&&stiffness.newtonsPerMetre!==undefined&&springRate.newtonsPerMetre!==stiffness.newtonsPerMetre)warnings.push("Stated spring rate and stiffness disagree; reconcile before review");
   if(["conflict","uninterpreted"].includes(springRate.state))warnings.push("Spring rate unqualified; reconcile before review");
   if(rate===undefined||rate<=0||!finite(travel)||!finite(cold))warnings.push("Spring rate / travel / cold load incomplete; no source spring qualification");
 }
 if(family==="SINGLE_AXIS_WARNING")warnings.push("Unsigned single-axis record; no plus/minus guessed");
 if(family==="UNKNOWN")warnings.push("Source family has no qualified graphic adapter");
 if(!qualified)warnings.push(reason);
 if(!host||familyConflict)qualified=false;
 return {schema:SUPPORT_MAPPING_SCHEMA,geometryId:draft.id,geometryRevision:draft.revision,sourceDigest:draft.source.sha256,supportId:s.id,componentId:s.componentId,rowId:s.id+"#"+i,rowIndex:i,sourceKind,family,pointMm:s.pointMm,host,hostReason:hostInfo.reason,raw:row,provenance:s.provenance,frame,rawAxis,unilateral:u,gap,stiffness,springRate,sourceAxisCandidates:axes,reactionDirections:reactions,blockedMotionDirections:u===true?reactions.map(negate):[],sourceDirectionQualified:qualified,sourceDirectionReason:reason,engineeringVertical:vertical,warnings};
}
export function sourceSupportRows(draft:GeometryDraft,support:SupportRecord):SourceSupportRow[]{
 const hostInfo=hostFor(draft,support),primary=rec(support.raw.restraint);
 return [primary,...support.additionalRestraints].map((r,i)=>makeRow(draft,support,r,i,hostInfo));
}
export function mapSourceSupports(draft:GeometryDraft):SourceSupportRow[]{return draft.supports.flatMap(s=>sourceSupportRows(draft,s));}
// This DTO is an explicit review of one equivalent linear restraint, never an
// active solver boundary condition. P4 can consume it only on deliberate use,
// with a current geometry revision and a separately selected modal scenario.
export type EngineeringChoice={geometryId:string;geometryRevision:number;rowId:string;transverse:PointMm;engagement:"approved-equivalent-bilateral";condition:"pinned-translation"|"clamped"|"bilateral-spring";stiffnessNPerM?:number;basis:string};
export type EngineeringReview={
 schema:"CFDEI-restraint-review/1";geometryId:string;geometryRevision:number;sourceDigest:string;rowId:string;supportId:string;hostId:string;stationM:number;transverse:PointMm;
 engagement:"approved-equivalent-bilateral";basis:string;sourceKind:string;sourceDirection:PointMm;condition:EngineeringChoice["condition"];
 stiffnessNPerM?:number;dofs:("translation"|"rotation")[];state:"user-reviewed-equivalent"|"free-zero-spring";warnings:string[];
};
export function reviewEngineeringChoice(row:SourceSupportRow,choice:EngineeringChoice):EngineeringReview{
 const reject=(m:string):never=>{throw Error("RESTRAINT_REVIEW_BLOCKED: "+m);};
 if(choice.geometryId!==row.geometryId||choice.geometryRevision!==row.geometryRevision||choice.rowId!==row.rowId)reject("Geometry revision or source row changed");
 if(!row.host||!row.sourceDirectionQualified)reject("A unique accepted host and explicit source direction are required");
 const host=row.host!;
 if(choice.engagement!=="approved-equivalent-bilateral"||!choice.basis.trim())reject("Declare engagement and justify the equivalent bilateral operating condition");
 if(["conflict","uninterpreted"].includes(row.gap.state)||["conflict","uninterpreted"].includes(row.stiffness.state))reject("Reconcile source quantities before review");
 if((row.family==="SPRING_CAN"||row.family==="SPRING_HANGER")&&(["conflict","uninterpreted"].includes(row.springRate.state)||(row.springRate.newtonsPerMetre!==undefined&&row.stiffness.newtonsPerMetre!==undefined&&row.springRate.newtonsPerMetre!==row.stiffness.newtonsPerMetre)))reject("Reconcile source spring rate and stiffness before review");
 const v=normalizedVector(choice.transverse);if(!v||absdot(v,host.tangent)>TOL)reject("Choose a nonzero transverse displacement direction orthogonal to the straight pipe");
 const transverse=v!;
 const direction=row.family==="ANCHOR"?transverse:row.sourceAxisCandidates.find(a=>absdot(a,transverse)>1-TOL);
 if(!direction)reject("Source axis is out of the selected bending plane or oblique; not a restraint in this plane");
 if(choice.condition==="clamped"&&row.family!=="ANCHOR")reject("A clamp review requires an explicitly identified source anchor; otherwise choose translation or manual independent boundary condition in P4");
 if(choice.condition!=="bilateral-spring"&&(row.family==="SPRING_CAN"||row.family==="SPRING_HANGER"))reject("A source spring needs an explicitly reviewed equivalent spring rate, not a fixed constraint");
 if(choice.condition!=="bilateral-spring"&&row.stiffness.state==="zero")reject("Prescribed zero stiffness cannot become a fixed constraint");
 if(choice.condition!=="bilateral-spring"&&row.stiffness.state==="value")reject("Finite stated stiffness must not be silently replaced with an infinite fixed constraint");
 const k=choice.stiffnessNPerM;
 if(choice.condition==="bilateral-spring"&&(!finite(k)||k<0))reject("Enter an explicit nonnegative equivalent spring rate in N/m");
 if(!["pinned-translation","clamped","bilateral-spring"].includes(choice.condition))reject("Unsupported equivalent condition");
 const warnings=[...row.warnings,"Graphic offsets, glyph count, contact gap, friction, preload and thermal engagement are not solved. This review is not a modal scenario or result."];
 return {schema:"CFDEI-restraint-review/1",geometryId:row.geometryId,geometryRevision:row.geometryRevision,sourceDigest:row.sourceDigest,rowId:row.rowId,supportId:row.supportId,hostId:host.segmentId,stationM:host.stationMm/1000,transverse,engagement:choice.engagement,basis:choice.basis.trim(),sourceKind:row.sourceKind,sourceDirection:direction!,condition:choice.condition,stiffnessNPerM:choice.condition==="bilateral-spring"?k:undefined,dofs:choice.condition==="clamped"?["translation","rotation"]:["translation"],state:choice.condition==="bilateral-spring"&&k===0?"free-zero-spring":"user-reviewed-equivalent",warnings};
}
