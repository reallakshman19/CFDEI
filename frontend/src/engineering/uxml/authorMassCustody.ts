// Authoring only: an explicit total dry mass belongs to its acquired physical
// configuration. Never scale a source value, guess a substitute or infer zero.
// The previous value remains in the existing undo/history snapshot.
import type {AuthorDraft,AuthorComponent,AuthorProfile} from './pipingAuthoring.ts';
import {distance} from './model.ts';

const sorted=(x:Record<string,number>)=>Object.entries(x).sort(([a],[b])=>a.localeCompare(b));
const profileBasis=(p:AuthorProfile|undefined)=>p?JSON.stringify([
 p.odMm,p.wallMm,p.nominalBoreMm,p.material,p.metalDensity,p.geometryOnly??false,
 p.insulationMm,p.insulationDensity,p.corrosionMm,p.nps??null,p.schedule??null,
 p.pressureClass??null,p.facing??null,p.catalogue?.id??null,p.catalogue?.commit??null,p.catalogue?.sourceRow??null,
]):null;
const sameLength=(a:number,b:number)=>Math.abs(a-b)<=Math.max(1e-6,1e-12*Math.max(a,b));

/** Invariant local distances are independent of world translation/rotation.
 * For a visual elbow the declared radius and angle determine physical length;
 * the CP-only representation may be converted without changing that fitting. */
function physicalBasis(d:AuthorDraft,c:AuthorComponent){
 const profile=profileBasis(d.profiles.find(p=>p.id===c.profileId));
 const secondary=c.secondaryProfileId?profileBasis(d.profiles.find(p=>p.id===c.secondaryProfileId)):null;
 const shape=JSON.stringify([c.kind,profile,secondary,c.radiusMm,c.angleDeg,sorted(c.dimensions),c.matingFace,
  c.catalogue?.id??null,c.catalogue?.commit??null,c.catalogue?.sourceRow??null]);
 if(c.kind==='ELBOW')return {shape,lengths:[]};
 const roles=[c.from,c.center,c.to,c.branch,c.branchOpposite??''].filter(Boolean);
 const points=roles.map(id=>d.nodes.find(n=>n.id===id));
 if(points.some(p=>!p))return null;
 const lengths:number[]=[];
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)lengths.push(distance(points[i]!,points[j]!));
 return {shape,lengths};
}
export function invalidateChangedDryMass(before:AuthorDraft,after:AuthorDraft):AuthorDraft{
 const old=new Map(before.components.map(c=>[c.id,c])),cleared:string[]=[];
 const components=after.components.map(c=>{
  const previous=old.get(c.id);
  // A geometry operation can retain or clear an old value, but a newly
  // supplied distinct mass is explicit input, not inherited source mass.
  if(!previous||previous.dryMassKg===null||c.dryMassKg===null||c.dryMassKg!==previous.dryMassKg)return c;
  // A still-bound catalogue product has a source-defined mass rather than a
  // span-dependent custom total. Keep it for the existing catalogue geometry
  // validator to accept or reject; do not mask a mismatched port with a mass edit.
  if(c.catalogue&&previous.catalogue&&c.catalogue.id===previous.catalogue.id&&c.catalogue.commit===previous.catalogue.commit&&c.catalogue.sourceRow===previous.catalogue.sourceRow)return c;
  const a=physicalBasis(before,previous),b=physicalBasis(after,c);
  if(a&&b&&a.shape===b.shape&&a.lengths.length===b.lengths.length&&a.lengths.every((v,i)=>sameLength(v,b.lengths[i]!)))return c;
  cleared.push(c.id);return {...c,dryMassKg:null};
 });
 return cleared.length?{...after,components}:after;
}
export function clearedDryMassIds(before:AuthorDraft,after:AuthorDraft):string[]{
 const previous=new Map(before.components.map(c=>[c.id,c]));
 return after.components.filter(c=>c.dryMassKg===null&&previous.has(c.id)&&previous.get(c.id)!.dryMassKg!==null).map(c=>c.id);
}
export function dryMassChangeNotice(before:AuthorDraft,after:AuthorDraft):string{
 const ids=clearedDryMassIds(before,after);
 return ids.length?' Explicit dry mass cleared for '+ids.join(', ')+'; enter independently verified mass.':'';
}
