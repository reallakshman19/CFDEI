// Physical pressure disposition takes precedence over historical empirical arithmetic.
// All pressures are absolute Pa; uncertainty is an explicit combined comparison
// half-width, not an inferred instrument specification or a severity probability.
export type CavPhysicalRegime='POSSIBLE_FLASHING'|'POSSIBLE_RECOVERY_CAVITATION'|'SATURATION_BOUNDARY_UNCERTAIN'|'LOCAL_MINIMUM_UNKNOWN'|'VAPOR_PRESSURE_UNKNOWN'|'NO_SUBSATURATION_AT_DECLARED_STATIONS';
export type CavDisposition={physicalRegime:CavPhysicalRegime;disposition:'REVIEW_REQUIRED'|'DIAGNOSTIC_ONLY';reason:string;sbcReviewIndicated:boolean;uncertaintyPa:number|null;engineeringSafe:false};
export function physicalCavitation(up:number,down:number,pv:number,local:number|undefined,uncertainty:number|undefined,score:number|null):CavDisposition{
 if(![up,down,pv,...(local===undefined?[]:[local]),...(uncertainty===undefined?[]:[uncertainty])].every(Number.isFinite)||up<=pv||pv<=0||down<0||down>up||local!==undefined&&(local<0||local>down)||uncertainty!==undefined&&uncertainty<0)throw Error('Require consistent absolute pressures: liquid upstream above Pv, P2 <= P1, and declared local minimum <= P2');
 const u=uncertainty??0;
 let physicalRegime:CavPhysicalRegime,reason:string;
 if(down<pv-u){physicalRegime='POSSIBLE_FLASHING';reason='Declared downstream pressure below vapor pressure.'}
 else if(Math.abs(down-pv)<=u||up-pv<=u){physicalRegime='SATURATION_BOUNDARY_UNCERTAIN';reason='Declared pressure at saturation or within stated pressure uncertainty.'}
 else if(local===undefined){physicalRegime='LOCAL_MINIMUM_UNKNOWN';reason='Local minimum not supplied; recovery cavitation cannot be excluded.'}
 else if(local<pv-u){physicalRegime='POSSIBLE_RECOVERY_CAVITATION';reason='Declared sub-saturation local minimum with downstream recovery.'}
 else if(Math.abs(local-pv)<=u){physicalRegime='SATURATION_BOUNDARY_UNCERTAIN';reason='Local minimum at saturation or within stated pressure uncertainty.'}
 else{physicalRegime='NO_SUBSATURATION_AT_DECLARED_STATIONS';reason='No sub-saturation at the declared stations only; latent conditions not excluded.'}
 const review=physicalRegime!=='NO_SUBSATURATION_AT_DECLARED_STATIONS'||score===null||score>=.3;
 return {physicalRegime,disposition:review?'REVIEW_REQUIRED':'DIAGNOSTIC_ONLY',reason:reason+(uncertainty===undefined?' Pressure uncertainty not supplied; nominal comparison only.':'')+(score!==null&&score===0&&review?' Historical zero score is non-governing.':''),sbcReviewIndicated:review,uncertaintyPa:uncertainty??null,engineeringSafe:false};
}
