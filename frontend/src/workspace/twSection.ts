import type {FieldValues} from '../engineering/values.ts';
import type {Method} from '../engineering/runner.ts';
export const isTw=(m:Method)=>m==='TW'||m==='TW_EI';
export const sectionKeys=['tw_parent_od_m','tw_parent_wall_m','tw_parent_basis','tw_parent_mount_detail','tw_operating_basis'] as const;
export const entered=(v:unknown)=>typeof v==='number'||typeof v==='string'&&v.trim()!=='';
export const finite=(v:unknown)=>entered(v)&&(typeof v==='number'||typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim()))&&Number.isFinite(Number(v))?Number(v):undefined;
export function sectionContext(v:FieldValues){
 const od=finite(v.tw_parent_od_m),wall=finite(v.tw_parent_wall_m),L=finite(v.length_m);
 const issues:string[]=[];
 if(entered(v.tw_parent_od_m)&&!(od!==undefined&&od>0))issues.push('Parent OD must be positive.');
 if(entered(v.tw_parent_wall_m)&&!(wall!==undefined&&wall>0))issues.push('Parent wall must be positive.');
 if(od!==undefined&&wall!==undefined&&od<=2*wall)issues.push('Parent wall leaves no internal bore.');
 const id=issues.length===0&&od!==undefined&&wall!==undefined&&od>0&&wall>0?od-2*wall:undefined;
 const assessed=id!==undefined&&typeof v.tw_parent_basis==='string'&&v.tw_parent_basis.trim()!==''&&typeof v.tw_parent_mount_detail==='string'&&v.tw_parent_mount_detail.trim()!=='';
 return {od,wall,id,assessed,issues,clearance:id!==undefined&&L!==undefined&&L>0?id-L:undefined};
}
export function profileIssues(method:Method,v:FieldValues){
 const errors:string[]=[];const L=finite(v.length_m),D=finite(v.root_od_m),B=finite(v.tip_od_m),d=finite(v.bore_m),step=finite(v.reduced_length_m),shape=method==='TW_EI'?v.shape:v.geometry;
 if(L!==undefined&&L<=0)errors.push('Insertion length must be positive.');
 if(D!==undefined&&D<=0||B!==undefined&&B<=0)errors.push('Outer diameters must be positive.');
 if(D!==undefined&&B!==undefined&&B>D)errors.push('Tip OD cannot exceed root OD.');
 if(d!==undefined&&(d<0||D!==undefined&&d>=D||B!==undefined&&d>=B))errors.push('Bore must be smaller than both outer diameters.');
 if(shape==='straight'&&D!==undefined&&B!==undefined&&D!==B)errors.push('Straight profile requires equal diameters.');
 if(shape==='stepped'&&step!==undefined&&(step<=0||L!==undefined&&step>=L))errors.push('Reduced step length must lie strictly inside insertion.');
 const loc=finite(v.sensor_point_location_m);
 if(method==='TW'&&loc!==undefined&&(loc<0||L!==undefined&&loc>L))errors.push('Sensor station lies outside insertion.');
 return errors;
}
export type Handle='length_m'|'root_od_m'|'tip_od_m'|'bore_m'|'reduced_length_m'|'sensor_point_location_m';
export function dragValue(key:Handle,values:FieldValues,dx:number,dy:number){
 const start=finite(values[key]),L=finite(values.length_m),D=finite(values.root_od_m);
 if(start===undefined||!L||!D||L<=0||D<=0||!Number.isFinite(dx)||!Number.isFinite(dy))return undefined;
 // Horizontal mapping uses committed insertion scale; diameter uses committed root scale.
 const delta=key==='length_m'||key==='sensor_point_location_m'?dx*L/305:key==='reduced_length_m'?-dx*L/305:-dy*D/31;
 return Math.round((start+delta)*100000)/100000;
}
export function twSourceAuthority(){return {source:'EI T4 historical correlation',controlledMaster:'NOT_QUALIFIED',asme:'NOT_IMPLEMENTED',parentGeometry:'CONTEXT_ONLY',autoSchedule:false,autoSpring:false,engineeringQualified:false} as const;}
