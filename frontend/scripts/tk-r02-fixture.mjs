// Deliberately synthetic 4 m uniform source cantilever and a distinct nearby
// second pipe that allows an explicit working topology repair falsifier.
import {createHash} from 'node:crypto';
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,authoredExport} from '../src/engineering/uxml/pipingAuthoring.ts';
export const sha=s=>createHash('sha256').update(s).digest('hex');
export const prov={source:'Independent synthetic fixture',sourceDate:'2026-12-27',sourceRevision:'1',reviewer:'Test reviewer',basis:'Explicit benchmark values only'};
export const fieldOperating={phase:'empty',massState:'dry',temperatureC:'20',pressureDatum:'absolute',pressurePa:'101325',insulationMm:'0',insulationDensityKgM3:'0',duty:'Synthetic diagnostic only'};
export const fieldSection={odMm:'100',wallMm:'5',corrosionMm:'0',material:'Synthetic steel',materialTemperatureC:'20',youngGPa:'200',shearGPa:'76.9',metalDensityKgM3:'7850'};
export const fieldBoundary=mechanical=>({equipmentState:'operating',mechanical,acoustic:'rigid'});
export function fixture(withSupport=false,declaredMass=null){
 let d=addAuthorProfile({...blankAuthorDraft(),name:'TK-R02 synthetic source',basis:'Independent 4 m straight route fixture; not plant qualification'}, {id:'P1',description:'Nominal source geometry only',material:'Steel',temperatureC:20,pressureKPa:101.325,metalDensity:7850,fluidDensity:0,insulationMm:0,insulationDensity:0,corrosionMm:0,nominalBoreMm:80,odMm:100,wallMm:5});
 for(const [id,x] of [['A',0],['B',4000],['C',4003],['D',8003]])d=addAuthorNode(d,{id,x,y:0,z:0});
 for(const [id,from,to] of [['E1','A','B'],['E2','C','D']])d=addAuthorComponent(d,{...blankAuthorComponent('PIPE'),id,line:'R02',profileId:'P1',from,to,dryMassKg:id==='E1'?declaredMass:null});
 if(withSupport)d=addAuthorSupportRow(d,'S1','E1',2000,{kind:'REST',unilateral:false,gapMm:0,stiffnessNPerMm:null,springRateNPerMm:null,orientation:{frame:'GLOBAL',direction:'Z'}});
 const exp=authoredExport(d);return {source:exp.xml,draft:{...exp.geometry,source:{...exp.geometry.source,sha256:sha(exp.xml)}}};
}
export const declare=(blank,fields,provenance=prov)=>({...blank(),fields:{...blank().fields,...fields},provenance,reviewed:true});
export const expectedCantilever=(E=200e9,rho=7850,L=4,D=.1,t=.005)=>{const A=Math.PI*(D*D-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64;return 1.875104068711961**2/(2*Math.PI*L*L)*Math.sqrt(E*I/(rho*A))};
