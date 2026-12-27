// Read-only authoring checks. Never repair topology or modify a draft.
// Calculation case inputs are stored in separate workspaces and cannot be
// inferred from the geometry draft. Those checks remain explicitly unassessed.
import {isTrueArcElbow,type AuthorDraft,type AuthorComponent,type AuthorNode} from './pipingAuthoring.ts';
import {validateCatalogueComponent,validateCatalogueProfile} from './authorCatalogue.ts';
import {validateSupportMetadata} from './authorSupportCatalogue.ts';

export type ReadinessMethod='DIRECT'|'FIT'|'FIP'|'AIV'|'SBC'|'TRANS'|'CAV_FLASH'|'TW';
export type ReadinessIssue={
 code:string;severity:'warning'|'info';category:'topology'|'geometry'|'weight'|'metadata';
 message:string;action:string;target:{kind:'node'|'component'|'support'|'profile'|'model';id?:string};field?:string;
};
export type MethodCheck={label:string;location:string;status:'not_assessed'};
export type ReadinessReport={method:ReadinessMethod;issues:ReadinessIssue[];methodChecks:MethodCheck[];connectedGroups:number};

// These field groupings name real existing calculation inputs, not values or
// guesses. An individual method may offer additional modes and requirements.
const checks:Record<ReadinessMethod,Array<[string,string]>>={
 DIRECT:[],
 FIT:[
  ['Flow phase, density, and mass flow or velocity','FIT screening case'],
  ['Pipe OD and wall; support span or support class','FIT screening case'],
  ['Viscosity for gas correlation; natural frequency if using the advanced flexible correlation','FIT screening case'],
 ],
 FIP:[
  ['Gas density, velocity, viscosity and sound speed','FIP EI case'],
  ['Main inside diameter, branch inside diameter and branch length','FIP EI case'],
  ['Acoustic boundary conditions and reviewed properties','FIP network review, when used'],
 ],
 AIV:[
  ['Point sound power level and main/branch dimensions','AIV fatigue case'],
  ['Welded connection type and duplex-material declaration','AIV fatigue case'],
  ['Source and route evidence for point-level sound power','AIV source / point review, when used'],
 ],
 SBC:[
  ['Member section and material properties, equipment mass and restraint basis','SBC reviewed frame case'],
  ['Applied loads, motion, frequency and damping','SBC reviewed frame case'],
 ],
 TRANS:[
  ['Reach geometry, fluid density, wave speed and initial flow','Transient MOC case'],
  ['Boundary histories, absolute pressure, vapour pressure and uncertainty','Transient MOC case'],
  ['Time step and duration','Transient MOC case'],
 ],
 CAV_FLASH:[
  ['Pressure datum, upstream and downstream pressures and operating case','Cavitation / flashing device'],
  ['Vapour pressure and its provenance; fluid and temperature','Cavitation / flashing device'],
  ['Valve type, recovery factor FL and source, for a valve','Cavitation / flashing device'],
 ],
 TW:[
  ['Insertion length, root/tip outside diameters, bore and thermowell shape','EI thermowell screening case'],
  ['Thermowell Young modulus and solid density','EI thermowell screening case'],
  ['Fluid density, viscosity and velocity; parent schedule and gussets','EI thermowell screening case'],
  ['Reduced step length when the thermowell is stepped','EI thermowell screening case'],
 ],
};
const isNum=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const positive=(v:unknown)=>isNum(v)&&v>0;
const pointValid=(v:AuthorNode|undefined):v is AuthorNode=>!!v&&[v.x,v.y,v.z].every(isNum);
const pointDistance=(a:AuthorNode,b:AuthorNode)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const needsSecond=(c:AuthorComponent)=>['TEE','REDUCER','ECCENTRIC_REDUCER'].includes(c.kind);
function roles(c:AuthorComponent):Array<[string,string]>{
 if(c.kind==='ELBOW')return isTrueArcElbow(c)?[['from',c.from],['center',c.center],['to',c.to]]:[['center',c.center]];
 if(c.kind==='TEE')return [['from',c.from],['center',c.center],['to',c.to],['branch',c.branch]];
 if(c.kind==='CROSS')return [['from',c.from],['center',c.center],['to',c.to],['branch',c.branch],['branchOpposite',c.branchOpposite??'']];
 return [['from',c.from],['to',c.to]];
}
function ports(c:AuthorComponent):string[]{
 if(c.kind==='EQUIPMENT'||c.kind==='ELBOW'&&!isTrueArcElbow(c))return [];
 if(c.kind==='NOZZLE'||c.kind==='CAP'||c.kind==='BLIND_FLANGE')return [c.from];
 if(c.kind==='TEE')return [c.from,c.to,c.branch];
 if(c.kind==='CROSS')return [c.from,c.to,c.branch,c.branchOpposite??''];
 return [c.from,c.to];
}
function duplicateIds(rows:Array<{id:string}>,label:string,add:(i:ReadinessIssue)=>void){
 const seen=new Set<string>();for(const row of rows){if(!/^[A-Za-z0-9_.-]{1,80}$/.test(row.id)||seen.has(row.id))add({code:'DUPLICATE_OR_EMPTY_ID',severity:'warning',category:'topology',message:`${label} identity ${row.id||'(empty)'} is invalid or duplicated.`,action:'Give each object a unique explicit identity using letters, digits, dot, dash or underscore.',target:{kind:'model'}});seen.add(row.id)}
}
export function checkAuthoringReadiness(d:AuthorDraft,method:ReadinessMethod):ReadinessReport{
 const issues:ReadinessIssue[]=[];const add=(i:ReadinessIssue)=>issues.push(i);
 const nodes=new Map(d.nodes.map(n=>[n.id,n])),components=new Map(d.components.map(c=>[c.id,c])),profiles=new Map(d.profiles.map(p=>[p.id,p]));
 const adjacency=new Map(d.nodes.map(n=>[n.id,new Set<string>()]));
 const linked=new Set<string>(),coordinates=new Map<string,string[]>();
 const portOwners=new Map<string,AuthorComponent[]>(),pipeSpans=new Map<string,string[]>(),visualCorners=new Set(d.components.filter(c=>c.kind==='ELBOW'&&!isTrueArcElbow(c)).map(c=>c.center));
 const warn=(code:string,category:ReadinessIssue['category'],message:string,action:string,target:ReadinessIssue['target'],field?:string)=>add({code,severity:'warning',category,message,action,target,...(field?{field}:{})});
 duplicateIds(d.nodes,'Joint',add);duplicateIds(d.profiles,'Profile',add);duplicateIds([...d.components,...d.supports],'Component/support',add);
 if(!d.components.some(c=>c.kind==='PIPE'))warn('NO_PIPE','topology','No straight pipe is present in this draft.','Add or import the intended piping geometry.',{kind:'model'});
 if(!d.basis.trim())warn('NO_MODEL_BASIS','metadata','Model basis is not entered.','Record the origin and intended scope of the model.',{kind:'model'},'basis');
 for(const n of d.nodes){
  if(![n.x,n.y,n.z].every(isNum)){warn('INVALID_COORDINATES','geometry',`Joint ${n.id} has non-finite coordinates.`, 'Enter finite XYZ coordinates.',{kind:'node',id:n.id});continue}
  const key=[n.x,n.y,n.z].map(v=>Object.is(v,-0)?0:v).join(',');const group=coordinates.get(key)??[];group.push(n.id);coordinates.set(key,group);
 }
 for(const c of d.components){
  const target={kind:'component' as const,id:c.id},refs=roles(c),existing:string[]=[];
  for(const id of ports(c)){if(!id||!nodes.has(id))continue;const owners=portOwners.get(id)??[];owners.push(c);portOwners.set(id,owners)}
  if(c.kind==='PIPE'&&c.from&&c.to){const key=JSON.stringify([c.from,c.to].sort());const ids=pipeSpans.get(key)??[];ids.push(c.id);pipeSpans.set(key,ids)}
  for(const [field,id] of refs){
   if(!id||!nodes.has(id))warn('MISSING_JOINT','topology',`${c.id}: ${field} joint ${id||'(not set)'} does not exist.`, 'Attach the component to the intended existing joint.',target,field);
   else{linked.add(id);existing.push(id)}
  }
  for(let i=1;i<existing.length;i++){adjacency.get(existing[0]!)?.add(existing[i]!);adjacency.get(existing[i]!)?.add(existing[0]!)}
  const a=nodes.get(c.from),b=nodes.get(c.to);
  if(c.kind!=='ELBOW'&&pointValid(a)&&pointValid(b)&&pointDistance(a,b)===0)warn('ZERO_LENGTH','geometry',`${c.id} has coincident endpoints and zero geometric length.`, 'Review endpoint coordinates and intended component geometry.',target);
  if(!profiles.has(c.profileId))warn('MISSING_PROFILE','metadata',`${c.id} references missing profile ${c.profileId||'(not set)'}.`,'Choose an existing, compatible explicit profile.',target,'profileId');
  if(needsSecond(c)&&!profiles.has(c.secondaryProfileId))warn('MISSING_SECONDARY_PROFILE','metadata',`${c.id} has no existing secondary profile.`,'Choose the explicitly intended secondary profile.',target,'secondaryProfileId');
  if(!c.line.trim())warn('MISSING_LINE','metadata',`${c.id} has no line identity.`,'Enter or select the intended line identity.',target,'line');
  if(c.dryMassKg===null||c.dryMassKg===undefined){if(c.kind!=='PIPE')warn('MASS_UNDECLARED','weight',`${c.id} (${c.kind}) has no declared dry mass in this draft.`, 'Review its source, catalogue or calculation-specific mass basis; do not assume zero.',target,'dryMassKg')}
  else if(!isNum(c.dryMassKg)||c.dryMassKg<0)warn('MASS_INVALID','weight',`${c.id} has an invalid declared dry mass.`, 'Enter a valid nonnegative source-supported mass.',target,'dryMassKg');
  if(c.catalogue){
   // Validators use Array.find; pass only the referenced records so a fully
   // catalogued 1,000-member draft does not cause a quadratic rescan.
   const ns=[c.from,c.to,c.center,c.branch,c.branchOpposite??''].map(id=>nodes.get(id)).filter((x):x is AuthorNode=>!!x);
   const ps=[profiles.get(c.profileId),profiles.get(c.secondaryProfileId)].filter((x):x is AuthorDraft['profiles'][number]=>!!x);
   try{validateCatalogueComponent({...d,nodes:ns,profiles:ps},c)}catch(e){warn('CATALOGUE_COMPONENT_MISMATCH','metadata',`${c.id}: ${e instanceof Error?e.message:String(e)}.`, 'Review the exact catalogue row, rating, facing, dimensions and selected profiles; do not substitute a different rating.',target,'catalogue')}
  }
  if(c.kind==='ELBOW'&&!isTrueArcElbow(c))warn('VISUAL_ELBOW','geometry',`${c.id} is a visual corner rather than a qualified physical arc.`, 'Review arc geometry and flexibility in the applicable calculation.',target);
  if(c.kind==='RIGID')warn('RIGID_UNQUALIFIED','metadata',`${c.id} is geometry-only rigid representation.`, 'Review mass and structural equivalence before engineering use.',target);
  if(c.kind==='OLET'){
   const host=components.get(c.hostPipeId),s=c.hostStationMm,ha=host&&nodes.get(host.from),hb=host&&nodes.get(host.to);
   if(!host||host.kind!=='PIPE'||!pointValid(ha)||!pointValid(hb)||!isNum(s)||s<=0||s>=pointDistance(ha,hb))warn('OUTLET_HOST','topology',`${c.id} has an unresolved or out-of-span OLET host.`, 'Review the straight host pipe and exact station.',target,'hostPipeId');
   else if(existing.length){adjacency.get(existing[0]!)?.add(host.from);adjacency.get(host.from)?.add(existing[0]!)}
  }
  if(c.kind==='NOZZLE'){
   const host=c.nozzleMeta&&components.get(c.nozzleMeta.equipmentId);
   if(!host||host.kind!=='EQUIPMENT')warn('NOZZLE_HOST','topology',`${c.id} references no existing equipment host.`, 'Review the nozzle equipment identity and attachment.',target,'nozzleMeta');
   else if(c.to!==host.from&&c.to!==host.to)warn('NOZZLE_ATTACHMENT','topology',`${c.id} does not attach to an equipment datum joint.`, 'Review the nozzle shell endpoint and explicit equipment datum.',target,'to');
  }
 }
 for(const ids of pipeSpans.values())if(ids.length>1)warn('DUPLICATE_PIPE_SPAN','topology',`Pipes ${ids.join(', ')} share the same two endpoint identities.`, 'Review whether the overlapping pipe records are intentional.',{kind:'component',id:ids[0]});
 for(const [id,owners] of portOwners){
  if(owners.length>2)warn('OVERSUBSCRIBED_PORT','topology',`Joint ${id} has ${owners.length} component ports.`, 'Review the component connections and use an explicit tee or branch as needed.',{kind:'node',id});
  if(owners.length!==2||owners.some(c=>c.kind!=='PIPE'))continue;
  const [a,b]=owners,pa=profiles.get(a!.profileId),pb=profiles.get(b!.profileId),n=nodes.get(id),na=nodes.get(a!.from===id?a!.to:a!.from),nb=nodes.get(b!.from===id?b!.to:b!.from);
  const near=(x:number,y:number)=>isNum(x)&&isNum(y)&&Math.abs(x-y)<=1e-6*Math.max(1,Math.abs(x),Math.abs(y));
  if(pa&&pb&&(!near(pa.odMm,pb.odMm)||!near(pa.wallMm,pb.wallMm)||!near(pa.nominalBoreMm,pb.nominalBoreMm)))warn('SECTION_DISCONTINUITY','topology',`Connected pipes at ${id} have incompatible section dimensions.`, 'Review the source dimensions and provide an explicit reviewed transition where appropriate.',{kind:'node',id});
  if(!visualCorners.has(id)&&pointValid(n)&&pointValid(na)&&pointValid(nb)){
   const ux=na.x-n.x,uy=na.y-n.y,uz=na.z-n.z,vx=nb.x-n.x,vy=nb.y-n.y,vz=nb.z-n.z,u=Math.hypot(ux,uy,uz),v=Math.hypot(vx,vy,vz);
   if(u>0&&v>0&&(ux*vx+uy*vy+uz*vz)/(u*v)>-1+1e-9)warn('MISSING_ELBOW','geometry',`Connected straight pipes turn at joint ${id} without an explicit elbow.`, 'Review the turn and add the intended fitting where applicable.',{kind:'node',id});
  }
 }
 for(const n of d.nodes)if(!linked.has(n.id))warn('ORPHAN_JOINT','topology',`Joint ${n.id} is not referenced by a component.`, 'Attach it to the intended component or remove the orphan joint.',{kind:'node',id:n.id});
 for(const ids of coordinates.values())if(ids.length>1)warn('COINCIDENT_JOINTS','topology',`${ids.length} separate joint identities share exactly the same XYZ: ${ids.join(', ')}.`, 'Inspect connectivity and intended joint identity; no automatic join has been made.',{kind:'node',id:ids[0]});
 const seen=new Set<string>();let connectedGroups=0;
 for(const id of linked){if(seen.has(id))continue;connectedGroups++;seen.add(id);const todo=[id];while(todo.length){const x=todo.pop()!;for(const y of adjacency.get(x)??[])if(!seen.has(y)){seen.add(y);todo.push(y)}}}
 if(connectedGroups>1)warn('MULTIPLE_GROUPS','topology',`The represented geometry has ${connectedGroups} separate identity-connected groups.`, 'Review whether groups are separate intended systems or have a missing connection; no proximity join is applied.',{kind:'model'});
 for(const s of d.supports){
  const target={kind:'support' as const,id:s.id},host=components.get(s.hostPipeId),a=host&&nodes.get(host.from),b=host&&nodes.get(host.to);
  if(!host||!pointValid(a)||!pointValid(b))warn('SUPPORT_HOST','topology',`${s.id} has no resolvable host and endpoints.`, 'Select the source-supported host and station.',target,'hostPipeId');
  else{const len=pointDistance(a,b),atEnd=isNum(s.stationMm)&&(Math.abs(s.stationMm)<=1e-6||Math.abs(s.stationMm-len)<=1e-6);
   if(!isNum(s.stationMm)||s.stationMm<0||s.stationMm>len+1e-6||host.kind!=='PIPE'&&(host.kind!=='RIGID'||!atEnd||s.rows.some(r=>r.kind!=='ANCHOR')))warn('SUPPORT_STATION','topology',`${s.id} has an invalid host or station for its restraint rows.`, 'Review the exact host, station and support family.',target,'stationMm');
  }
  if(!s.rows.length)warn('SUPPORT_NO_ROWS','metadata',`${s.id} has no restraint rows.`, 'Declare the intended support behavior.',target,'rows');
  for(const r of s.rows){
   if(r.kind!=='ANCHOR'&&(!r.orientation||!r.orientation.direction))warn('SUPPORT_DIRECTION_UNKNOWN','metadata',`${s.id} ${r.kind} has no explicit direction/frame in this draft.`, 'Review the source support direction and frame; no direction has been inferred.',target,'orientation');
   if(r.unilateral&&r.orientation?.direction&&!/[+-]$/.test(r.orientation.direction))warn('SUPPORT_SIGN_UNKNOWN','metadata',`${s.id} ${r.kind} is one-way but its direction does not state a sign.`, 'Review the engaged direction in the source and selected calculation.',target,'orientation');
   try{validateSupportMetadata(r)}catch(e){warn('SUPPORT_METADATA_INVALID','metadata',`${s.id} ${r.kind}: ${e instanceof Error?e.message:String(e)}.`, 'Review the declared support family, orientation and source template.',target,'orientation')}
   for(const [field,value] of Object.entries({gapMm:r.gapMm,stiffnessNPerMm:r.stiffnessNPerMm,springRateNPerMm:r.springRateNPerMm,frictionCoefficient:r.frictionCoefficient,travelMm:r.travelMm,coldLoadN:r.coldLoadN}))if(value!==null&&value!==undefined&&(!isNum(value)||value<0))warn('SUPPORT_VALUE_INVALID','metadata',`${s.id} ${r.kind} has invalid ${field}.`, 'Enter an explicit finite nonnegative magnitude or leave it unprovided.',target,field);
   if(['SPRING','SPRINGHANGER'].includes(r.kind)){
    if(r.springRateNPerMm===null||r.springRateNPerMm===undefined)warn('SPRING_RATE_UNDECLARED','metadata',`${s.id} ${r.kind} has no declared spring rate.`, 'Review the spring rate in the applicable support and calculation data.',target,'springRateNPerMm');
    for(const field of ['travelMm','coldLoadN'] as const)if(r[field]===undefined)warn('SPRING_DATA_UNDECLARED','metadata',`${s.id} ${r.kind} has no declared ${field}.`, 'Review whether the selected calculation requires this spring data; no value has been assumed.',target,field);
   }
  }
 }
 const usedProfiles=new Set(d.components.flatMap(c=>[c.profileId,c.secondaryProfileId]).filter(Boolean));
 for(const p of d.profiles){if(!usedProfiles.has(p.id))continue;const target={kind:'profile' as const,id:p.id};
  if(!positive(p.odMm)||!positive(p.wallMm)||!positive(p.nominalBoreMm)||p.odMm<=2*p.wallMm)warn('PROFILE_DIMENSIONS','geometry',`Profile ${p.id} does not define valid positive OD, wall and nominal bore.`, 'Enter source-supported pipe section dimensions.',target);
  if(p.geometryOnly||!p.material.trim()||!positive(p.metalDensity))warn('MATERIAL_UNQUALIFIED','metadata',`Profile ${p.id} has no qualified material / metal density in this draft.`, 'Review material and density where required by the selected calculation.',target);
  if(p.geometryUnknownOperating)warn('OPERATING_UNQUALIFIED','metadata',`Profile ${p.id} has unknown operating properties.`, 'Review fluid and operating conditions for the selected calculation.',target);
  if(![p.temperatureC,p.pressureKPa,p.fluidDensity].every(isNum)||p.fluidDensity<0)warn('OPERATING_INVALID','metadata',`Profile ${p.id} has invalid operating temperature, pressure or fluid density.`, 'Review the explicitly declared operating properties and units.',target);
  if(p.geometryUnknownOperating&&(!p.geometryOnly||[p.temperatureC,p.pressureKPa,p.fluidDensity,p.insulationMm,p.insulationDensity,p.corrosionMm].some(v=>v!==0)))warn('OPERATING_UNKNOWN_INCONSISTENT','metadata',`Profile ${p.id} has conflicting unknown-operating metadata.`, 'Review the geometry-only and operating-property declarations.',target);
  if(p.geometryOnly&&(p.material.trim()!==''||p.metalDensity!==0))warn('GEOMETRY_ONLY_INCONSISTENT','metadata',`Profile ${p.id} has conflicting geometry-only and material declarations.`, 'Review whether material and metal density are explicitly known.',target);
  if(!isNum(p.insulationMm)||p.insulationMm<0||!isNum(p.insulationDensity)||p.insulationDensity<0||p.insulationMm>0&&p.insulationDensity<=0)warn('INSULATION_INVALID','metadata',`Profile ${p.id} has inconsistent insulation thickness / density.`, 'Review explicit insulation properties and mass basis.',target,'insulationMm');
  if(!isNum(p.corrosionMm)||p.corrosionMm<0||isNum(p.wallMm)&&p.corrosionMm>=p.wallMm)warn('CORROSION_INVALID','metadata',`Profile ${p.id} has an invalid corrosion allowance.`, 'Review corrosion allowance against the declared wall.',target,'corrosionMm');
  if(p.catalogue)try{validateCatalogueProfile(p)}catch(e){warn('CATALOGUE_PROFILE_MISMATCH','metadata',`${p.id}: ${e instanceof Error?e.message:String(e)}.`, 'Review exact catalogue section dimensions and provenance.',target,'catalogue')}
 }
 return {method,issues,connectedGroups,methodChecks:(checks[method]??[]).map(([label,location])=>({label,location,status:'not_assessed'}))};
}
