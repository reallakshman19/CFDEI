import {type GeometryDraft,type RawGraph,type RawRecord,type SectionMm,type Segment,type PointMm,normalizeGraph,fail,finite,rec,str,unit,sub,plus,scale,dot,distance,interpolate,elbowArc} from "./model.ts";
type Endpoint="EP1"|"EP2";
export type FitSpanSelection={geometryId:string;geometryRevision:number;sourceSha256:string;segmentId:string;startStationMm:number;endStationMm:number;startSupportId?:string;endSupportId?:string;spanMm:number;section:SectionMm};
export type SupportEdit={kind:"REST"|"GUIDE"|"LINESTOP"|"ANCHOR"|"SPRING";stationMm:number;unilateral:boolean;gap?:number|null;stiffness?:number|null};
const exact=(graph:RawGraph,key:"components"|"anchors"|"ports"|"segments"|"supports",id:string)=>graph[key].find(x=>x.id===id)??fail("REFERENCE_MISSING",id,key,"Select an existing record");
function straight(d:GeometryDraft,id:string):Segment&{section:SectionMm;endMm:PointMm;lengthMm:number}{
 const s=d.segments.find(x=>x.id===id);if(!s?.straightEligible||!s.section||!s.endMm||!s.lengthMm)fail("STRAIGHT_SPAN_UNQUALIFIED",id,"segment","Select an explicit uniform straight pipe with authoritative section and incidence");
 return s as Segment&{section:SectionMm;endMm:PointMm;lengthMm:number};
}
function validSection(odMm:number,wallMm:number):SectionMm{
 if(!finite(odMm)||!finite(wallMm)||odMm<=0||wallMm<=0||odMm<=2*wallMm)fail("SECTION_INVALID","","OD/wall","Enter positive OD and wall with OD > 2×wall");
 return {odMm,wallMm,idMm:odMm-2*wallMm,basis:"engineeringGeometry"};
}
function validLength(v:number,field="length"){if(!finite(v)||v<=.000001)fail("ZERO_LENGTH","",field,"Enter a positive finite length");return v;}
function validPoint(p:PointMm){if(!finite(p.x)||!finite(p.y)||!finite(p.z))fail("POINT_INVALID","","endpoint","Enter finite coordinates");return p;}
export const dependencyLocked=(d:GeometryDraft)=>Boolean(d.source.unknownXml.length||d.graph.topologyHints.length||d.graph.rayEvidence.length||d.graph.lossContract.length);
function revise(d:GeometryDraft,g:RawGraph,change:string,locks:string[]=[]){if(dependencyLocked(d))fail("UNKNOWN_XML_EDIT_LOCKED",d.id,"document","Unknown populated XML records prevent safe affected edits; retain original and inspect draft");return normalizeGraph(g,d.source,d.id,d.revision+1,[...d.exportLocks,...locks],[...d.changes,change]);}
function unknownEditLock(r:RawRecord){return Object.keys(rec(r.rawAttributes)).some(k=>!["CFDEI-DRAFT","CII-ELEMENT-TYPE"].includes(k));}
function linkedAnchors(d:GeometryDraft,anchorId:string){
 return d.components.some(c=>Array.isArray(rec(c.raw.derived).engineeringTopologyLinks)&&(rec(c.raw.derived).engineeringTopologyLinks as unknown[]).some(l=>{
   const refs=rec(l).anchorIds;return Array.isArray(refs)&&refs.includes(anchorId)&&refs.length>1;
 }));
}
function endpoint(d:GeometryDraft,s:Segment&{endMm:PointMm},side:Endpoint){
 const anchorId=side==="EP1"?s.startAnchorId:s.endAnchorId,p=side==="EP1"?s.startMm:s.endMm;
 const linked=d.ports.filter(q=>q.anchorId===anchorId);const port=linked[0];
 const foreign=d.ports.some(q=>q.componentId!==s.componentId&&distance(q.pointMm,p)<=.01);
 if(linked.length!==1||port.connectsTo!=="ENDPOINT"||foreign||linkedAnchors(d,anchorId))fail("ENDPOINT_NOT_FREE",anchorId,"connection","Only an unconnected explicit endpoint may be extended or moved");
 return {anchorId,point:p,port,direction:unit(side==="EP1"?sub(s.startMm,s.endMm):sub(s.endMm,s.startMm))};
}
export function fitSpan(d:GeometryDraft,segmentId:string,startSupportId?:string,endSupportId?:string):FitSpanSelection{
 if(dependencyLocked(d))fail("UNKNOWN_XML_ANALYSIS_LOCKED",d.id,"document","Resolve unsupported populated XML before using the supplied geometry");
 const s=straight(d,segmentId);const related=new Set([s.id,s.componentId,s.startAnchorId,s.endAnchorId,...d.ports.filter(p=>p.componentId===s.componentId).map(p=>p.id)]);
 if(d.diagnostics.some(x=>x.severity==="error"&&(!x.recordId||related.has(x.recordId))))fail("SOURCE_GEOMETRY_BLOCKED",segmentId,"diagnostics","Resolve the source diagnostic affecting the selected geometry");
 let a=0,b=s.lengthMm;
 if(Boolean(startSupportId)!==Boolean(endSupportId))fail("SPAN_SUPPORT_PAIR",segmentId,"supports","Choose two distinct accepted support stations, or explicitly use the whole straight segment");
 if(startSupportId&&endSupportId){
   let first=d.supports.find(x=>x.id===startSupportId)?.acceptedHost,last=d.supports.find(x=>x.id===endSupportId)?.acceptedHost;
   if(first?.segmentId!==segmentId||last?.segmentId!==segmentId||startSupportId===endSupportId)fail("SPAN_SUPPORT_UNRESOLVED",segmentId,"supports","Choose two accepted stations on the selected straight pipe");
   a=Math.min(first.stationMm,last.stationMm);b=Math.max(first.stationMm,last.stationMm);
 }
 validLength(b-a,"selected span");
 return {geometryId:d.id,geometryRevision:d.revision,sourceSha256:d.source.sha256,segmentId,startStationMm:a,endStationMm:b,startSupportId,endSupportId,spanMm:b-a,section:s.section};
}
export function editStraight(d:GeometryDraft,segmentId:string,odMm:number,wallMm:number,lengthMm:number):GeometryDraft{
 const s=straight(d,segmentId),sec=validSection(odMm,wallMm);validLength(lengthMm);const g=structuredClone(d.graph),c=exact(g,"components",s.componentId);
 const geometryChanged=Math.abs(sec.odMm-s.section.odMm)>1e-9||Math.abs(sec.wallMm-s.section.wallMm)>1e-9;
 const lengthChanged=Math.abs(lengthMm-s.lengthMm)>1e-7;const locks:string[]=[];
 if(!geometryChanged&&!lengthChanged)return d;
 if(geometryChanged){
   // An explicit draft override updates typed engineering dimensions, never
   // rewrites source catalogue or nominal bore records as if they were new evidence.
   const derived=rec(c.derived);c.derived={...derived,engineeringGeometry:{...rec(derived.engineeringGeometry),odMm,wallThicknessMm:wallMm},dimensions:{...rec(derived.dimensions),odMm,wallMm,wallThicknessMm:wallMm,boreMm:sec.idMm},cfdeiDraftOverride:{odMm,wallMm,idMm:sec.idMm,basis:"USER_ENTERED"}};
   if(unknownEditLock(c))locks.push(`${s.componentId}: edited catalogue/source dimensions require receiver mapping; use geometry JSON.`);
 }
 if(lengthChanged){
   const e=endpoint(d,s,"EP2");
   if(d.supports.some(q=>q.acceptedHost?.segmentId===segmentId&&q.acceptedHost.stationMm>lengthMm))fail("SUPPORT_STATION_OUTSIDE",segmentId,"length","Move the affected support before shortening this segment");
   exact(g,"anchors",e.anchorId).point=validPoint(plus(s.startMm,scale(unit(sub(s.endMm,s.startMm)),lengthMm)));
   exact(g,"segments",segmentId).length=lengthMm;
   if(unknownEditLock(c))locks.push(`${s.componentId}: endpoint edit may affect original source geometry; use draft JSON.`);
 }
 return revise(d,g,`Edited straight ${segmentId}: OD ${odMm}, wall ${wallMm}, length ${lengthMm} mm`,locks);
}
function newId(d:GeometryDraft,g:RawGraph,prefix:string){
 const used=new Set(g.components.map(x=>x.id));let id=`${d.id}:draft:${prefix}:${d.revision+1}`;for(let n=2;used.has(id);n++)id=`${d.id}:draft:${prefix}:${d.revision+1}:${n}`;return id;
}
function createComponent(g:RawGraph,id:string,kind:string,host:RawRecord,sec:SectionMm,rawAttributes:RawRecord={},branch?:{section:SectionMm;nominalBore:number}){
 const bore=host.bore;if(!finite(bore)||bore<=0)fail("NOMINAL_BORE_REQUIRED",id,"bore","Host must declare nominal bore; it is not inferred from OD or physical ID");
 const geometry:RawRecord={odMm:sec.odMm,wallThicknessMm:sec.wallMm};if(branch)Object.assign(geometry,{branchOdMm:branch.section.odMm,branchWallThicknessMm:branch.section.wallMm});
 const c:RawRecord={id,type:kind,normalizedType:kind,name:id,sourceRefs:[],pipelineRef:str(host.pipelineRef),lineKey:str(host.lineKey),refNo:"",seqNo:"",bore,boreUnit:"MM",sizeRaw:String(bore),branchBore:branch?.nominalBore??null,skey:"",ca:{},rawAttributes:{"CFDEI-DRAFT":true,...rawAttributes},normalized:{type:kind,nps:String(bore)},derived:{bore,branchBore:branch?.nominalBore??null,engineeringGeometry:geometry,dimensions:{odMm:sec.odMm,wallMm:sec.wallMm,wallThicknessMm:sec.wallMm,boreMm:sec.idMm},sourceAnchorRolesExplicit:true},anchorIds:[],portIds:[],segmentIds:[],supportId:"",confidence:"EXACT_SOURCE",diagnostics:[]};
 g.components.push(c);return c;
}
function pushId(c:RawRecord,field:string,id:string){(c[field] as string[]).push(id);}
function anchor(g:RawGraph,c:RawRecord,role:string,p:PointMm){const id=c.id+":"+role;g.anchors.push({id,componentId:c.id,role,point:validPoint(p),sourceField:role,confidence:"EXACT_SOURCE",fallbackLevel:"",derivationMethod:"CFDEI_DRAFT",diagnostics:[]});pushId(c,"anchorIds",id);return id;}
function port(g:RawGraph,c:RawRecord,role:string,anchorRole:string,bore:unknown){const id=c.id+":"+role;g.ports.push({id,componentId:c.id,anchorId:c.id+":"+anchorRole,role,bore,connectsTo:"ENDPOINT",maxDegree:1,diagnostics:[]});pushId(c,"portIds",id);return id;}
function segment(g:RawGraph,c:RawRecord,kind:string,from:string,to:string,length:number|null,suffix="SEG"){const id=c.id+":"+suffix;g.segments.push({id,componentId:c.id,type:kind,startAnchorId:c.id+":"+from,endAnchorId:to?c.id+":"+to:"",supportAnchorId:"",bore:c.bore,length,lengthUnit:"MM",diagnostics:[]});pushId(c,"segmentIds",id);return id;}
function connect(g:RawGraph,a:string,b:string){const x=exact(g,"ports",a),y=exact(g,"ports",b);if(x.connectsTo!=="ENDPOINT"||y.connectsTo!=="ENDPOINT")fail("ENDPOINT_NOT_FREE",a,"connectsTo","Connect only two free ports");x.connectsTo=b;y.connectsTo=a;}
export function addStraight(d:GeometryDraft,segmentId:string,side:Endpoint,endMm:PointMm):GeometryDraft{
 const s=straight(d,segmentId),e=endpoint(d,s,side),L=validLength(distance(e.point,validPoint(endMm)));
 const direction=unit(sub(endMm,e.point));
 // A sharp change is a separate elbow operation, never a bent pipe hidden in a straight edit.
 if(dot(direction,e.direction)<1-1e-6)fail("STRAIGHT_CONTINUITY",segmentId,"endpoint","Extend along the outgoing host tangent; use Add elbow for a change of direction");
 const g=structuredClone(d.graph),id=newId(d,g,"pipe"),host=exact(g,"components",s.componentId),c=createComponent(g,id,"PIPE",host,s.section);
 anchor(g,c,"EP1",e.point);anchor(g,c,"EP2",endMm);const inId=port(g,c,"PIPE_END_1","EP1",c.bore);port(g,c,"PIPE_END_2","EP2",c.bore);segment(g,c,"PIPE_AXIS","EP1","EP2",L);connect(g,e.port.id,inId);
 return revise(d,g,`Added straight ${id} at ${e.anchorId}`);
}
export function addElbow(d:GeometryDraft,segmentId:string,side:Endpoint,outDirection:PointMm,radiusMm:number):GeometryDraft{
 const s=straight(d,segmentId),e=endpoint(d,s,side),out=unit(validPoint(outDirection)),ang=Math.acos(Math.max(-1,Math.min(1,dot(e.direction,out))));
 if(!finite(radiusMm)||radiusMm<=s.section.odMm/2||ang<1e-5||ang>=Math.PI-1e-5)fail("ELBOW_INVALID",segmentId,"radius/direction","Provide a radius larger than OD/2 and a nonstraight, nonreversing outgoing direction");
 const tangent=radiusMm*Math.tan(ang/2),cp=plus(e.point,scale(e.direction,tangent)),ep2=plus(cp,scale(out,tangent)),arc=elbowArc(e.point,cp,ep2,radiusMm);
 const g=structuredClone(d.graph),id=newId(d,g,"elbow"),c=createComponent(g,id,"ELBOW",exact(g,"components",s.componentId),s.section,{"BEND-RADIUS-MM":radiusMm,ANGLE:arc.angleRad*180/Math.PI});
 anchor(g,c,"EP1",e.point);anchor(g,c,"CP",cp);anchor(g,c,"EP2",ep2);const p=port(g,c,"BEND_END_1","EP1",c.bore);port(g,c,"BEND_END_2","EP2",c.bore);segment(g,c,"BEND_CHORD","EP1","EP2",distance(e.point,ep2));connect(g,e.port.id,p);
 return revise(d,g,`Added verified tangent elbow ${id} (geometry only)`);
}
export function addTee(d:GeometryDraft,segmentId:string,side:Endpoint,branchDir:PointMm,runHalfMm:number,branchLengthMm:number,branchOdMm:number,branchWallMm:number,branchNominalBore:number):GeometryDraft{
 const s=straight(d,segmentId),e=endpoint(d,s,side),b=unit(validPoint(branchDir)),branch=validSection(branchOdMm,branchWallMm);
 validLength(runHalfMm,"run half-length");validLength(branchLengthMm,"branch length");
 if(Math.abs(dot(e.direction,b))>1e-6||!finite(branchNominalBore)||branchNominalBore<=0)fail("TEE_INVALID",segmentId,"branch","Provide perpendicular branch direction and explicit positive nominal branch bore");
 const cp=plus(e.point,scale(e.direction,runHalfMm)),ep2=plus(cp,scale(e.direction,runHalfMm)),bp=plus(cp,scale(b,branchLengthMm));
 const g=structuredClone(d.graph),id=newId(d,g,"tee"),c=createComponent(g,id,"TEE",exact(g,"components",s.componentId),s.section,{}, {section:branch,nominalBore:branchNominalBore});
 anchor(g,c,"EP1",e.point);anchor(g,c,"CP",cp);anchor(g,c,"EP2",ep2);anchor(g,c,"BP",bp);
 const p=port(g,c,"TEE_RUN_IN","EP1",c.bore);port(g,c,"TEE_RUN_OUT","EP2",c.bore);port(g,c,"TEE_BRANCH_OUT","BP",branchNominalBore);segment(g,c,"TEE_MAIN_RUN","EP1","EP2",2*runHalfMm);connect(g,e.port.id,p);
 return revise(d,g,`Added explicit tee branch ${id} (geometry only; no solver volume)`);
}
function station(d:GeometryDraft,segmentId:string,stationMm:number){const s=straight(d,segmentId);if(!finite(stationMm)||stationMm<0||stationMm>s.lengthMm)fail("SUPPORT_STATION_OUTSIDE",segmentId,"stationMm","Station must lie within the selected straight segment from EP1");return {s,pointMm:interpolate(s.startMm,s.endMm,stationMm)};}
function newRestraint(input:SupportEdit):RawRecord{
 const {kind,unilateral,gap,stiffness}=input;
 if(!["REST","GUIDE","LINESTOP","ANCHOR","SPRING"].includes(kind))fail("SUPPORT_KIND_UNSUPPORTED","","kind","Choose an explicit supported source family");
 if((kind==="GUIDE"||kind==="LINESTOP"||kind==="ANCHOR")&&unilateral)fail("SUPPORT_DIRECTION_INVALID","","unilateral","This family requires a two-way declaration");
 if(gap!==undefined&&gap!==null&&(!finite(gap)||gap<0)||stiffness!==undefined&&stiffness!==null&&(!finite(stiffness)||stiffness<0))fail("QUANTITY_INVALID","","gap/stiffness","Provide optional nonnegative mm and N/mm or null");
 return {kind,frame:kind==="GUIDE"||kind==="LINESTOP"?"PIPE":"GLOBAL",direction:kind==="GUIDE"?"LATERAL":kind==="LINESTOP"?"AXIAL":kind==="ANCHOR"?null:"Z",unilateral,...(gap===undefined?{}:{gap}),...(stiffness===undefined?{}:{stiffness})};
}
export function addSupport(d:GeometryDraft,segmentId:string,input:SupportEdit):GeometryDraft{
 const {s,pointMm}=station(d,segmentId,input.stationMm),restraint=newRestraint(input),g=structuredClone(d.graph),id=newId(d,g,"support"),host=exact(g,"components",s.componentId);
 const c:RawRecord={id,type:"SUPPORT",normalizedType:"SUPPORT",name:id,sourceRefs:[],pipelineRef:host.pipelineRef??"",lineKey:host.lineKey??"",refNo:"",seqNo:"",bore:null,boreUnit:"MM",branchBore:null,sizeRaw:"",skey:"",ca:{},rawAttributes:{"CFDEI-DRAFT":true},normalized:{type:"SUPPORT",supportKind:input.kind},derived:{sourceAnchorRolesExplicit:true},anchorIds:[],portIds:[],segmentIds:[],supportId:id+":SUPPORT",confidence:"EXACT_SOURCE",diagnostics:[]};
 g.components.push(c);const supportAnchorId=anchor(g,c,"SUPPORT_POINT",pointMm);segment(g,c,"SUPPORT_ASSOCIATION","SUPPORT_POINT","",null);
 g.supports.push({id:c.supportId,componentId:id,supportAnchorId,supportKind:input.kind,hostCandidates:[{componentId:s.componentId,segmentId:s.id,stationMm:input.stationMm,distanceMm:0,confidence:"EXPLICIT_ENGINEERING"}],restraint,diagnostics:[]});
 return revise(d,g,`Added user-declared support ${id} at ${input.stationMm} mm; no structural boundary condition`);
}
export function moveSupport(d:GeometryDraft,supportId:string,segmentId:string,stationMm:number):GeometryDraft{
 const q=d.supports.find(s=>s.id===supportId);if(!q)fail("REFERENCE_MISSING",supportId,"support","Choose a support record");
 const {s,pointMm}=station(d,segmentId,stationMm),g=structuredClone(d.graph),raw=exact(g,"supports",supportId),c=exact(g,"components",q.componentId);
 exact(g,"anchors",str(raw.supportAnchorId)).point=pointMm;raw.hostCandidates=[{componentId:s.componentId,segmentId:s.id,stationMm,distanceMm:0,confidence:"EXPLICIT_ENGINEERING"}];c.pipelineRef=exact(g,"components",s.componentId).pipelineRef??"";
 const locks=unknownEditLock(c)?[`${supportId}: original source support metadata not qualified for edited UXML; use geometry JSON.`]:[];
 return revise(d,g,`Moved support ${supportId} to ${s.id} station ${stationMm} mm; original restraint rows retained`,locks);
}
export function undoGeometry(current:GeometryDraft,previous:GeometryDraft){return normalizeGraph(previous.graph,previous.source,previous.id,current.revision+1,previous.exportLocks,[...previous.changes,"Undo draft edit"]);}
