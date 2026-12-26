// CFDEI typed topology boundary. Raw JSON is retained outside numerical DTOs.
// Only the supported UXML dialect is decoded; glyphs are not restraints.
export const UXML_PROFILE="UXML-TOPOLOGY-FULL";
export const UXML_SCHEMA="uxml-topology-v1";
export const MAX_UXML_BYTES=10*1024*1024;
export const sections=["sources","mappings","pipelines","components","anchors","ports","segments","supports","topologyHints","rayEvidence","lossContract","diagnostics"] as const;
export const xmlTags:Record<typeof sections[number],string>={sources:"Sources",mappings:"Mappings",pipelines:"Pipelines",components:"Components",anchors:"Anchors",ports:"Ports",segments:"Segments",supports:"Supports",topologyHints:"TopologyHints",rayEvidence:"RayEvidence",lossContract:"LossContract",diagnostics:"Diagnostics"};
export type RawRecord=Record<string,unknown>;
export type RawGraph={schemaVersion:string;profile:string;header:RawRecord;units:RawRecord;adapter:RawRecord}&Record<typeof sections[number],RawRecord[]>;
export type PointMm={x:number;y:number;z:number};
export type Diagnostic={code:string;severity:"warning"|"error";recordId:string;field:string;fix:string};
export type Source={fileName:string;sha256:string;sizeBytes:number;profile:string;assumptions:string[];unknownXml:string[];synthetic?:boolean};
export type Axes={stored:"PSI116_XYZ_MM";up:"+Z";handedness:"right";coordinateUnit:"mm";stated:boolean;source?:{format:string;up:"+Y"|"+Z";map:"X,-Z,Y"|"X,Y,Z";plantNorth?:string|null}};
export type SectionMm={odMm:number;wallMm:number;idMm:number;basis:"engineeringGeometry"|"dimensions"};
export type Anchor={id:string;componentId:string;role:string;pointMm:PointMm;raw:RawRecord};
export type Port={id:string;componentId:string;anchorId:string;role:string;connectsTo:string;pointMm:PointMm;raw:RawRecord};
export type Segment={id:string;componentId:string;kind:string;startAnchorId:string;endAnchorId:string;startMm:PointMm;endMm?:PointMm;lengthMm?:number;section?:SectionMm;straightEligible:boolean;raw:RawRecord};
export type Arc={startMm:PointMm;cornerMm:PointMm;endMm:PointMm;centerMm:PointMm;radiusMm:number;angleRad:number;lengthMm:number;planeNormal:PointMm};
export type Component={id:string;kind:string;label:string;section?:SectionMm;branchSection?:SectionMm;arc?:Arc;geometryStatus:"straight"|"true-elbow"|"tee"|"visual-corner-only"|"display-only"|"support";anchorIds:string[];portIds:string[];segmentIds:string[];pathsMm:PointMm[][];raw:RawRecord};
export type HostCandidate={componentId:string;segmentId:string;stationMm:number|null;confidence:string;raw:RawRecord};
export type SupportRecord={id:string;componentId:string;kind:string;pointMm:PointMm;hostCandidates:HostCandidate[];acceptedHost?:{componentId:string;segmentId:string;stationMm:number;evidence:string};rawAxis?:string|null;gap?:number|null;gapUnit:string;stiffness?:number|null;stiffnessUnit:string;additionalRestraints:RawRecord[];provenance:RawRecord;raw:RawRecord};
export type GeometryDraft={schema:"CFDEI-geometry-draft/1";id:string;revision:number;source:Source;axes:Axes;components:Component[];anchors:Anchor[];ports:Port[];segments:Segment[];supports:SupportRecord[];diagnostics:Diagnostic[];graph:RawGraph;exportLocks:string[];changes:string[]};
export type ModalScenario={geometryId:string;geometryRevision:number;span:{segmentId:string;startStationMm:number;endStationMm:number};plane:PointMm;sectionSI:{odM:number;wallM:number};materialSI:{youngPa:number;densityKgM3:number};massBasis:"dry"|"filled";fluidDensityKgM3?:number;restraintsSI:{hostId:string;stationM:number;dof:"translation"|"rotation";condition:"fixed"|"bilateral-spring";stiffnessNPerM?:number;source:string}[];mesh:{elements:number}};
export type ModalReceipt={runId:string;geometryRevision:number;scenarioRevision:number;solverRevision:string;modeHz?:number;mesh:{elements:number};residual?:number;convergence?:number;warnings:string[];status:"queued"|"running"|"cancelled"|"completed"|"unassessed"};

