// Visual overlays never introduce result values; unevaluated/stale is grey,
// not a calculated zero. Existing method classification is used without
// turning screening bands or source dB into design acceptance.
export type SourceOverlay={status:string;color:string;label:string;dashed?:boolean};
export const unknownOverlay=(label='NOT ASSESSED'):SourceOverlay=>({status:'UNASSESSED',color:'#94a3b8',label,dashed:true});
export function reviewOverlay(knownLength:boolean,reviewed:boolean):SourceOverlay{return !knownLength?{status:'UNRESOLVED',color:'#fbbf24',label:'Unresolved engineering length',dashed:true}:reviewed?{status:'REVIEWED_INPUT',color:'#2dd4bf',label:'Input explicitly reviewed'}:unknownOverlay('Input review pending');}
export function sourcePowerOverlay(value:unknown,current:boolean):SourceOverlay{return current&&typeof value==='number'&&Number.isFinite(value)?{status:'ASSESSED_SOURCE',color:'#38bdf8',label:'Source PWL '+Number(value.toPrecision(7))+' dB (no severity classification)'}:unknownOverlay('Source PWL not currently assessed');}
const bands:Record<string,string>={LOW:'#2dd4bf',MEDIUM:'#facc15',HIGH:'#fb923c',VERY_HIGH:'#ef4444'};
export function fivScreenOverlay(lof:unknown,band:unknown,current:boolean):SourceOverlay{
 if(!current||typeof lof!=='number'||!Number.isFinite(lof)||typeof band!=='string'||!bands[band])return unknownOverlay('No current FIV selected-span screen');
 return {status:band,color:bands[band]!,label:'FIV screening LOF '+Number(lof.toPrecision(7))+' · '+band+'; not engineering acceptance'};
}
