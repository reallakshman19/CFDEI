export type MeshLevel="coarse"|"medium"|"fine";
type Common={id:string;label:string;group:string;source:string;pipeId:number;density:number;viscosity:number;velocity:number;duration:number;burn:number;fs:number;cutoff:number;mesh:MeshLevel;precursor:boolean};
export type NativeBenchmark=Common & ({kind:"elbow_fit_des";radius:number}|{kind:"deadleg_fip_les";geometry:"square_surrogate"|"circular_saddle";length:number;diameter:number;probes:string;cells:number}|{kind:"thermowell_viv_fsi";sectors:number;axial:number;observedWindows:number});
const levels:MeshLevel[]=["coarse","medium","fine"];
const cases:NativeBenchmark[]=[];
const common=(id:string,label:string,group:string,source:string,mesh:MeshLevel,pipeId:number,density:number,viscosity:number,velocity:number,duration:number,burn:number,fs:number,cutoff:number,precursor=true):Common=>({id,label,group,source,mesh,pipeId,density,viscosity,velocity,duration,burn,fs,cutoff,precursor});
for(const mesh of levels){
 const period=(15+1.5*Math.PI/2)*.12/5;
 cases.push({...common("FIT-"+mesh,"FIT elbow R/D 1.5 · "+mesh,"Archived native inputs","P3C matched OpenFOAM histories",mesh,.12,998,.001,5,6*period,period,500,200),kind:"elbow_fit_des",radius:1.5});
}
function fip(geometry:"square_surrogate"|"circular_saddle",mesh:MeshLevel,length:number,velocity:number,sweep:boolean):NativeBenchmark{
 const period=4*length/347.2,cells=[6,8,10][levels.indexOf(mesh)],group=sweep?"Configured circular sweep inputs":"Archived native inputs";
 return {...common(`FIP-${sweep?"sweep":geometry}-L${length}-U${velocity}-${mesh}`,`${sweep?"Sweep":geometry==="square_surrogate"?"FIP square":"FIP circular"} · L ${length} m · U ${velocity} m/s · ${mesh}`,group,sweep?"P3C circular-tee-parametric workflow input; no archived result applied":"P3C 50-cycle OpenFOAM histories",mesh,.12,1.1766,1.85e-5,velocity,(sweep?18:60)*period,(sweep?6:10)*period,sweep?4000:2000,sweep?1600:800),kind:"deadleg_fip_les",geometry,length,diameter:.055,probes:sweep?"0.15, 0.5, 0.85":"",cells};
}
for(const mesh of levels)cases.push(fip("square_surrogate",mesh,.22,10,false));
for(const mesh of ["coarse","medium"] as const)cases.push(fip("circular_saddle",mesh,.22,10,false));
for(const length of [.18,.22,.30])for(const velocity of [5,10,15])for(const mesh of levels)cases.push(fip("circular_saddle",mesh,length,velocity,true));
for(const [mesh,sectors,axial,extended] of [["coarse",8,8,false],["medium",16,12,false],["fine",24,16,false],["coarse",8,8,true]] as const){
 cases.push({...common("TW-"+mesh+(extended?"-long":""),"Thermowell coupled · "+mesh+(extended?" · 0.08 s":" · 0.006 s"),"Archived native inputs","Native coupled fixture, workflow 50618325874; prefill only",mesh,.3334,998,.001,3,extended ? .08 : .006,extended ? .02 : .001,2000,800,false),kind:"thermowell_viv_fsi",sectors,axial,observedWindows:extended?1304:98});
}
export const nativeBenchmarks:readonly NativeBenchmark[]=cases;
