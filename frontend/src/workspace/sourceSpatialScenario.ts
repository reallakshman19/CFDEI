import {listFitSourceSpans} from './fitSourceSpan.ts';
import {rec,type GeometryDraft} from '../engineering/uxml/model.ts';
import type {SpatialTopology,SpatialEdge} from './sourceSpatialTopology.ts';
import {validateSpatialScenario,type SpatialScenario,type BeamMember,type FrameMember} from '../engineering/modal/spatialFrameModes.ts';
export type SpatialOptions={eGPa:number;poisson:number;filled:boolean;insulated:boolean;basis:string;fixedJoints:string[];reviewed:boolean};
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
export function sourceSpatialScenario(g:GeometryDraft,t:SpatialTopology,o:SpatialOptions):SpatialScenario{
 if(t.sourceSha256!==g.source.sha256||t.sourceRevision!==g.revision||t.groups.length!==1)throw Error('A single connected working source graph is required');
 if(t.issues.some(x=>!x.startsWith('Visual-corner elbow at ')&&!x.startsWith('Declared source connection not coincident:')))throw Error('Unresolved source topology evidence; inspect source issues before diagnostic');
 if(t.issues.some(x=>x.startsWith('Declared source connection not coincident:')&&!t.repairs.some(r=>{const node=t.nodes.find(n=>n.id===r.from);return node?.anchors.some(a=>x.includes(a))&&node.anchors.filter(a=>x.includes(a)).length>=2})))throw Error('Unreviewed source connection gap; inspect and repair before solving');
 if(!positive(o.eGPa)||o.eGPa>500||!positive(o.poisson)||o.poisson>=.5||!o.basis.trim()||!o.fixedJoints.length)throw Error('Enter explicit E (0–500 GPa), Poisson ratio (0–0.5), support choices and modelling basis');
 const comps=new Map(g.components.map(c=>[c.id,c])),beams=new Map<string,BeamMember>(),dryMass=new Map<string,number>();
 const spanValues=new Map(listFitSourceSpans(g).map(x=>[x.segment.id,x]));
 const E=o.eGPa*1e9,G=E/(2*(1+o.poisson));
 for(const e of t.edges.filter(e=>e.structural==='pipe')){
  const c=comps.get(e.componentId),s=c?.section,a=rec(c?.raw.rawAttributes);
  const v=spanValues.get(e.segmentId),rho=v?.metal.value,fluid=v?.fluid.value,ins=a['INSULATION-DENSITY-KG-M3'],it=a['INSULATION-THICKNESS'];
  const eng=rec(rec(c?.raw.derived).engineeringAttributes);if(o.insulated&&(['INSULATION-DENSITY-KG-M3','INSULATION-THICKNESS'].some(k=>eng[k]!==undefined&&eng[k]!==a[k])))throw Error('Conflicting explicit insulation properties '+e.id);
  if(!s||!positive(rho)||!positive(s.odMm)||!positive(s.wallMm)||s.idMm<=0||o.filled&&!positive(fluid)||o.insulated&&(!positive(ins)||!positive(it)))throw Error('Incomplete source pipe properties for '+e.id);
  const d=s.odMm/1000,b=s.idMm/1000,A=Math.PI*(d*d-b*b)/4,I=Math.PI*(d**4-b**4)/64,J=2*I,steel=A*rho;
  const m=steel+(o.filled?Math.PI*b*b/4*Number(fluid):0)+(o.insulated?Math.PI*((d+2*Number(it)/1000)**2-d*d)/4*Number(ins):0);
  beams.set(e.id,{id:e.id,kind:'beam',from:e.from,to:e.to,E,G,A,I,J,massKgM:m,torsionalInertiaKgM:rho*J,basis:`Source nominal OD ${s.odMm} mm, wall ${s.wallMm} mm, metal ${rho} kg/m³; ${o.filled?'source fluid '+fluid:'dry'}; ${o.insulated?'source insulation '+it+' mm / '+ins+' kg/m³':'insulation excluded'}; entered common E/G`});dryMass.set(e.id,steel);
 }
 const near=(e:SpatialEdge)=>{const visited=new Set([e.from,e.to]),q=[...visited];while(q.length){const next:string[]=[],mass:number[]=[];for(const n of q)for(const x of t.edges.filter(x=>x.from===n||x.to===n)){if(dryMass.has(x.id))mass.push(dryMass.get(x.id)!);else {const other=x.from===n?x.to:x.from;if(!visited.has(other)){visited.add(other);next.push(other)}}}if(mass.length)return mass.reduce((s,m)=>s+m,0)/mass.length;q.splice(0,q.length,...next)}throw Error('No adjacent pipe mass basis for '+e.id)};
 const hasArc=t.edges.some(e=>e.structural==='arc-review');
 const nodes=t.nodes.map(n=>({id:n.id,xyzM:{x:n.pointMm.x/1000,y:n.pointMm.y/1000,z:n.pointMm.z/1000}}));
 const members:FrameMember[]=[];
 for(const e of t.edges){
  if(beams.has(e.id)){members.push(beams.get(e.id)!);continue;}
  if(e.structural==='outlet-offset-review'){members.push({id:e.id,kind:'rigid',from:e.from,to:e.to,massKg:0,basis:'Explicit source OLET host kinematic offset only; no separate material mass'});continue;}
  const c=comps.get(e.componentId),a=rec(c?.raw.rawAttributes),d=rec(rec(c?.raw.derived).dimensions);
  const weights=[a['DRY-MASS-KG'],a.WEIGHT,d.weightKg].filter(positive);
  if(weights.some(x=>Math.abs(x-weights[0]!)>1e-6))throw Error('Conflicting fitting mass '+e.id);
  const len=t.edges.filter(x=>x.componentId===e.componentId&&x.structural!=='outlet-offset-review').reduce((s,x)=>s+x.lengthMm,0);
  const mass=weights.length?weights[0]!*e.lengthMm/len:near(e)*e.lengthMm/1000;
  if(e.structural==='arc-review'&&c?.arc){
   const cpId=e.id+':CP';nodes.push({id:cpId,xyzM:{x:c.arc.cornerMm.x/1000,y:c.arc.cornerMm.y/1000,z:c.arc.cornerMm.z/1000}});
   members.push({id:e.id+':1',kind:'rigid',from:e.from,to:cpId,massKg:mass/2,basis:'Provisional two-segment miter tangent approximation for native true-arc elbow; open Operating Review for curved ArcMember flexibility'});
   members.push({id:e.id+':2',kind:'rigid',from:cpId,to:e.to,massKg:mass/2,basis:'Provisional two-segment miter tangent approximation for native true-arc elbow; open Operating Review for curved ArcMember flexibility'});
   continue;
  }
  members.push({id:e.id,kind:'rigid',from:e.from,to:e.to,massKg:mass,basis:weights.length?'Reviewed rigid surrogate with source component dry mass, allocated by length':'Reviewed rigid surrogate; dry nominal adjacent-pipe mass/length estimate; not catalogue mass'});
 }
 const supports=o.fixedJoints.map(id=>{const n=t.nodes.find(x=>x.id===id);if(!n)throw Error('Unknown chosen joint '+id);return {nodeId:id,fixed:[true,true,true,true,true,true] as [boolean,boolean,boolean,boolean,boolean,boolean],springs:[0,0,0,0,0,0] as [number,number,number,number,number,number],basis:'Explicit diagnostic six-DOF clamp at selected joint; source label is not proof of operating restraint'}});
 const assumptions=['PROVISIONAL diagnostic only: '+o.basis,'Uniform manually entered elastic moduli; not temperature-qualified; nominal walls, no corrosion deduction',hasArc?'Provisional rigid mitered tangent surrogate used for true-arc elbows in quick preview; switch to Operating Review for true curved-beam ArcMember + flexibility factors':'Exact connected working graph; visual-corner elbows are sharp welded junctions with no elbow flexibility or separate arc mass','Rigid fitting ties; declared fitting dry mass or adjacent nominal tube estimate; fitting contents/insulation excluded','Only selected joints clamped; every other restraint (including guides, rests, gaps and spring cans) left free; no operating contact claim','No pressure, prestress, thermal load, damping or FIV/LOF assessment',t.repairs.length?'Working endpoint repairs explicitly reviewed; original UXML unchanged':'No working endpoint repairs; original UXML unchanged'];
 const result:SpatialScenario={schema:'CFDEI-spatial-frame-modal/1',sourceDigest:t.sourceSha256,caseId:g.id+'-provisional-3D',nodes,members,supports,reviewed:o.reviewed,meshLevels:[1,2,4],modeCount:3,assumptions};
 validateSpatialScenario({...result,reviewed:true});return result;
}
