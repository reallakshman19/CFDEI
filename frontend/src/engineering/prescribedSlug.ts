/** Prescribed fully occupied constant-section momentum control, not a slug regime predictor. */
export const slugRevision='R17-prescribed-slug-CV/1' as const;
type V=[number,number,number];
type Pressure={inletGaugePa:number;outletGaugePa:number;externalReference:string;basis:string;combineSteadyControlVolume:boolean};
type Station={id:string;pathStationM:number;inletDirection:V;outletDirection:V;pressure:Pressure|null};
export type PrescribedSlugRequest={schema:'CFDEI-prescribed-slug/1';caseId:string;reviewed:true;basis:string;propertyBasis:string;timingBasis:string;occupancy:'fully-occupied-prescribed';controlVolume:'rigid-fixed-steady-constant-area';densityKgM3:number;areaM2:number;speedMS:number;durationS:number;startTimesS:number[];stations:Station[]};
const object=(x:unknown)=>{if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Explicit object required');return x as Record<string,unknown>};
const only=(o:Record<string,unknown>,keys:string[])=>{if(Object.keys(o).some(k=>!keys.includes(k)))throw Error('Unsupported input field '+Object.keys(o).filter(k=>!keys.includes(k)).join(', '))};
const text=(x:unknown,name:string)=>{if(typeof x!=='string'||!x.trim())throw Error('Missing '+name);return x};
const finite=(x:unknown,name:string,positive=false)=>{if(typeof x!=='number'||!Number.isFinite(x)||(positive&&x<=0))throw Error('Explicit finite '+name+' required');return x};
const vector=(x:unknown):V=>{if(!Array.isArray(x)||x.length!==3)throw Error('Explicit signed global unit vector required');const v=x.map(a=>finite(a,'direction component')) as V;if(Math.abs(Math.hypot(...v)-1)>1e-10)throw Error('Direction must be a signed global unit vector; no automatic normalization');return v};
const array=(x:unknown,name:string)=>{if(!Array.isArray(x))throw Error('Explicit '+name+' required');return x};
export function readPrescribedSlug(x:unknown):PrescribedSlugRequest{
 const o=object(x);only(o,['schema','caseId','reviewed','basis','propertyBasis','timingBasis','occupancy','controlVolume','densityKgM3','areaM2','speedMS','durationS','startTimesS','stations']);
 if(o.schema!=='CFDEI-prescribed-slug/1'||o.reviewed!==true)throw Error('Review current exact prescribed slug case');
 if(o.occupancy!=='fully-occupied-prescribed'||o.controlVolume!=='rigid-fixed-steady-constant-area')throw Error('Only explicitly fully occupied rigid fixed steady constant-area control volume supported');
 const startTimesS=array(o.startTimesS,'event starts').map(x=>finite(x,'event start'));if(!startTimesS.length||startTimesS.length>128||startTimesS.some((t,i)=>t<0||(i>0&&t<=startTimesS[i-1])))throw Error('Require strictly increasing nonnegative prescribed event starts');
 const stations=array(o.stations,'stations').map(x=>{const s=object(x);only(s,['id','pathStationM','inletDirection','outletDirection','pressure']);const pathStationM=finite(s.pathStationM,'physical path station');if(pathStationM<0)throw Error('Nonnegative physical path station required');
 let pressure:Pressure|null=null;if(s.pressure!==null){const p=object(s.pressure);only(p,['inletGaugePa','outletGaugePa','externalReference','basis','combineSteadyControlVolume']);if(typeof p.combineSteadyControlVolume!=='boolean')throw Error('Explicit steady pressure combination choice required');
 pressure={inletGaugePa:finite(p.inletGaugePa,'inlet gauge pressure'),outletGaugePa:finite(p.outletGaugePa,'outlet gauge pressure'),externalReference:text(p.externalReference,'common external pressure reference'),basis:text(p.basis,'separate pressure basis'),combineSteadyControlVolume:p.combineSteadyControlVolume}}
 return {id:text(s.id,'station ID'),pathStationM,inletDirection:vector(s.inletDirection),outletDirection:vector(s.outletDirection),pressure}});
 if(!stations.length||stations.length>64||new Set(stations.map(s=>s.id)).size!==stations.length||stations[0].pathStationM!==0||stations.some((s,i)=>i>0&&s.pathStationM<=stations[i-1].pathStationM))throw Error('Declare unique ordered stations with first at path station zero');
 const densityKgM3=finite(o.densityKgM3,'density',true),areaM2=finite(o.areaM2,'area',true),speedMS=finite(o.speedMS,'slug speed',true),durationS=finite(o.durationS,'full occupancy duration',true);
 if(!(densityKgM3*areaM2*speedMS**2>0)||!Number.isFinite(densityKgM3*areaM2*speedMS**2)||!Number.isFinite(startTimesS[startTimesS.length-1]+durationS+stations[stations.length-1].pathStationM/speedMS))throw Error('Nonfinite prescribed amplitude/timing');
 return {schema:'CFDEI-prescribed-slug/1',caseId:text(o.caseId,'case basis ID'),reviewed:true,basis:text(o.basis,'case/source basis'),propertyBasis:text(o.propertyBasis,'constant property basis'),timingBasis:text(o.timingBasis,'independent timing/occupancy basis'),occupancy:'fully-occupied-prescribed',controlVolume:'rigid-fixed-steady-constant-area',densityKgM3,areaM2,speedMS,durationS,startTimesS,stations};
}
export const slugKey=(x:unknown)=>JSON.stringify(readPrescribedSlug(x));
type Pulse={startS:number;endS:number;momentumOnPipeN:V};
type StationResult={stationId:string;travelDelayS:number;momentumOnPipeN:V;momentumMagnitudeN:number;pressureThrustOnPipeN:V|null;steadyCvWallActionN:V|null;intervals:{startS:number;endS:number}[];overlap:boolean;prescribedMomentumHistory:Pulse[]|null};
export type PrescribedSlugResult={revision:typeof slugRevision;status:'DIAGNOSTIC_ONLY'|'REVIEW_REQUIRED';timingDisposition:'PRESCRIBED_INTERVALS_ONLY'|'REVIEW_REQUIRED_NO_DOUBLE_COUNT';engineeringQualified:false;loadAdoption:'NOT_AUTHORIZED';governingLoadN:null;lof:null;historyConvention:string;stationResults:StationResult[]};
export function solvePrescribedSlug(x:unknown):PrescribedSlugResult{
 const r=readPrescribedSlug(x),amplitude=r.densityKgM3*r.areaM2*r.speedMS**2;
 // Each event's arrival is independently prescribed relative to first route station;
 // no pulse-width inference, no velocity/pressure history prediction, no superposition.
 const overlap=r.startTimesS.some((t,i)=>i>0&&t<r.startTimesS[i-1]+r.durationS);
 const stationResults=r.stations.map(s=>{const delay=s.pathStationM/r.speedMS,intervals=r.startTimesS.map(t=>({startS:t+delay,endS:t+delay+r.durationS})),momentum=s.inletDirection.map((v,i)=>amplitude*(v-s.outletDirection[i])) as V;
 if(intervals.some((v,i)=>v.endS<=v.startS||(i>0&&v.startS<=intervals[i-1].startS)))throw Error('Event timing resolution inadequate at this station');
 const pressure=s.pressure?s.inletDirection.map((v,i)=>r.areaM2*(s.pressure!.inletGaugePa*v-s.pressure!.outletGaugePa*s.outletDirection[i])) as V:null;
 const sum=pressure&&s.pressure!.combineSteadyControlVolume?momentum.map((v,i)=>v+pressure[i]) as V:null;
 if([...momentum,...(pressure??[]),...(sum??[]),Math.hypot(...momentum)].some(v=>!Number.isFinite(v)))throw Error('Nonfinite prescribed vector');
 return {stationId:s.id,travelDelayS:delay,momentumOnPipeN:momentum,momentumMagnitudeN:Math.hypot(...momentum),pressureThrustOnPipeN:pressure,steadyCvWallActionN:sum,intervals,overlap,prescribedMomentumHistory:overlap?null:intervals.map(x=>({...x,momentumOnPipeN:momentum}))}});
 // Also refuse if shifted finite-precision intervals appear to overlap; no double counting.
 const anyOverlap=overlap||stationResults.some(s=>s.intervals.some((v,i)=>i>0&&v.startS<s.intervals[i-1].endS));
 if(anyOverlap)for(const s of stationResults){s.overlap=true;s.prescribedMomentumHistory=null}
 return {revision:slugRevision,status:anyOverlap?'REVIEW_REQUIRED':'DIAGNOSTIC_ONLY',timingDisposition:anyOverlap?'REVIEW_REQUIRED_NO_DOUBLE_COUNT':'PRESCRIBED_INTERVALS_ONLY',engineeringQualified:false,loadAdoption:'NOT_AUTHORIZED',governingLoadN:null,lof:null,historyConvention:'Independent rectangular full-occupancy momentum intervals [start,end), zero outside prescribed intervals only in synthetic momentum contribution. No pressure history inferred; separate static pressure thrust and optional steady CV sum are not a dynamic history or force to adopt. Actions on pipe in signed global XYZ N.',stationResults};
}
export function examplePrescribedSlug(overlap=false):PrescribedSlugRequest{return readPrescribedSlug({schema:'CFDEI-prescribed-slug/1',caseId:'SYNTHETIC-R17-CV',reviewed:true,basis:'Synthetic 90 degree fixed bend momentum control, constant area',propertyBasis:'Explicit synthetic constant density, area and speed; no prediction',timingBasis:'Prescribed independent rectangular full occupancy duration and first-station start times',occupancy:'fully-occupied-prescribed',controlVolume:'rigid-fixed-steady-constant-area',densityKgM3:800,areaM2:.01,speedMS:4,durationS:.5,startTimesS:overlap?[0,.25]:[0,1],stations:[{id:'B1',pathStationM:0,inletDirection:[1,0,0],outletDirection:[0,1,0],pressure:{inletGaugePa:10000,outletGaugePa:5000,externalReference:'Explicit common synthetic external environment pressure',basis:'Separate prescribed static gauge pressures; no inferred history',combineSteadyControlVolume:true}},{id:'B2',pathStationM:10,inletDirection:[0,1,0],outletDirection:[-1,0,0],pressure:null}]})}