export class GeometryError extends Error{
 readonly diagnostic:Diagnostic;
 constructor(code:string,recordId:string,field:string,fix:string){super(`${code}: ${recordId||"UXML"} · ${field} · ${fix}`);this.diagnostic={code,severity:"error",recordId,field,fix};}
}
export function fail(code:string,id:string,field:string,fix:string):never{throw new GeometryError(code,id,field,fix);}
export const isRecord=(v:unknown):v is RawRecord=>!!v&&typeof v==="object"&&!Array.isArray(v);
export const rec=(v:unknown):RawRecord=>isRecord(v)?v:{};
export const str=(v:unknown):string=>typeof v==="string"?v:"";
export const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
export const plus=(a:PointMm,b:PointMm):PointMm=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
export const sub=(a:PointMm,b:PointMm):PointMm=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
export const scale=(a:PointMm,k:number):PointMm=>({x:a.x*k,y:a.y*k,z:a.z*k});
export const dot=(a:PointMm,b:PointMm)=>a.x*b.x+a.y*b.y+a.z*b.z;
export const cross=(a:PointMm,b:PointMm):PointMm=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
export const norm=(a:PointMm)=>Math.hypot(a.x,a.y,a.z);
export const distance=(a:PointMm,b:PointMm)=>norm(sub(a,b));
export function unit(a:PointMm){const n=norm(a);if(!Number.isFinite(n)||n<=1e-9)fail("ZERO_DIRECTION","","direction","Enter a finite nonzero direction");return scale(a,1/n);}
export const interpolate=(a:PointMm,b:PointMm,station:number)=>plus(a,scale(unit(sub(b,a)),station));
const near=(a:number,b:number,tol=.01)=>Math.abs(a-b)<=tol;
const coincident=(a:PointMm,b:PointMm)=>distance(a,b)<=.01;
const certain=new Set(["EXPLICIT_ENGINEERING","EXACT_SOURCE"]);
function point(v:unknown,id:string,field:string):PointMm{const p=rec(v);if(!finite(p.x)||!finite(p.y)||!finite(p.z))fail("POINT_INVALID",id,field,"Provide finite numeric x, y, z");return {x:p.x,y:p.y,z:p.z};}
function idOf(r:RawRecord,kind:string){const id=str(r.id);if(!id.trim())fail("ID_REQUIRED","",kind,"Provide a nonempty stable id");return id;}
function ids(v:unknown,id:string,field:string):string[]{if(!Array.isArray(v)||v.some(x=>typeof x!=="string"||!x))fail("REFERENCE_LIST_INVALID",id,field,"Provide explicit ID list");if(new Set(v).size!==v.length)fail("DUPLICATE_REFERENCE",id,field,"Remove duplicate ID references");return v as string[];}
function index<T extends {id:string}>(rows:T[],kind:string){const map=new Map<string,T>();for(const r of rows){if(map.has(r.id))fail("DUPLICATE_ID",r.id,kind,"Use unique identities within this record type");map.set(r.id,r);}return map;}
function required<T>(map:Map<string,T>,id:string,owner:string,field:string):T{const value=map.get(id);if(!value)fail("REFERENCE_MISSING",owner,field,`Resolve reference ${id||"(blank)"}`);return value;}
function optionalNumber(r:RawRecord,key:string,id:string):number|undefined{const v=r[key];if(v===null||v===undefined)return undefined;if(!finite(v))fail("DIMENSION_INVALID",id,key,"Use a finite numeric dimension");return v;}
function quantity(r:RawRecord,key:string,id:string):number|null|undefined{const v=r[key];if(v===null||v===undefined)return v;if(typeof v==="number"&&!finite(v))fail("QUANTITY_INVALID",id,key,"Non-finite support quantity");return finite(v)?v:undefined;}

