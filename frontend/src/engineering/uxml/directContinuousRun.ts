// Direct UI-only commands: independent, individually dimensioned pipe spans
// and explicit composition of previously reviewed assemblies. No implicit source inference.
import {directAxialSequence,type DirectAxialRow,type DirectDefaults,type DirectPoint} from './directAuthoring.ts';
import {defineAssembly,type ReviewedAssembly} from './directAssemblies.ts';
import type {AuthorDraft} from './pipingAuthoring.ts';
import type {PointMm} from './model.ts';
import {profileFingerprint} from './directProjectDefaults.ts';

export function appendReviewedAssembly(d:AuthorDraft,rows:readonly DirectAxialRow[],assembly:ReviewedAssembly):DirectAxialRow[]{
 if(rows.length+assembly.rows.length>64)throw Error('Assembly limit is 64 physical members');
 for(const row of assembly.rows)for(const id of [row.profileId,...(row.secondaryProfileId?[row.secondaryProfileId]:[])]){
  const profile=d.profiles.find(p=>p.id===id);
  if(!profile||profileFingerprint(profile)!==assembly.profileBindings[id])throw Error('Assembly profile/source changed: '+id+'. Review and redefine the template.');
 }
 return [...structuredClone(rows),...structuredClone(assembly.rows)];
}
export function continuousPipeRows(d:AuthorDraft,settings:DirectDefaults,lengths:readonly number[],reverse=false):DirectAxialRow[]{
 if(!lengths.length||lengths.length>64)throw Error('Enter 1–64 individually reviewed pipe lengths');
 if(!d.profiles.some(p=>p.id===settings.profileId))throw Error('Select a reviewed active pipe profile');
 return lengths.map(length=>{
  if(!Number.isFinite(length)||length<.002)throw Error('Each physical pipe needs a positive length of at least 0.002 mm');
  return {kind:'PIPE',length,mass:null,profileId:settings.profileId,reverse};
 });
}
export function placeContinuousRun(d:AuthorDraft,settings:DirectDefaults,start:DirectPoint,vector:PointMm,lengths:readonly number[],reverse=false,independent=false){
 return directAxialSequence(d,settings,start,vector,continuousPipeRows(d,settings,lengths,reverse),independent);
}
// Explicitly review each variation; never alter the saved template or reuse
// a catalogue-bound fitting's mass or dimensions as an editable manual row.
export function varyReviewedAssembly(d:AuthorDraft,assembly:ReviewedAssembly,index:number,length:number,mass:number|null):ReviewedAssembly{
 const rows=appendReviewedAssembly(d,[],assembly);
 const row=rows[index];if(!row||!Number.isInteger(index))throw Error('Choose a physical assembly row');
 if(row.catalogue)throw Error('Catalogue-bound row cannot be overridden; select a new reviewed catalogue entry');
 rows[index]={...row,length,mass};
 return defineAssembly(d,assembly.name+' (placement variation)',rows);
}

/** Compact direct command: positive decimal lengths only, no coordinates,
 * formulas, CSV, component records, source imports or hidden topology. */
export function parseRunLengths(text:string):number[]{
 const t=text.trim();if(!t)throw Error('Enter one or more space-separated span lengths');
 const tokens=t.split(/ +/);if(tokens.length>64||tokens.some(t=>!/^\d+(?:\.\d+)?$/.test(t)))throw Error('Use 1–64 positive decimal lengths separated by spaces');
 const lengths=tokens.map(Number);if(lengths.some(n=>!Number.isFinite(n)||n<.002))throw Error('Each span must be at least 0.002 mm');
 return lengths;
}
