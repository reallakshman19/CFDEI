// Blank, source-independent piping authoring. Exact node identity, not proximity,
// creates port connections. The neutral UXML export is a newly authored model.
import {normalizeGraph,rec,sections,UXML_PROFILE,UXML_SCHEMA,elbowArc,plus,sub,scale,dot,norm,unit,distance,interpolate,type GeometryDraft,type PointMm,type RawGraph,type RawRecord,type Source} from './model.ts';
import {validateCatalogueProfile,validateCatalogueComponent,catalogueAttributes,type CatalogueBinding} from './authorCatalogue.ts';
import {validateSupportMetadata,type SupportOrientation,type SupportTemplate} from './authorSupportCatalogue.ts';
import type {AuthorRepairReceipt} from './authorTopologyRepair.ts';
import {validateOperatingProvenance,type OperatingProvenance} from './authorOperatingData.ts';
import {writeEditedUxml} from './write.ts';
import {buildSourceSpatialTopology} from '../../workspace/sourceSpatialTopology.ts';
import {assertExactLargeAuthorDraft,type LargeAuthorRecipe} from './largeAuthoringRecipe.ts';
export const AUTHORING_LIMITS={joints:1000,components:1500} as const;
export function assertAuthoringEnvelope(d:Pick<AuthorDraft,'nodes'|'components'>){
 if(!Array.isArray(d.nodes)||!Array.isArray(d.components))throw Error('Invalid authored geometry arrays');
 if(d.nodes.length>AUTHORING_LIMITS.joints)throw Error('Authoring envelope of 1,000 exact joints exceeded; no silent subset');
 if(d.components.length>AUTHORING_LIMITS.components)throw Error('Authoring envelope of 1,500 components exceeded; no silent subset');
}
export const componentKinds=['PIPE','ELBOW','TEE','REDUCER','FLANGE','GASKET','VALVE','OLET','CAP','BLIND_FLANGE','ECCENTRIC_REDUCER','COUPLING','UNION','STRAINER','ORIFICE','EXPANSION_JOINT','INSTRUMENT','LINE_BLANK','CROSS','EQUIPMENT','NOZZLE','RIGID'] as const;
export type ComponentKind=typeof componentKinds[number];
export const terminalKinds:ComponentKind[]=['CAP','BLIND_FLANGE'];
export const specialtyKinds:ComponentKind[]=['CAP','BLIND_FLANGE','ECCENTRIC_REDUCER','COUPLING','UNION','STRAINER','ORIFICE','EXPANSION_JOINT','INSTRUMENT','LINE_BLANK','CROSS'];
export const supportKinds=['ANCHOR','REST','GUIDE','LINESTOP','SPRING','HOLDDOWN','LIMITSTOP','SPRINGHANGER','RESTRAINT'] as const;
export type SupportKind=typeof supportKinds[number];
export const fittingDimensions:Partial<Record<ComponentKind,string[]>>={FLANGE:['flangeOdMm','flangeThicknessMm','flangeBoreMm','flangeHubBaseOdMm','flangeHubEndOdMm','flangeHubLengthMm','flangeBoltCircleMm','flangeBoltHoleMm','flangeBoltCount'],GASKET:['gasketOdMm','gasketBoreMm','gasketThicknessMm','gasketPitchDiaMm','gasketWidthMm','gasketLandingIdMm','gasketLandingOdMm'],VALVE:['faceToFaceMm','valveOverallHeightMm','valveHandwheelDiaMm'],OLET:['oletHeightMm','oletOdMm','oletHoleMm'],CAP:['overallLengthMm','bodyOdMm'],BLIND_FLANGE:['overallLengthMm','flangeOdMm','flangeBoltCircleMm','flangeBoltHoleMm','flangeBoltCount'],ECCENTRIC_REDUCER:['axialLengthMm','eccentricOffsetMm'],COUPLING:['overallLengthMm','bodyOdMm'],UNION:['overallLengthMm','bodyOdMm'],STRAINER:['overallLengthMm','bodyOdMm','branchHeightMm'],ORIFICE:['overallLengthMm','bodyOdMm','orificeBoreMm'],EXPANSION_JOINT:['overallLengthMm','bodyOdMm','ratedStrokeMm'],INSTRUMENT:['overallLengthMm','bodyOdMm'],LINE_BLANK:['overallLengthMm','bodyOdMm','boreMm','centerToCenterMm','webWidthMm','webThicknessMm'],CROSS:['bodyOdMm'],EQUIPMENT:['diameterMm','lengthMm'],NOZZLE:['nozzleProjectionMm','flangeOdMm']};
export type AuthorProfile={id:string;description:string;geometryOnly?:boolean;geometryUnknownOperating?:boolean;odMm:number;wallMm:number;nominalBoreMm:number;material:string;temperatureC:number;pressureKPa:number;metalDensity:number;fluidDensity:number;insulationMm:number;insulationDensity:number;corrosionMm:number;nps?:string;schedule?:string;pressureClass?:string;facing?:string;catalogue?:CatalogueBinding;operatingProvenance?:OperatingProvenance};
export type AuthorNode={id:string}&PointMm;
export type EquipmentMeta={equipmentType:'VESSEL'|'HEAT_EXCHANGER'|'PUMP'|'COMPRESSOR'|'TANK';orientation:'VERTICAL'|'HORIZONTAL';tag:string;designPressureKPa?:number;designTempC?:number};
export type NozzleMeta={equipmentId:string;nozzleTag:string;nps?:string;pressureClass?:string;facing?:string};
export type AuthorComponent={id:string;kind:ComponentKind;line:string;profileId:string;secondaryProfileId:string;from:string;center:string;to:string;branch:string;branchOpposite?:string;elbowRepresentation?:'visual-corner'|'true-arc';radiusMm:number|null;angleDeg:number|null;dryMassKg:number|null;hostPipeId:string;hostStationMm:number|null;dimensions:Record<string,number>;matingFace:string;equipmentMeta?:EquipmentMeta;nozzleMeta?:NozzleMeta;catalogue?:CatalogueBinding};
export type AuthorSupportRow={kind:SupportKind;frictionCoefficient?:number|null;unilateral:boolean;gapMm:number|null;stiffnessNPerMm:number|null;springRateNPerMm:number|null;orientation?:SupportOrientation;template?:SupportTemplate;travelMm?:number;coldLoadN?:number};
export type AuthorSupport={id:string;hostPipeId:string;stationMm:number;rows:AuthorSupportRow[]};
export type AuthorDraft={schema:'CFDEI-piping-authoring/1';name:string;basis:string;revision:number;nodes:AuthorNode[];profiles:AuthorProfile[];components:AuthorComponent[];supports:AuthorSupport[];topologyRepairs?:AuthorRepairReceipt[]};
export const blankAuthorDraft=():AuthorDraft=>({schema:'CFDEI-piping-authoring/1',name:'New piping model',basis:'',revision:0,nodes:[],profiles:[],components:[],supports:[]});
export const blankAuthorComponent=(kind:ComponentKind='PIPE'):AuthorComponent=>({id:'',kind,line:'',profileId:'',secondaryProfileId:'',from:'',center:'',to:'',branch:'',radiusMm:null,angleDeg:null,dryMassKg:null,hostPipeId:'',hostStationMm:null,dimensions:{},matingFace:''});
export const isTrueArcElbow=(c:Pick<AuthorComponent,'kind'|'elbowRepresentation'|'from'|'center'|'to'>)=>c.kind==='ELBOW'&&(c.elbowRepresentation==='true-arc'||Boolean(c.from&&c.to&&c.center));
const eps=1e-6,fail=(s:string):never=>{throw Error(s)},finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x),pos=(x:unknown):x is number=>finite(x)&&x>0,nonneg=(x:unknown):x is number=>finite(x)&&x>=0,near=(a:number,b:number)=>Math.abs(a-b)<=eps*Math.max(1,Math.abs(a),Math.abs(b));
const idValid=(id:string)=>/^[A-Za-z0-9_.-]{1,80}$/.test(id);
function uniqueId(id:string,used:{id:string}[],label:string){if(!idValid(id)||used.some(x=>x.id===id))fail('Enter a unique '+label+' ID (letters, digits, dot, dash, underscore)')}
function requireId<T extends {id:string}>(rows:T[],id:string,label:string):T{const v=rows.find(x=>x.id===id);if(!v)throw Error('Choose a valid '+label+' '+id);return v}
const node=(d:AuthorDraft,id:string)=>requireId(d.nodes,id,'joint'),prof=(d:AuthorDraft,id:string)=>requireId(d.profiles,id,'profile'),comp=(d:AuthorDraft,id:string)=>requireId(d.components,id,'component');
function revise(d:AuthorDraft,patch:Partial<AuthorDraft>):AuthorDraft{return {...d,...patch,revision:d.revision+1}}
export function addAuthorNode(d:AuthorDraft,n:AuthorNode){uniqueId(n.id,d.nodes,'joint');if(![n.x,n.y,n.z].every(finite)||[n.x,n.y,n.z].some(x=>Math.abs(x)>1e8))fail('Enter exact finite XYZ mm within the drawing envelope');if(d.nodes.length>=AUTHORING_LIMITS.joints)fail('Authoring envelope of 1,000 exact joints exceeded');return revise(d,{nodes:[...d.nodes,{...n}]})}
function validateProfile(p:AuthorProfile){if(p.geometryUnknownOperating&&(!p.geometryOnly||[p.temperatureC,p.pressureKPa,p.fluidDensity,p.insulationMm,p.insulationDensity,p.corrosionMm].some(x=>x!==0)))fail('Unknown operating metadata is permitted only for explicit geometry-only profiles with internal unset sentinels');validateCatalogueProfile(p);validateOperatingProvenance(p);if(!p.description.trim()||(!p.geometryOnly&&(!p.material.trim()||!pos(p.metalDensity)))||(p.geometryOnly&&(!finite(p.metalDensity)||p.metalDensity!==0||p.material.trim()!==''))||![p.odMm,p.wallMm,p.nominalBoreMm].every(pos)||p.odMm<=2*p.wallMm||![p.temperatureC,p.pressureKPa,p.fluidDensity,p.insulationMm,p.insulationDensity,p.corrosionMm].every(finite)||p.fluidDensity<0||p.insulationMm<0||p.insulationDensity<0||p.corrosionMm<0||p.corrosionMm>=p.wallMm||p.insulationMm>0&&p.insulationDensity<=0)fail('Provide explicit profile, material, positive OD/wall/metal density, fluid and insulation properties, and corrosion allowance below wall');}
export function addAuthorProfile(d:AuthorDraft,p:AuthorProfile){uniqueId(p.id,d.profiles,'profile');validateProfile(p);return revise(d,{profiles:[...d.profiles,{...p}]})}
const physicalRoles=(c:AuthorComponent)=>{
 if(c.kind==='EQUIPMENT')return [];
 if(c.kind==='ELBOW')return isTrueArcElbow(c)?[c.from,c.to]:[];
 if(c.kind==='NOZZLE')return [c.from];
 if(terminalKinds.includes(c.kind))return [c.from];
 if(c.kind==='TEE')return [c.from,c.to,c.branch];
 if(c.kind==='CROSS')return [c.from,c.to,c.branch,...(c.branchOpposite?[c.branchOpposite]:[])];
 return [c.from,c.to];
};
const ownedNodes=(c:AuthorComponent)=>{
 if(c.kind==='ELBOW')return isTrueArcElbow(c)?[c.from,c.center,c.to]:[c.center];
 if(c.kind==='TEE')return [c.from,c.center,c.to,c.branch];
 if(c.kind==='CROSS')return [c.from,c.center,c.to,c.branch,...(c.branchOpposite?[c.branchOpposite]:[])];
 return [c.from,c.to];
};
const sectionAt=(d:AuthorDraft,c:AuthorComponent,nid:string)=>prof(d,(c.kind==='TEE'&&nid===c.branch||['REDUCER','ECCENTRIC_REDUCER'].includes(c.kind)&&nid===c.to||c.kind==='CROSS'&&(nid===c.branch||nid===c.branchOpposite)?c.secondaryProfileId||c.profileId:c.profileId));
const axial=(a:PointMm,b:PointMm)=>unit(sub(b,a));
function validateComponent(d:AuthorDraft,c:AuthorComponent,full=false){
 if(!componentKinds.includes(c.kind)||!c.line.trim())fail('Choose a supported component kind and reviewed line identity');const p=prof(d,c.profileId);validateCatalogueComponent(d,c);
 if(c.kind==='ELBOW'){
  const rad=c.radiusMm,ang=c.angleDeg;
  if(rad===null||!pos(rad)||rad<=p.odMm/2||ang===null||!pos(ang)||ang>=179||ang<1)throw Error('Enter explicit elbow radius > OD/2 and angle 1–179°');
  if(isTrueArcElbow(c)){
   const a=node(d,c.from),cp=node(d,c.center),b=node(d,c.to);
   if(new Set([c.from,c.center,c.to]).size!==3)fail('True-arc elbow requires distinct EP1, CP, and EP2 joints');
   const arc=elbowArc(a,cp,b,rad);
   if(Math.abs(arc.angleRad*180/Math.PI-ang)>.05)fail('True-arc elbow angle conflicts with EP1/CP/EP2 tangent geometry');
  }else{node(d,c.center)}
  return;
 }
 const a=node(d,c.from),b=node(d,c.to),len=distance(a,b);if(len<.002)fail('Component endpoints must be distinct and noncoincident');
 if(c.kind==='TEE'){const centre=node(d,c.center),br=node(d,c.branch);prof(d,c.secondaryProfileId);if(distance(a,centre)<=eps||distance(b,centre)<=eps||distance(br,centre)<=eps||dot(axial(a,centre),axial(centre,b))<1-1e-9||Math.abs(dot(axial(a,centre),axial(centre,br)))>1e-9)fail('Tee requires opposite collinear run ports and an orthogonal explicit branch port')}
 if(c.kind==='CROSS'){const centre=node(d,c.center),br=node(d,c.branch),opp=node(d,c.branchOpposite??'');if(c.secondaryProfileId)prof(d,c.secondaryProfileId);if(distance(a,centre)<=eps||distance(b,centre)<=eps||distance(br,centre)<=eps||distance(opp,centre)<=eps||dot(axial(a,centre),axial(centre,b))<1-1e-9||dot(axial(br,centre),axial(centre,opp))<1-1e-9||Math.abs(dot(axial(a,centre),axial(centre,br)))>1e-9)fail('Cross requires opposite collinear run and orthogonal opposite branch ports')}
 if(c.kind==='EQUIPMENT'){if(!c.equipmentMeta?.tag.trim())fail('Equipment requires an explicit tag (e.g. V-101)');if(!pos(c.dimensions.diameterMm)||!pos(c.dimensions.lengthMm))fail('Equipment requires positive shell diameterMm and lengthMm');}
 if(c.kind==='NOZZLE'){const nm=c.nozzleMeta;if(!nm||!nm.equipmentId.trim()||!nm.nozzleTag.trim())throw Error('Nozzle requires an explicit host equipmentId and nozzleTag');const eq=d.components.find(x=>x.kind==='EQUIPMENT'&&x.id===nm.equipmentId);if(!eq)throw Error('Nozzle references unknown equipment '+nm.equipmentId);if(c.to!==eq.from&&c.to!==eq.to)throw Error('Nozzle shell endpoint must anchor to host equipment datum joint');}
 if(c.kind==='REDUCER'||c.kind==='ECCENTRIC_REDUCER'){const q=prof(d,c.secondaryProfileId);if(near(p.odMm,q.odMm))fail('Reducer must join distinct explicit OD sections')}
 if(c.kind==='OLET'){const h=comp(d,c.hostPipeId);if(h.kind!=='PIPE'||c.hostPipeId===c.id||!nonneg(c.hostStationMm))fail('OLET requires an explicit straight host pipe and station');const u=node(d,h.from),v=node(d,h.to),L=distance(u,v),hp=prof(d,h.profileId);if(c.hostStationMm! <= 0 || c.hostStationMm! >= L)fail('OLET must attach within the host pipe span');const cp=interpolate(u,v,c.hostStationMm!),radial=sub(a,cp),dir=axial(a,b);if(!near(norm(radial),hp.odMm/2)||Math.abs(dot(unit(radial),axial(u,v)))>1e-9||dot(unit(radial),dir)<1-1e-9)fail('OLET root must be at exact host outer radius and outlet must extend radially')}
 if(c.dryMassKg!==null&&!nonneg(c.dryMassKg))fail('Declared component dry mass must be nonnegative');
 const allowed=fittingDimensions[c.kind]??[];if(Object.keys(c.dimensions).some(k=>!allowed.includes(k)||!pos(c.dimensions[k])||k==='flangeBoltCount'&&!Number.isInteger(c.dimensions[k])))fail('Use known positive fitting dimensions; bolt count integer');
 const v=c.dimensions;
 if(specialtyKinds.includes(c.kind)){
  if(c.kind==='ECCENTRIC_REDUCER'){
   if(!pos(v.axialLengthMm)||!pos(v.eccentricOffsetMm)||!near(Math.hypot(v.axialLengthMm,v.eccentricOffsetMm),len))fail('Eccentric reducer needs exact positive axial length and lateral offset consistent with endpoint distance');
   if(full){const pipes=d.components.filter(x=>x.kind==='PIPE'&&(physicalRoles(x).includes(c.from)||physicalRoles(x).includes(c.to)));if(!pipes.length)fail('Eccentric reducer requires at least one explicit adjacent straight pipe axis');const port=pipes[0]!,n=physicalRoles(port).includes(c.from)?a:b,other=node(d,port.from===n.id?port.to:port.from),axis=axial(n,other);const delta=sub(b,a);if(!near(Math.abs(dot(delta,axis)),v.axialLengthMm))fail('Eccentric reducer axial/lateral geometry disagrees with adjacent pipe axis');if(pipes.some(p=>Math.abs(dot(axial(node(d,p.from),node(d,p.to)),axis))<1-1e-9))fail('Eccentric reducer requires parallel connected straight pipe axes')}
  }else if(c.kind!=='CROSS'&&v.overallLengthMm!==undefined&&!near(v.overallLengthMm,len))fail('Specialty fitting overall length must equal exact endpoint separation');
  if(c.kind==='ORIFICE'&&v.orificeBoreMm!==undefined&&v.orificeBoreMm>=p.odMm-2*p.wallMm)fail('Orifice bore must be less than host bore');
 }
 if(c.kind==='FLANGE'&&v.flangeThicknessMm!==undefined&&v.flangeHubLengthMm!==undefined&&!near(v.flangeThicknessMm+v.flangeHubLengthMm,len))fail('Flange hub length + flange thickness must equal end separation');
 if(c.kind==='GASKET'&&v.gasketThicknessMm!==undefined&&!near(v.gasketThicknessMm,len))fail('Gasket thickness must equal end separation');
 if(c.kind==='VALVE'&&v.faceToFaceMm!==undefined&&!near(v.faceToFaceMm,len))fail('Valve face-to-face must equal end separation');
 if(c.kind==='OLET'&&v.oletHeightMm!==undefined&&!near(v.oletHeightMm,len))fail('OLET height must equal outlet root/face separation');
 if(c.matingFace&&(!['EP1','EP2'].includes(c.matingFace)||c.kind!=='FLANGE'))fail('Mating face only applies to a flange');
 if(full&&ownedNodes(c).length!==new Set(ownedNodes(c)).size)fail('Component references the same joint twice '+c.id);
}
export function addAuthorComponent(d:AuthorDraft,c:AuthorComponent){uniqueId(c.id,[...d.components,...d.supports],'component');validateComponent(d,c);if(d.components.some(x=>terminalKinds.includes(x.kind)&&ownedNodes(c).includes(x.to))||terminalKinds.includes(c.kind)&&d.components.some(x=>ownedNodes(x).includes(c.to)))fail('Terminal crown is not a connectable port');if(d.components.length>=AUTHORING_LIMITS.components)fail('Authoring envelope of 1,500 components exceeded');const d2=revise(d,{components:[...d.components,structuredClone(c)]});for(const id of physicalRoles(c)){const count=d2.components.filter(x=>physicalRoles(x).includes(id)).length;if(count>2)fail('More than two physical ports at '+id+'; place an explicit tee/branch instead')}return d2}
export function addAuthorSupportRow(d:AuthorDraft,id:string,hostPipeId:string,stationMm:number,row:AuthorSupportRow){
 if(!idValid(id)||d.components.some(c=>c.id===id))fail('Enter a unique support ID');const host=comp(d,hostPipeId);const L=distance(node(d,host.from),node(d,host.to));if(host.kind!=='PIPE'&&(host.kind!=='RIGID'||row.kind!=='ANCHOR'||!(Math.abs(stationMm)<=eps||Math.abs(stationMm-L)<=eps)))fail('Support requires exact straight pipe host, or an explicit geometry-only anchor at a rigid endpoint');if(!nonneg(stationMm)||stationMm>L+eps)fail('Support station must be within the actual host pipe length');
 // Authoring already accepts a <=1e-6 mm endpoint overshoot. Resolve its exact end
 // identity here, not by widening the imported-source geometry validator.
 if(stationMm>L)stationMm=L;
 validateSupportMetadata(row);if(row.frictionCoefficient!==undefined&&row.frictionCoefficient!==null&&!nonneg(row.frictionCoefficient))fail('Source friction coefficient must be nonnegative or unstated');
 if(!supportKinds.includes(row.kind)||(!['REST','SPRING','SPRINGHANGER','LINESTOP','LIMITSTOP','RESTRAINT'].includes(row.kind)&&row.unilateral)||row.gapMm!==null&&!nonneg(row.gapMm)||row.stiffnessNPerMm!==null&&!nonneg(row.stiffnessNPerMm)||row.springRateNPerMm!==null&&!nonneg(row.springRateNPerMm)||row.springRateNPerMm!==null&&!['SPRING','SPRINGHANGER'].includes(row.kind))fail('Unsupported source support declaration or invalid gap/rate');
 const prior=d.supports.find(s=>s.id===id);if(prior&&(prior.hostPipeId!==hostPipeId||!near(prior.stationMm,stationMm)||prior.rows.some(r=>r.kind===row.kind)||prior.rows.length>=6))fail('Additional support row must share exact host/station and distinct restraint family');
 const next:AuthorSupport=prior?{...prior,rows:[...prior.rows,{...row}]}:{id,hostPipeId,stationMm,rows:[{...row}]};return revise(d,{supports:prior?d.supports.map(x=>x.id===id?next:x):[...d.supports,next]})
}
export function cornerSupportConflicts(d:AuthorDraft):{supportId:string;hostPipeId:string;stationMm:number;hostLengthMm:number;end:'EP1'|'EP2';cornerJointId:string;elbowId:string;setbackMm:number}[]{
 const visualElbows=d.components.filter(c=>c.kind==='ELBOW'&&!isTrueArcElbow(c));
 if(!visualElbows.length)return [];
 const out:ReturnType<typeof cornerSupportConflicts>=[];
 for(const s of d.supports){
  const h=d.components.find(c=>c.id===s.hostPipeId);if(!h||h.kind!=='PIPE')continue;
  const a=d.nodes.find(n=>n.id===h.from),b=d.nodes.find(n=>n.id===h.to);if(!a||!b)continue;
  const L=distance(a,b);
  const end:'EP1'|'EP2'|null=s.stationMm<=1e-3?'EP1':L-s.stationMm<=1e-3?'EP2':null;if(!end)continue;
  const jointId=end==='EP1'?h.from:h.to;
  const el=visualElbows.find(e=>e.center===jointId);if(!el||!pos(el.radiusMm)||!pos(el.angleDeg))continue;
  out.push({supportId:s.id,hostPipeId:h.id,stationMm:s.stationMm,hostLengthMm:L,end,cornerJointId:jointId,elbowId:el.id,setbackMm:el.radiusMm*Math.tan(el.angleDeg*Math.PI/360)});
 }
 return out;
}
export function removeAuthorObject(d:AuthorDraft,kind:'node'|'profile'|'component'|'support',id:string):AuthorDraft{
 if(kind==='node'){if(d.components.some(c=>ownedNodes(c).includes(id)))fail('Remove attached components before removing a joint');return revise(d,{nodes:d.nodes.filter(x=>x.id!==id)})}
 if(kind==='profile'){if(d.components.some(c=>c.profileId===id||c.secondaryProfileId===id))fail('Remove dependent components before removing a profile');return revise(d,{profiles:d.profiles.filter(p=>p.id!==id)})}
 if(kind==='component'){if(d.supports.some(s=>s.hostPipeId===id)||d.components.some(c=>c.hostPipeId===id||c.nozzleMeta?.equipmentId===id))fail('Remove hosted restraints, nozzle, or outlet before the pipe/equipment');return revise(d,{components:d.components.filter(c=>c.id!==id)})}
 return revise(d,{supports:d.supports.filter(s=>s.id!==id)});
}
export function validateAuthorDraft(d:AuthorDraft,geometryOnly=false,warnings:string[]=[]){
 if(!geometryOnly&&(d.profiles.some(p=>p.geometryOnly)||d.components.some(c=>c.kind==='RIGID')))fail('Model contains geometry-only profiles or rigid components; use explicit geometry-only export. No engineering-ready result.');
 assertAuthoringEnvelope(d);
 if(d.schema!=='CFDEI-piping-authoring/1'||!d.name.trim()||!d.basis.trim()||!d.components.some(c=>c.kind==='PIPE'))fail('Author at least one pipe and enter explicit model name and basis');
 for(const kind of [d.nodes,d.profiles,[...d.components,...d.supports]])if(new Set(kind.map(r=>r.id)).size!==kind.length||kind.some(r=>!idValid(r.id)))fail('Invalid or duplicate authored identity');
 for(const p of d.profiles)validateProfile(p);for(const c of d.components)validateComponent(d,c,true);
 for(const n of d.nodes){const terminal=d.components.find(c=>terminalKinds.includes(c.kind)&&c.to===n.id);if(terminal&&d.components.some(c=>c.id!==terminal.id&&ownedNodes(c).includes(n.id)))fail('Terminal crown '+n.id+' is not a connectable port');if(!d.components.some(c=>ownedNodes(c).includes(n.id)))fail('Unused joint '+n.id+'; remove orphan or attach a component');const incident=d.components.filter(c=>physicalRoles(c).includes(n.id));if(incident.length>2)fail('Oversubscribed joint '+n.id);
  const elbows=d.components.filter(c=>c.kind==='ELBOW'&&!isTrueArcElbow(c)&&c.center===n.id);if(elbows.length){if(elbows.length!==1||incident.length!==2||incident.some(c=>c.kind!=='PIPE'))fail('Elbow CP requires exactly two explicit straight pipes '+n.id);const c=elbows[0]!,p=prof(d,c.profileId),dirs=incident.map(e=>axial(n,node(d,e.from===n.id?e.to:e.from)));const ang=180-Math.acos(Math.max(-1,Math.min(1,dot(dirs[0]!,dirs[1]!))))*180/Math.PI;if(!near(ang,c.angleDeg!))fail('Elbow turn conflicts with explicit continuation at '+n.id);const cut=c.radiusMm!*Math.tan(ang*Math.PI/360);if(incident.some(e=>distance(node(d,e.from),node(d,e.to))<=cut+.002)){if(!geometryOnly)fail('Elbow cutback exceeds adjoining straight pipe');warnings.push('HELD elbow '+c.id+': declared cutback '+cut+' mm exceeds adjoining straight pipe. Visual corner retained; tangent arc not qualified.');}if(incident.some(e=>{const q=prof(d,e.profileId);return !near(p.odMm,q.odMm)||!near(p.wallMm,q.wallMm)}))fail('Elbow and adjacent tangent sections must match')}
  else if(incident.length===2){const p=sectionAt(d,incident[0]!,n.id),q=sectionAt(d,incident[1]!,n.id);if(!near(p.nominalBoreMm,q.nominalBoreMm))fail('Mismatched nominal ports at '+n.id+'; use reviewed transition fitting');if(incident.every(e=>e.kind==='PIPE')){if(!near(p.odMm,q.odMm)||!near(p.wallMm,q.wallMm))fail('Pipe section transition at '+n.id+' requires an explicit reducer or joint');const u=axial(n,node(d,incident[0]!.from===n.id?incident[0]!.to:incident[0]!.from)),v=axial(n,node(d,incident[1]!.from===n.id?incident[1]!.to:incident[1]!.from));if(dot(u,v)>-1+1e-9)fail('Nonstraight connected pipes require explicit elbow at '+n.id)}}
 }
 let working={...d,supports:[]} as AuthorDraft;for(const s of d.supports)for(const r of s.rows)working=addAuthorSupportRow(working,s.id,s.hostPipeId,s.stationMm,r);
 return d;
}
const profileAttributes=(p:AuthorProfile):RawRecord=>({'CFDEI-AUTHORED':true,...(p.geometryOnly?{'CFDEI-PROFILE-GEOMETRY-ONLY':true}:{'MATERIAL':p.material,'MATERIAL-DENSITY-KG-M3':p.metalDensity}),...(p.geometryUnknownOperating?{'CFDEI-OPERATING-METADATA-UNKNOWN':true}:{'TEMPERATURE-1':p.temperatureC,'PRESSURE-1':p.pressureKPa,'FLUID-DENSITY-KG-M3':p.fluidDensity,'INSULATION-THICKNESS':p.insulationMm,'INSULATION-DENSITY-KG-M3':p.insulationDensity,'CORROSION-ALLOWANCE':p.corrosionMm}),'SIZE':String(p.nominalBoreMm),'PROFILE-BASIS':p.description,'CONNECTION-PROFILE-ID':p.id,'CONNECTION-OD-MM':p.odMm,'CONNECTION-WALL-MM':p.wallMm,...(p.nps?{'PROFILE-NPS':p.nps}:{}),...(p.schedule?{'PROFILE-SCHEDULE':p.schedule}:{}),...(p.pressureClass?{'PROFILE-CLASS':p.pressureClass}:{}),...(p.facing?{'PROFILE-FACING':p.facing}:{}),...(p.catalogue?catalogueAttributes(p.catalogue,'PROFILE-CATALOGUE'):{}),...(p.operatingProvenance?{'OPERATING-ASSIGNMENT-BASIS':p.operatingProvenance.basis,'OPERATING-ASSIGNMENT-SOURCE-PROFILE':p.operatingProvenance.sourceProfileId,'OPERATING-ASSIGNMENT-ENTITY-SCOPE':p.operatingProvenance.scope,'OPERATING-ASSIGNMENT-FIELDS':JSON.stringify(p.operatingProvenance.values),...(p.operatingProvenance.pressureReference?{'PRESSURE-REFERENCE':p.operatingProvenance.pressureReference}:{})}:{})});
const sectionFields=(p:AuthorProfile)=>({odMm:p.odMm,wallThicknessMm:p.wallMm});
const segmentType:Record<Exclude<ComponentKind,'ELBOW'>,string>={PIPE:'PIPE_AXIS',TEE:'TEE_MAIN_RUN',REDUCER:'REDUCER_AXIS',FLANGE:'FLANGE_AXIS',GASKET:'GASKET_AXIS',VALVE:'VALVE_AXIS',OLET:'OLET_BRANCH',CAP:'CAP_AXIS',BLIND_FLANGE:'BLIND_FLANGE_AXIS',ECCENTRIC_REDUCER:'ECCENTRIC_REDUCER_AXIS',COUPLING:'COUPLING_AXIS',UNION:'UNION_AXIS',STRAINER:'STRAINER_AXIS',ORIFICE:'ORIFICE_AXIS',EXPANSION_JOINT:'EXPANSION_JOINT_AXIS',INSTRUMENT:'INSTRUMENT_AXIS',LINE_BLANK:'LINE_BLANK_AXIS',CROSS:'CROSS_RUN',EQUIPMENT:'EQUIPMENT_AXIS',NOZZLE:'NOZZLE_AXIS',RIGID:'RIGID_AXIS'};
export function authorRawGraph(d:AuthorDraft,geometryOnly=false):RawGraph{const warnings:string[]=[];validateAuthorDraft(d,geometryOnly,warnings);return serializeAuthorGraph(d,geometryOnly,warnings)}
// Separate explicit opt-in; arbitrary drafts still go through the existing 1k envelope.
export function authorRawGraphLargeBatch(d:AuthorDraft,recipe:LargeAuthorRecipe):RawGraph{
 if(d.profiles.some(p=>p.geometryOnly)||d.components.some(c=>c.kind==='RIGID'))fail('Large recipe is not a geometry-only authoring export');assertExactLargeAuthorDraft(d,recipe);validateProfile(d.profiles[0]!);return serializeAuthorGraph(d)
}
function serializeAuthorGraph(d:AuthorDraft,geometryOnly=false,warnings:string[]=[]):RawGraph{
 const nodes=new Map(d.nodes.map(n=>[n.id,n])),profiles=new Map(d.profiles.map(p=>[p.id,p])),components=new Map(d.components.map(c=>[c.id,c]));
 const requireLocal=<T,>(m:Map<string,T>,id:string,label:string):T=>m.get(id)??fail('Choose a valid '+label+' '+id);
 const node=(_d:AuthorDraft,id:string)=>requireLocal(nodes,id,'joint'),prof=(_d:AuthorDraft,id:string)=>requireLocal(profiles,id,'profile'),comp=(_d:AuthorDraft,id:string)=>requireLocal(components,id,'component');
 const g={schemaVersion:UXML_SCHEMA,profile:UXML_PROFILE,header:{modelId:d.name,purpose:'New source-independent piping authoring draft; not catalogue or engineering certification',createdBy:'CFDEI',notes:d.basis,axes:{version:'uxml-axes/1',stored:{id:'PSI116_XYZ_MM',up:'+Z',unit:'mm'},source:{format:'CFDEI-AUTHORED',up:'+Z',map:'X,Y,Z',plantNorth:null}}},units:{coordinates:'MM',length:'MM',bore:'MM',weight:'KG',pressure:'kPa',temperature:'C',rotation:'DEGREES'},adapter:{schema:'CFDEI-piping-authoring/1',idNamespace:'AUTHORED',...(geometryOnly?{geometryOnly:true,geometryWarnings:warnings}:{}),...(d.topologyRepairs?.length?{topologyRepairs:d.topologyRepairs}:{})},...Object.fromEntries(sections.map(k=>[k,[]]))} as unknown as RawGraph;
 const portsByJoint=new Map<string,RawRecord[]>();
 function record(id:string,kind:string,line:string,p:AuthorProfile,derived:RawRecord,attrs:RawRecord,branch?:AuthorProfile):RawRecord{const c:RawRecord={id,type:kind,normalizedType:kind,sourceRefs:[{format:'CFDEI-AUTHORED',componentId:id}],pipelineRef:line,lineKey:line,name:id,bore:p.nominalBoreMm,branchBore:branch?.nominalBoreMm??null,boreUnit:'MM',sizeRaw:String(p.nominalBoreMm),normalized:{type:kind},rawAttributes:{...profileAttributes(p),...attrs},derived:{sourceAnchorRolesExplicit:true,...derived},anchorIds:[],portIds:[],segmentIds:[],supportId:'',confidence:'EXACT_SOURCE',diagnostics:[]};g.components.push(c);return c}
 const addAnchor=(c:RawRecord,role:string,point:PointMm)=>{const id=c.id+':'+role;g.anchors.push({id,componentId:c.id,role,point:{x:point.x,y:point.y,z:point.z},confidence:'EXACT_SOURCE',derivationMethod:'CFDEI-AUTHORED',diagnostics:[]});(c.anchorIds as string[]).push(id);return id};
 const addPort=(c:RawRecord,role:string,anchorRole:string,nominal:number,joint?:string)=>{const p:RawRecord={id:c.id+':'+role,componentId:c.id,anchorId:c.id+':'+anchorRole,role,bore:nominal,connectsTo:'ENDPOINT',maxDegree:1,diagnostics:[]};g.ports.push(p);(c.portIds as string[]).push(p.id as string);if(joint){const row=portsByJoint.get(joint)??[];row.push(p);portsByJoint.set(joint,row)}};
 const addSegment=(c:RawRecord,type:string,from:string,to:string,length:number|null,suffix='SEG')=>{const id=c.id+':'+suffix;g.segments.push({id,componentId:c.id,type,startAnchorId:c.id+':'+from,endAnchorId:to?c.id+':'+to:'',supportAnchorId:'',bore:c.bore,length,lengthUnit:'MM',diagnostics:[]});(c.segmentIds as string[]).push(id)};
 for(const line of [...new Set(d.components.map(c=>c.line))])g.pipelines.push({id:'LINE:'+line,pipelineRef:line,name:line});
 for(const c of d.components){const p=prof(d,c.profileId),branch=c.secondaryProfileId?prof(d,c.secondaryProfileId):undefined,engineering:RawRecord={...(['PIPE','ELBOW','TEE','OLET','CROSS','RIGID'].includes(c.kind)?sectionFields(p):{}),...c.dimensions},attrs:RawRecord={...(c.catalogue?catalogueAttributes(c.catalogue,'COMPONENT-CATALOGUE'):{}),...(branch?.catalogue?catalogueAttributes(branch.catalogue,'SECONDARY-PROFILE-CATALOGUE'):{})};
  if((c.kind==='REDUCER'||c.kind==='ECCENTRIC_REDUCER')&&branch){engineering.reducerLargeOdMm=p.odMm;engineering.reducerLargeWallThicknessMm=p.wallMm;engineering.reducerSmallOdMm=branch.odMm;engineering.reducerSmallWallThicknessMm=branch.wallMm}
  if((c.kind==='TEE'||c.kind==='CROSS')&&branch){engineering.branchOdMm=branch.odMm;engineering.branchWallThicknessMm=branch.wallMm}
  if(c.matingFace)engineering.flangeMatingFace=c.matingFace;
  if(c.dryMassKg!==null){attrs.WEIGHT=c.dryMassKg;attrs['DRY-MASS-KG']=c.dryMassKg}
  if(c.kind==='RIGID')attrs['CFDEI-AUTHORED-RIGID-GEOMETRY-ONLY']=true;
  const dimensions:RawRecord={...(c.kind==='GASKET'||p.geometryOnly?{}:{materialDensityKgM3:p.metalDensity}),...(c.dryMassKg!==null?{weightKg:c.dryMassKg}:{})};const derived:RawRecord={engineeringGeometry:engineering,dimensions};
  if(c.kind==='ELBOW'){
   if(isTrueArcElbow(c)){
    const ep1=node(d,c.from),center=node(d,c.center),ep2=node(d,c.to);
    engineering.radiusMm=c.radiusMm;
    const r=record(c.id,c.kind,c.line,p,derived,{...attrs,ANGLE:c.angleDeg,'BEND-RADIUS-MM':c.radiusMm});
    addAnchor(r,'EP1',ep1);addAnchor(r,'CP',center);addAnchor(r,'EP2',ep2);
    addPort(r,'BEND_END_1','EP1',p.nominalBoreMm,c.from);addPort(r,'BEND_END_2','EP2',p.nominalBoreMm,c.to);
    addSegment(r,'BEND_CHORD','EP1','EP2',distance(ep1,ep2));
    continue;
   }
   const center=node(d,c.center),pipes=d.components.filter(x=>x.kind==='PIPE'&&physicalRoles(x).includes(c.center)),u=unit(sub(node(d,pipes[0]!.from===c.center?pipes[0]!.to:pipes[0]!.from),center)),v=unit(sub(node(d,pipes[1]!.from===c.center?pipes[1]!.to:pipes[1]!.from),center)),cut=c.radiusMm!*Math.tan(c.angleDeg!*Math.PI/360);
   const r=record(c.id,c.kind,c.line,p,{...derived,cornerBasis:'VISUAL_CORNER_ONLY; explicit CP and tangent radius for separate reviewed analysis'},{...attrs,ANGLE:c.angleDeg,'BEND-RADIUS-MM':c.radiusMm});addAnchor(r,'EP1',plus(center,scale(u,cut)));addAnchor(r,'CP',center);addAnchor(r,'EP2',plus(center,scale(v,cut)));continue
  }
  if(c.kind==='EQUIPMENT'){
   derived.equipmentMeta=c.equipmentMeta;attrs['EQUIPMENT-TAG']=c.equipmentMeta?.tag??c.id;attrs['EQUIPMENT-TYPE']=c.equipmentMeta?.equipmentType??'VESSEL';
   const r=record(c.id,c.kind,c.line,p,derived,attrs);
   const a=node(d,c.from),b=node(d,c.to);addAnchor(r,'DATUM_A',a);addAnchor(r,'DATUM_B',b);addSegment(r,'EQUIPMENT_AXIS','DATUM_A','DATUM_B',distance(a,b));continue;
  }
  if(c.kind==='NOZZLE'){
   derived.nozzleMeta=c.nozzleMeta;attrs['EQUIPMENT-ID']=c.nozzleMeta?.equipmentId??'';attrs['NOZZLE-TAG']=c.nozzleMeta?.nozzleTag??c.id;
   const r=record(c.id,c.kind,c.line,p,derived,attrs);
   const a=node(d,c.from),b=node(d,c.to);addAnchor(r,'EP1',a);addAnchor(r,'EP2',b);
   addPort(r,'NOZZLE_END_1','EP1',p.nominalBoreMm,c.from);addPort(r,'NOZZLE_SHELL_PORT','EP2',p.nominalBoreMm);
   addSegment(r,'NOZZLE_AXIS','EP1','EP2',distance(a,b));continue;
  }
  if(c.kind==='OLET'){const h=comp(d,c.hostPipeId),hp=prof(d,h.profileId),u=node(d,h.from),v=node(d,h.to),L=distance(u,v),at=c.hostStationMm!,cp=interpolate(u,v,at),root=node(d,c.from),face=node(d,c.to),normal=unit(sub(root,cp));derived.engineeringOutletHostStatus='EXPLICIT_ENGINEERING';derived.engineeringOutletHost={version:1,kind:'MIDSPAN_RADIAL_OUTLET',confidence:'EXPLICIT_ENGINEERING',hostComponentId:h.id,hostSegmentId:h.id+':SEG',hostStartAnchorId:h.id+':EP1',hostEndAnchorId:h.id+':EP2',stationMm:at,fraction:at/L,centerlinePointMm:cp,outletComponentId:c.id,rootAnchorId:c.id+':EP1',outletFaceAnchorId:c.id+':EP2'};engineering.equipmentJoint={version:1,shellId:h.id,nozzleId:c.id,axis:axial(u,v),normal,shellLengthMm:L,stationMm:at,shellRadiusMm:hp.odMm/2,shellInnerRadiusMm:hp.odMm/2-hp.wallMm,neckOuterRadiusMm:p.odMm/2,neckInnerRadiusMm:p.odMm/2-p.wallMm,faceDistanceMm:distance(cp,face)}}
  const r=record(c.id,c.kind,c.line,p,derived,attrs,c.kind==='TEE'||c.kind==='CROSS'?branch:undefined);if(c.kind==='GASKET'){delete (r.rawAttributes as RawRecord)['MATERIAL-DENSITY-KG-M3'];(r.rawAttributes as RawRecord)['PROFILE-ROLE']='Nominal mating connection only; gasket body density not inferred'}const a=node(d,c.from),b=node(d,c.to);addAnchor(r,'EP1',a);addAnchor(r,terminalKinds.includes(c.kind)?'CROWN':'EP2',b);
  if(c.kind==='TEE'){addAnchor(r,'CP',node(d,c.center));addAnchor(r,'BP',node(d,c.branch));addPort(r,'TEE_RUN_IN','EP1',p.nominalBoreMm,c.from);addPort(r,'TEE_RUN_OUT','EP2',p.nominalBoreMm,c.to);addPort(r,'TEE_BRANCH_OUT','BP',branch!.nominalBoreMm,c.branch);addSegment(r,segmentType[c.kind],'EP1','EP2',distance(a,b));}
  else if(c.kind==='CROSS'){const br=node(d,c.branch),opp=node(d,c.branchOpposite!),bn=(branch??p).nominalBoreMm;addAnchor(r,'CP',node(d,c.center));addAnchor(r,'BP',br);addAnchor(r,'BP2',opp);addPort(r,'CROSS_RUN_IN','EP1',p.nominalBoreMm,c.from);addPort(r,'CROSS_RUN_OUT','EP2',p.nominalBoreMm,c.to);addPort(r,'CROSS_BRANCH_1','BP',bn,c.branch);addPort(r,'CROSS_BRANCH_2','BP2',bn,c.branchOpposite);addSegment(r,'CROSS_RUN','EP1','EP2',distance(a,b),'RUN');addSegment(r,'CROSS_BRANCH','BP','BP2',distance(br,opp),'BR');}
  else if(c.kind==='OLET'){addPort(r,'OLET_HEADER_TAP','EP1',p.nominalBoreMm);addPort(r,'OLET_BRANCH_OUT','EP2',p.nominalBoreMm,c.to);addSegment(r,segmentType[c.kind],'EP1','EP2',distance(a,b));}
  else {addPort(r,c.kind+'_END_1','EP1',p.nominalBoreMm,c.from);if(!terminalKinds.includes(c.kind))addPort(r,c.kind+'_END_2','EP2',['REDUCER','ECCENTRIC_REDUCER'].includes(c.kind)?branch!.nominalBoreMm:p.nominalBoreMm,c.to);addSegment(r,segmentType[c.kind],'EP1',terminalKinds.includes(c.kind)?'CROWN':'EP2',distance(a,b));}
 }
 const hostJoints=new Map<string,RawRecord[]>();for(const c of g.components.filter(c=>c.type==='OLET')){const h=rec(rec(c.derived).engineeringOutletHost),j=rec(rec(rec(c.derived).engineeringGeometry).equipmentJoint),id=String(h.hostComponentId),list=hostJoints.get(id)??[];list.push(j);hostJoints.set(id,list)}
 for(const [id,list] of hostJoints){const h=g.components.find(c=>c.id===id);if(!h)fail('OLET host record missing');const geometry=rec(rec(h!.derived).engineeringGeometry);if(list.length===1)geometry.equipmentJoint=list[0];else geometry.equipmentJoints=list;}
 for(const [joint,ports] of portsByJoint){if(ports.length>2)fail('Ambiguous exact authored joint '+joint);if(ports.length===2){ports[0]!.connectsTo=ports[1]!.id;ports[1]!.connectsTo=ports[0]!.id}}
 for(const s of d.supports){const h=comp(d,s.hostPipeId),p=prof(d,h.profileId),u=node(d,h.from),v=node(d,h.to),station=Math.min(s.stationMm,distance(u,v)),at=interpolate(u,v,station),first=s.rows[0]!;
  if(station!==s.stationMm)warnings.push('Authored support '+s.id+': input station '+s.stationMm+' resolved to exact host endpoint '+station+' mm within existing 1e-6 mm authoring tolerance.');
  const recordRow=(row:AuthorSupportRow):RawRecord=>({kind:row.kind,frame:row.orientation?.frame??(['GUIDE','LINESTOP','LIMITSTOP'].includes(row.kind)?'PIPE':'GLOBAL'),direction:row.orientation?row.orientation.direction:row.kind==='GUIDE'?'LATERAL':['LINESTOP','LIMITSTOP'].includes(row.kind)?'AXIAL':row.kind==='ANCHOR'?null:'Z',unilateral:row.unilateral,...(row.frictionCoefficient!==undefined?{frictionCoefficient:row.frictionCoefficient}:{}),gap:row.gapMm,stiffness:row.stiffnessNPerMm,stiffnessUnit:'N/mm',...(['SPRING','SPRINGHANGER'].includes(row.kind)?{springRateNPerMm:row.springRateNPerMm}:{}),...(row.orientation?.vector?{vector:row.orientation.vector}:{}),...(row.travelMm!==undefined?{travelMm:row.travelMm}:{}),...(row.coldLoadN!==undefined?{coldLoadN:row.coldLoadN}:{}),...(row.template?{catalogueTemplate:row.template}:{})});
  const templates=s.rows.flatMap(row=>row.template?[row.template]:[]);const c=record(s.id,'SUPPORT',h.line,p,{engineeringGeometry:templates.length?{supportTemplates:templates}:{}},{...(templates.length?{'SUPPORT-CATALOGUE-TEMPLATES':JSON.stringify(templates)}:{}),...(h.kind==='RIGID'?{'CFDEI-RIGID-END-SOURCE-EVIDENCE':true}:{})},undefined);c.supportId=s.id+':SUPPORT';addAnchor(c,'SUPPORT_POINT',at);addPort(c,'SUPPORT_POINT','SUPPORT_POINT',p.nominalBoreMm);addSegment(c,'SUPPORT_ASSOCIATION','SUPPORT_POINT','',null);const restraint=recordRow(first);if(s.rows.length>1)restraint.additionalRestraints=s.rows.slice(1).map(recordRow);g.supports.push({id:c.supportId,componentId:s.id,supportAnchorId:s.id+':SUPPORT_POINT',supportKind:first.kind,hostCandidates:[{componentId:h.id,segmentId:h.id+':SEG',stationMm:station,...(station!==s.stationMm?{authoredStationMm:s.stationMm,stationResolution:'EXACT_ENDPOINT_NUMERICAL_TOLERANCE'}:{}),distanceMm:0,confidence:'EXPLICIT_ENGINEERING'}],restraint,diagnostics:[]})
 }
 return g
}
export function authoredGeometry(d:AuthorDraft,geometryOnly=false):GeometryDraft & {engineeringQualified?:false}{
 const g=authorRawGraph(d,geometryOnly),source:Source={fileName:d.name.replace(/[^a-z0-9_.-]/gi,'-')+'.uxml',sha256:'authored-preview-not-final-file-digest',sizeBytes:0,profile:UXML_PROFILE,assumptions:[],unknownXml:[],synthetic:true};const normalized=normalizeGraph(g,source,'authored-'+d.name,d.revision,[],['Created from blank component authoring; no imported source']);
 if(normalized.supports.some(s=>!s.acceptedHost&&!(geometryOnly&&rec(s.raw).hostCandidates&&d.supports.some(r=>r.id===s.componentId&&d.components.some(c=>c.id===r.hostPipeId&&c.kind==='RIGID')&&r.rows.every(x=>x.kind==='ANCHOR'))))||normalized.segments.some(s=>s.kind==='PIPE_AXIS'&&!s.straightEligible))fail('Authored source failed exact normalized geometry/support validation');return geometryOnly?{...normalized,engineeringQualified:false}:normalized
}
export function authoredExport(d:AuthorDraft,geometryOnly=false){const geometry=authoredGeometry(d,geometryOnly),topology=buildSourceSpatialTopology(geometry),xml=writeEditedUxml(geometry);return {geometry,topology,xml,fileName:geometry.source.fileName}}