export function readAxes(graph:RawGraph,diagnostics:Diagnostic[]):Axes{
 const base={stored:"PSI116_XYZ_MM",up:"+Z",handedness:"right",coordinateUnit:"mm"} as const;
 if(graph.units.coordinates!=="MM"||graph.units.length!=="MM"||graph.units.bore!=="MM")fail("UNITS_UNSUPPORTED","","units","The qualified topology uses declared MM coordinates, length and bore");
 if(graph.header.axes===undefined||graph.header.axes===null){
   const origins=[graph.header.createdBy,graph.header.purpose,...graph.sources.map(x=>x.format),...graph.mappings.map(x=>x.sourceFormat),...graph.components.flatMap(c=>Array.isArray(c.sourceRefs)?c.sourceRefs.map(r=>rec(r).format):[])];
   if(origins.some(v=>/INPUT[_-]?XML/i.test(str(v))))fail("AXES_MISSING_INPUTXML","","header.axes","InputXML-derived data must declare stored and source axes");
   diagnostics.push({code:"AXES_NOT_STATED",severity:"warning",recordId:"",field:"header.axes",fix:"Recognized legacy topology; effective Z-up mm assumption recorded, not evidence of source axes."});
   return {...base,stated:false};
 }
 const axes=rec(graph.header.axes),stored=rec(axes.stored),source=rec(axes.source);
 if(axes.version!=="uxml-axes/1")fail("AXES_VERSION_UNKNOWN","","header.axes.version","Use uxml-axes/1");
 if(Object.keys(axes).some(k=>!["version","stored","source"].includes(k))||Object.keys(stored).some(k=>!["id","up","unit"].includes(k))||Object.keys(source).some(k=>!["format","up","map","plantNorth"].includes(k)))fail("AXES_CONTRACT_UNKNOWN","","header.axes","Unsupported axes properties may affect handedness or transforms");
 if(stored.id!==base.stored||stored.up!=="+Z"||stored.unit!=="mm")fail("AXES_STORED_NOT_Z_UP","","header.axes.stored","Use canonical PSI116_XYZ_MM, +Z up, mm");
 const up=source.up,map=source.map,format=str(source.format);
 if(!format||(up!=="+Y"&&up!=="+Z")||map!==(up==="+Y"?"X,-Z,Y":"X,Y,Z"))fail("AXES_MAP_WRONG","","header.axes.source","Declare a consistent right-handed source map; never rotate already stored UXML again");
 if(source.plantNorth!==undefined&&source.plantNorth!==null&&!["+X","-X","+Y","-Y","+Z","-Z"].includes(str(source.plantNorth)))fail("AXES_NORTH_INVALID","","header.axes.source.plantNorth","Use a signed source axis or null");
 return {...base,stated:true,source:{format,up,map:map as "X,-Z,Y"|"X,Y,Z",plantNorth:source.plantNorth as string|null|undefined}};
}
export function sourceToStored(p:PointMm,up:"+Y"|"+Z"):PointMm{if(up!=="+Y"&&up!=="+Z")fail("AXES_UP_UNKNOWN","","source.up","Declare +Y or +Z");const v=point(p,"","source point");return up==="+Y"?{x:v.x,y:0-v.z,z:v.y}:{...v};}
function section(c:RawRecord,id:string,branch=false):SectionMm|undefined{
 const d=rec(c.derived),g=rec(d.engineeringGeometry),dims=rec(d.dimensions);
 const odKey=branch?"branchOdMm":"odMm",wallKey=branch?"branchWallThicknessMm":"wallThicknessMm",idKey=branch?"branchBoreMm":"boreMm";
 const go=optionalNumber(g,odKey,id),gw=optionalNumber(g,wallKey,id),do_=optionalNumber(dims,odKey,id),dw=optionalNumber(dims,wallKey,id)??(!branch?optionalNumber(dims,"wallMm",id):undefined);
 if(go!==undefined&&do_!==undefined&&!near(go,do_)||gw!==undefined&&dw!==undefined&&!near(gw,dw))fail("SECTION_CONFLICT",id,odKey,"Reconcile engineering geometry and dimensions");
 const od=go??do_,wall=gw??dw;
 if(od!==undefined&&od<=0||wall!==undefined&&wall<=0)fail("SECTION_INVALID",id,odKey,"Provide positive OD and wall");
 if(od===undefined||wall===undefined)return undefined;
 const inside=od-2*wall;if(!(inside>0))fail("SECTION_INVALID",id,wallKey,"Wall must leave a positive physical bore");
 const stated=optionalNumber(dims,idKey,id)??optionalNumber(g,idKey,id);
 if(stated!==undefined&&!near(stated,inside))fail("PHYSICAL_BORE_CONFLICT",id,idKey,"Physical bore must equal OD − 2×wall; nominal bore is not ID");
 return {odMm:od,wallMm:wall,idMm:inside,basis:go!==undefined&&gw!==undefined?"engineeringGeometry":"dimensions"};
}
export function elbowArc(ep1:PointMm,cp:PointMm,ep2:PointMm,radiusMm:number):Arc{
 if(!finite(radiusMm)||radiusMm<=0)fail("ELBOW_RADIUS_INVALID","","radiusMm","Provide positive authoritative centerline radius");
 const inVec=sub(cp,ep1),outVec=sub(ep2,cp),i=unit(inVec),o=unit(outVec),cos=Math.max(-1,Math.min(1,dot(i,o))),angle=Math.acos(cos);
 if(angle<1e-5||angle>=Math.PI-1e-5)fail("ELBOW_ANGLE_INVALID","","anchors","Provide a finite nonstraight tangent turn");
 const tangent=radiusMm*Math.tan(angle/2);
 if(!near(norm(inVec),tangent)||!near(norm(outVec),tangent))fail("ELBOW_TANGENCY_INVALID","","anchors","EP1 and EP2 must be tangent endpoints at the declared radius");
 const center=plus(ep1,scale(unit(sub(o,scale(i,cos))),radiusMm));
 if(!near(distance(center,ep2),radiusMm)||Math.abs(dot(unit(sub(ep2,center)),o))>1e-6)fail("ELBOW_CONTINUITY_INVALID","","anchors","Validate circular center and endpoint tangent");
 return {startMm:ep1,cornerMm:cp,endMm:ep2,centerMm:center,radiusMm,angleRad:angle,lengthMm:radiusMm*angle,planeNormal:unit(cross(i,o))};
}
export function arcPoints(arc:Arc,n=24){const a=sub(arc.startMm,arc.centerMm),b=cross(arc.planeNormal,a);return Array.from({length:n+1},(_,i)=>plus(arc.centerMm,plus(scale(a,Math.cos(arc.angleRad*i/n)),scale(b,Math.sin(arc.angleRad*i/n)))));}
function supportRowProblems(r:RawRecord):string[]{
 const kind=str(r.kind),frame=str(r.frame),direction=r.direction,u=r.unilateral;
 if(!kind||!["GLOBAL","PIPE"].includes(frame)||typeof u!=="boolean")return ["Declare kind, frame and one-way/two-way basis"];
 if(direction!==null&&direction!==undefined&&direction!==""&&!/^([XYZ]|AXIAL|LATERAL|LATERAL_2)[+-]?$|^CUSTOM$/.test(str(direction)))return ["Unknown direction convention"];
 if(kind==="ANCHOR"&&(direction!=null&&direction!==""||u!==false))return ["ANCHOR requires two-way and no direction"];
 if(["REST","SPRING"].includes(kind)&&(frame!=="GLOBAL"||direction!=="Z"))return ["REST/SPRING uses stored global Z"];
 if(kind==="GUIDE"&&(frame!=="PIPE"||direction!=="LATERAL"||u!==false||r.reference))return ["GUIDE requires two-way pipe lateral"];
 if(kind==="LINESTOP"&&(frame!=="PIPE"||direction!=="AXIAL"||u!==false))return ["LINESTOP requires two-way pipe axial"];
 if(kind==="RESTRAINT"&&(frame!=="GLOBAL"||(direction==="CUSTOM"?!isRecord(r.vector)||!finite(rec(r.vector).x)||!finite(rec(r.vector).y)||!finite(rec(r.vector).z)||!Math.hypot(Number(rec(r.vector).x),Number(rec(r.vector).y),Number(rec(r.vector).z)):u?!["X+","X-","Y+","Y-","Z-"].includes(str(direction)):!["X","Y"].includes(str(direction)))))return ["RESTRAINT direction disagrees with the axes contract"];
 return [];
}
export function normalizeGraph(graph:RawGraph,source:Source,id:string,revision=0,exportLocks:string[]=[],changes:string[]=[]):GeometryDraft{
 if(graph.schemaVersion!==UXML_SCHEMA||graph.profile!==UXML_PROFILE)fail("DIALECT_UNSUPPORTED","","schema/profile","Use uxml-topology-v1 UXML-TOPOLOGY-FULL");
 for(const key of sections){const seen=new Set<string>();for(const row of graph[key]){const id=str(row.id);if(id&&seen.has(id))fail("DUPLICATE_ID",id,key,"Use unique identities within this record type");if(id)seen.add(id);}}
 const diagnostics:Diagnostic[]=[];const warn=(code:string,recordId:string,field:string,fix:string)=>diagnostics.push({code,severity:"warning",recordId,field,fix});
 const axes=readAxes(graph,diagnostics);
 for(const row of graph.diagnostics){const level=str(row.severity).toLowerCase(),recordId=str(row.componentId||row.segmentId||row.anchorId||row.supportId||row.portId);diagnostics.push({code:"SOURCE_"+(str(row.code)||"DIAGNOSTIC"),severity:["fatal","error"].includes(level)?"error":"warning",recordId,field:"source diagnostic",fix:str(row.message)||"Inspect source evidence"});}
 const opaqueDependencies=graph.topologyHints.length+graph.rayEvidence.length+graph.lossContract.length;
 if(opaqueDependencies)warn("UNQUALIFIED_DEPENDENCY_RECORDS","","topologyHints/rayEvidence/lossContract","Populated dependency records retained; geometry mutation and scalar application are locked until their meaning is qualified.");
 if(source.unknownXml.length)warn("UNKNOWN_XML_RETAINED","","document","Unknown XML retained separately; edited UXML export locked");
 const rawComponents:(RawRecord&{id:string})[]=graph.components.map(r=>({...r,id:idOf(r,"component")}));
 const componentIndex=index(rawComponents,"component");
 const anchors=graph.anchors.map(raw=>{const id=idOf(raw,"anchor"),componentId=str(raw.componentId);required(componentIndex,componentId,id,"componentId");return {id,componentId,role:str(raw.role),pointMm:point(raw.point,id,"point"),raw};});
 const ai=index(anchors,"anchor");
 const ports=graph.ports.map(raw=>{const id=idOf(raw,"port"),componentId=str(raw.componentId),anchorId=str(raw.anchorId);required(componentIndex,componentId,id,"componentId");const a=required(ai,anchorId,id,"anchorId");if(a.componentId!==componentId)fail("INCIDENCE_INVALID",id,"anchorId","Port anchor must belong to its component");if(raw.point!==undefined&&raw.point!==null&&!coincident(point(raw.point,id,"point"),a.pointMm))fail("PORT_POINT_CONFLICT",id,"point","Explicit port point must match authoritative anchor");return {id,componentId,anchorId,role:str(raw.role),connectsTo:str(raw.connectsTo)||"UNSTATED",pointMm:a.pointMm,raw};});
 const pi=index(ports,"port");
 const badPorts=new Set<string>();
 for(const p of ports){if(p.connectsTo==="ENDPOINT")continue;if(p.connectsTo==="UNSTATED"){warn("PORT_CONNECTION_UNSTATED",p.id,"connectsTo","Connection not stated; do not infer a free endpoint");badPorts.add(p.id);continue;}const other=required(pi,p.connectsTo,p.id,"connectsTo");if(other.connectsTo!==p.id||!coincident(p.pointMm,other.pointMm)){warn("PORT_CONTINUITY_UNVERIFIED",p.id,"connectsTo","Connection must be reciprocal and coincident before affected geometry can be analyzed or edited");badPorts.add(p.id);badPorts.add(other.id);}}
 const grouped=<T extends {componentId:string}>(rows:T[])=>{const m=new Map<string,T[]>();for(const row of rows){const a=m.get(row.componentId);if(a)a.push(row);else m.set(row.componentId,[row]);}return m;};
 const aGroups=grouped(anchors),pGroups=grouped(ports);
 const componentSections=new Map(rawComponents.map(c=>[c.id,section(c,c.id)]));
 const segments=graph.segments.map(raw=>{
   const id=idOf(raw,"segment"),componentId=str(raw.componentId),kind=str(raw.type),startAnchorId=str(raw.startAnchorId),endAnchorId=str(raw.endAnchorId),c=required(componentIndex,componentId,id,"componentId");
   const a=required(ai,startAnchorId,id,"startAnchorId"),b=endAnchorId?required(ai,endAnchorId,id,"endAnchorId"):undefined;
   if(a.componentId!==componentId||b&&b.componentId!==componentId)fail("INCIDENCE_INVALID",id,"anchors","Segment endpoints must belong to component");
   if(!b&&kind!=="SUPPORT_ASSOCIATION")fail("REFERENCE_MISSING",id,"endAnchorId","A physical segment needs both endpoints");
   if(str(raw.supportAnchorId))required(ai,str(raw.supportAnchorId),id,"supportAnchorId");
   const explicit=optionalNumber(raw,"length",id);if(explicit!==undefined&&explicit<0)fail("DIMENSION_INVALID",id,"length","Length must be nonnegative");
   const lengthMm=b?distance(a.pointMm,b.pointMm):undefined;
   if(kind==="PIPE_AXIS"&&(!lengthMm||lengthMm<=1e-9))fail("ZERO_LENGTH",id,"anchors","Straight pipe requires distinct endpoints");
   if(kind==="PIPE_AXIS"&&explicit!==undefined&&!near(explicit,lengthMm!))fail("LENGTH_CONFLICT",id,"length","Explicit length must match anchor separation");
   const sec=componentSections.get(componentId);
   const straightEligible=kind==="PIPE_AXIS"&&str(c.normalizedType||c.type)==="PIPE"&&a.role==="EP1"&&b?.role==="EP2"&&Boolean(sec)&&!(pGroups.get(componentId)??[]).some(p=>badPorts.has(p.id));
   return {id,componentId,kind,startAnchorId,endAnchorId,startMm:a.pointMm,endMm:b?.pointMm,lengthMm,section:sec,straightEligible,raw};
 });
 const si=index(segments,"segment"),sGroups=grouped(segments);
 const components:Component[]=rawComponents.map(raw=>{
   const id=raw.id,kind=str(raw.normalizedType||raw.type).toUpperCase(),anchorIds=ids(raw.anchorIds,id,"anchorIds"),portIds=ids(raw.portIds,id,"portIds"),segmentIds=ids(raw.segmentIds,id,"segmentIds");
   const as=anchorIds.map(a=>required(ai,a,id,"anchorIds")),ps=portIds.map(p=>required(pi,p,id,"portIds")),ss=segmentIds.map(s=>required(si,s,id,"segmentIds"));
   if([...as,...ps,...ss].some(x=>x.componentId!==id)||(aGroups.get(id)??[]).some(x=>!anchorIds.includes(x.id))||(pGroups.get(id)??[]).some(x=>!portIds.includes(x.id))||(sGroups.get(id)??[]).some(x=>!segmentIds.includes(x.id)))fail("INCIDENCE_INVALID",id,"record lists","Preserve reciprocal ownership of anchors, ports and segments");
   const geom=componentSections.get(id),branch=kind==="TEE"?section(raw,id,true):undefined;
   const role=(name:string)=>as.find(a=>a.role===name)?.pointMm,ep1=role("EP1"),cp=role("CP"),ep2=role("EP2"),bp=role("BP");
   let geometryStatus:Component["geometryStatus"]="display-only",arc:Arc|undefined,pathsMm:PointMm[][]=ss.filter(s=>s.endMm&&s.kind!=="SUPPORT_ASSOCIATION").map(s=>[s.startMm,s.endMm!]);
   const portsAt=(roles:string[])=>roles.every(role=>as.some(a=>a.role===role&&ps.some(p=>p.anchorId===a.id&&!badPorts.has(p.id))));
   if(kind==="PIPE"&&ss.length===1&&ss[0].straightEligible&&portsAt(["EP1","EP2"]))geometryStatus="straight";
   else if(kind==="ELBOW"||kind==="BEND"){
     const projection=Object.keys(rec(raw.rawAttributes)).some(k=>/PIPETOOLS-ELBOW-TOLERANCE|PROJECTION/i.test(k));
     const visual=JSON.stringify(rec(raw.derived)).includes("VISUAL_CORNER_ONLY");
     if(!visual&&!projection&&geom&&ep1&&cp&&ep2&&portsAt(["EP1","EP2"])){
       try{const radius=optionalNumber(rec(raw.rawAttributes),"BEND-RADIUS-MM",id)??optionalNumber(rec(rec(raw.derived).engineeringGeometry),"radiusMm",id);if(radius===undefined)fail("ELBOW_RADIUS_INVALID",id,"radius","Provide authoritative radius");arc=elbowArc(ep1,cp,ep2,radius);const angle=optionalNumber(rec(raw.rawAttributes),"ANGLE",id);if(angle!==undefined&&!near(angle,arc.angleRad*180/Math.PI,.01))fail("ELBOW_ANGLE_CONFLICT",id,"ANGLE","Measured turn must match stated angle");geometryStatus="true-elbow";pathsMm=[arcPoints(arc)];}
       catch(e){warn("ELBOW_GEOMETRY_UNQUALIFIED",id,"anchors",String(e));arc=undefined;}
     }
     if(!arc){geometryStatus="visual-corner-only";if(ep1&&cp&&ep2)pathsMm=[[ep1,cp,ep2]];warn("VISUAL_CORNER_ONLY",id,"engineeringGeometry","Raw angles/radii alone do not qualify a true elbow; no solver or native use");}
   }else if(kind==="TEE"){
     if(ep1&&cp&&ep2&&bp){pathsMm=[[ep1,cp,ep2],[cp,bp]];
       if(geom&&branch&&distance(ep1,cp)>1e-9&&distance(ep2,cp)>1e-9&&distance(bp,cp)>1e-9&&dot(unit(sub(cp,ep1)),unit(sub(ep2,cp)))>1-1e-6&&Math.abs(dot(unit(sub(cp,ep1)),unit(sub(bp,cp))))<1e-6&&portsAt(["EP1","EP2","BP"]))geometryStatus="tee";
       else warn("TEE_GEOMETRY_UNQUALIFIED",id,"branch","Require authoritative branch OD/wall, orthogonal branch and connected run anchors/ports");
     }
   }else if(kind==="SUPPORT")geometryStatus="support";
   if(geometryStatus==="display-only"&&kind!=="EQUIPMENT"&&kind!=="NOZZLE")warn("DISPLAY_ONLY_COMPONENT",id,"geometry","Visible for context; excluded from affected solver operations");
   for(const link of (Array.isArray(rec(raw.derived).engineeringTopologyLinks)?rec(raw.derived).engineeringTopologyLinks as unknown[]:[])){
     const refs=rec(link).anchorIds;if(!Array.isArray(refs)||refs.length<2)fail("REFERENCE_LIST_INVALID",id,"engineeringTopologyLinks","Use explicit linked anchor IDs");
     const pts=refs.map(x=>required(ai,str(x),id,"engineeringTopologyLinks"));if(pts.some(x=>!coincident(x.pointMm,pts[0].pointMm)))warn("TOPOLOGY_LINK_UNQUALIFIED",id,"engineeringTopologyLinks","Linked anchors do not coincide; no affected edits");
   }
   return {id,kind,label:str(raw.name)||id,section:geom,branchSection:branch,arc,geometryStatus,anchorIds,portIds,segmentIds,pathsMm,raw};
 });
 const ci=index(components,"component");
 for(const s of segments)if(ci.get(s.componentId)?.geometryStatus!=="straight")s.straightEligible=false;
 const supports=graph.supports.map(raw=>{
   const id=idOf(raw,"support"),componentId=str(raw.componentId),component=required(ci,componentId,id,"componentId"),anchor=required(ai,str(raw.supportAnchorId),id,"supportAnchorId");
   if(anchor.componentId!==componentId||component.raw.supportId!==id)fail("INCIDENCE_INVALID",id,"supportAnchorId","Support anchor/component must agree with support record");
   const restraint=rec(raw.restraint),kind=str(raw.supportKind)||str(restraint.kind);
   const extra=restraint.additionalRestraints;if(extra!==undefined&&(!Array.isArray(extra)||extra.some(x=>!isRecord(x))))fail("RESTRAINT_INVALID",id,"additionalRestraints","Provide explicit restraint rows");
   const additionalRestraints=(extra??[]) as RawRecord[];
   for(const [i,row] of [restraint,...additionalRestraints].entries()){for(const problem of supportRowProblems(row))warn("RESTRAINT_UNQUALIFIED",id,`restraint[${i}]`,problem);for(const q of ["gap","stiffness"]){const value=quantity(row,q,id);if(row[q]!=null&&(value===undefined||value!==null&&value<0))warn("SUPPORT_QUANTITY_UNRESOLVED",id,q,"Nonstandard or sentinel source quantity retained raw; not a structural restraint value");}}
   const rawHosts=raw.hostCandidates??[];if(!Array.isArray(rawHosts)||rawHosts.some(x=>!isRecord(x)))fail("HOST_LIST_INVALID",id,"hostCandidates","Use explicit host candidates");
   const hostCandidates=(rawHosts as RawRecord[]).map(h=>{const componentId=str(h.componentId),segmentId=str(h.segmentId);required(ci,componentId,id,"host.componentId");if(segmentId){const seg=required(si,segmentId,id,"host.segmentId");if(seg.componentId!==componentId)fail("INCIDENCE_INVALID",id,"host.segmentId","Host segment must belong to host component");}const stationMm=h.stationMm===null||h.stationMm===undefined?null:optionalNumber(h,"stationMm",id)!;return {componentId,segmentId,stationMm,confidence:str(h.confidence),raw:h};});
   const accepted=hostCandidates.filter(h=>certain.has(h.confidence));let acceptedHost:SupportRecord["acceptedHost"];
   if(accepted.length===1){const h=accepted[0],seg=si.get(h.segmentId);if(seg?.straightEligible&&seg.endMm&&h.stationMm!==null&&h.stationMm>=0&&h.stationMm<=seg.lengthMm!&&distance(interpolate(seg.startMm,seg.endMm,h.stationMm),anchor.pointMm)<=1e-6)acceptedHost={componentId:h.componentId,segmentId:h.segmentId,stationMm:h.stationMm,evidence:h.confidence};}
   if(!acceptedHost)warn("SUPPORT_HOST_UNRESOLVED",id,"hostCandidates","Require exactly one certain straight host and in-range station matching its source anchor");
   return {id,componentId,kind,pointMm:anchor.pointMm,hostCandidates,acceptedHost,rawAxis:restraint.direction===null?null:str(restraint.direction)||undefined,gap:quantity(restraint,"gap",id),gapUnit:str(restraint.gapUnit)||str(rec(restraint.units).gap)||"mm",stiffness:quantity(restraint,"stiffness",id),stiffnessUnit:str(restraint.stiffnessUnit)||str(rec(restraint.units).stiffness)||"N/mm",additionalRestraints,provenance:{rawSource:component.raw.sourceRefs,restraint},raw};
 });
 index(supports,"support");
 const supportIds=new Set(supports.map(s=>s.id));for(const c of components)if(str(c.raw.supportId)&&!supportIds.has(str(c.raw.supportId)))fail("REFERENCE_MISSING",c.id,"supportId","Resolve component support record");
 const assumptions=[...(axes.stated?[]:["AXES_NOT_STATED: legacy topology treated as stored Z-up mm"]), "Source axes are provenance only; stored coordinates are not transformed again.", "Geometry/support records are not solver constraints."];
 return {schema:"CFDEI-geometry-draft/1",id,revision,source:{...source,assumptions},axes,components,anchors,ports,segments,supports,diagnostics,graph,exportLocks:[...new Set([...exportLocks,...(source.unknownXml.length?["Unknown populated XML is retained but edited UXML cannot be reconstructed safely."]:[]),...(opaqueDependencies?["Populated topology/ray/loss dependency records have not been qualified for edited UXML."]:[])])],changes};
}
