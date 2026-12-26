// Explicitly restricted separate synthetic batch authoring route. This is not
// an interactive CAD envelope expansion or an analysis mesh.
import type {AuthorDraft,AuthorComponent,AuthorNode,AuthorProfile,AuthorSupport} from './pipingAuthoring.ts';
export const LARGE_AUTHOR_TIERS=[1000,5000,10000] as const;
export const LARGE_AUTHOR_MAX_UXML_BYTES=64*1024*1024;
export const LARGE_AUTHOR_MAX_RECORDS=100000;
export type LargeAuthorRecipe={schema:'CFDEI-large-authoring-recipe/1';targetJoints:typeof LARGE_AUTHOR_TIERS[number];reviewed:boolean;basis:string};
export function readLargeAuthorRecipe(raw:unknown):LargeAuthorRecipe{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Explicit large synthetic authoring recipe required');
 const r=raw as Record<string,unknown>;
 if(Object.keys(r).sort().join('|')!=='basis|reviewed|schema|targetJoints'||r.schema!=='CFDEI-large-authoring-recipe/1'||!LARGE_AUTHOR_TIERS.includes(r.targetJoints as LargeAuthorRecipe['targetJoints'])||r.reviewed!==true||typeof r.basis!=='string'||r.basis.trim().length<8||r.basis.length>240||/[^\x20-\x7E]/.test(r.basis))throw Error('Review an exact 1,000 / 5,000 / 10,000-joint synthetic batch recipe and basis');
 return {schema:r.schema,targetJoints:r.targetJoints as LargeAuthorRecipe['targetJoints'],reviewed:true,basis:r.basis};
}
export const LARGE_AUTHOR_PROFILE:AuthorProfile={id:'P6',description:'Synthetic explicitly declared OD/wall; no catalogue certification',material:'Synthetic steel',odMm:168.3,wallMm:7.11,nominalBoreMm:150,temperatureC:20,pressureKPa:0,metalDensity:7850,fluidDensity:0,insulationMm:0,insulationDensity:0,corrosionMm:0};
export const LARGE_AUTHOR_TEE_DRY_MASS_KG=12.5;
const component=(kind:'PIPE'|'TEE',id:string,line:string,from:string,to:string,center='',branch=''):AuthorComponent=>({id,kind,line,profileId:'P6',secondaryProfileId:kind==='TEE'?'P6':'',from,center,to,branch,radiusMm:null,angleDeg:null,dryMassKg:kind==='TEE'?LARGE_AUTHOR_TEE_DRY_MASS_KG:null,hostPipeId:'',hostStationMm:null,dimensions:{},matingFace:''});
export function buildLargeAuthorDraft(input:LargeAuthorRecipe):AuthorDraft{
 const r=readLargeAuthorRecipe(input),nodes:AuthorNode[]=[],components:AuthorComponent[]=[],supports:AuthorSupport[]=[];
 const n=Math.floor((r.targetJoints-2)/34),reaches=r.targetJoints-2-4*n,per=Math.floor(reaches/n),extra=reaches%n;
 const node=(id:string,x:number,y:number)=>{nodes.push({id,x,y,z:0});return id};
 const pipe=(id:string,line:string,from:string,to:string)=>{components.push(component('PIPE',id,line,from,to));};
 const support=(id:string,hostPipeId:string,stationMm:number)=>supports.push({id,hostPipeId,stationMm,rows:[{kind:'REST',unilateral:false,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null}]});
 let prior=node('TRUNK-A',0,0);
 for(let i=1;i<=n;i++){
  const t='T'+i,x=i*4000,sgn=i%2?1:-1,from=node(t+'.IN',x-143,0),cp=node(t+'.CP',x,0),out=node(t+'.OUT',x+143,0),br=node(t+'.BR',x,sgn*143);
  pipe('MAIN'+i,'MAIN',prior,from);components.push(component('TEE',t,'MAIN',from,out,cp,br));prior=out;
  let last=br;for(let j=1;j<=per+(i<=extra?1:0);j++){const id=t+'.P'+j,end=node(t+'.N'+j,x,sgn*(143+j*1000));pipe(id,t,last,end);if(j%10===0)support(t+'.S'+j,id,500);last=end;}
 }
 const end=node('TRUNK-END',(n+1)*4000,0);pipe('MAIN'+(n+1),'MAIN',prior,end);
 // Add exact mid-axis mainline stations without moving source joints.
 for(let i=1;i<=Math.floor(n/2);i++)support('MAIN-S'+i,'MAIN'+i,1000);
 if(nodes.length!==r.targetJoints)throw Error('Exact requested authored joint count not achieved');
 return {schema:'CFDEI-piping-authoring/1',name:'R23-synthetic-large-'+r.targetJoints,basis:r.basis+'; fixed PIPE/TEE geometry and exact dry synthetic mass declaration only',revision:nodes.length+components.length+supports.length+1,nodes,profiles:[{...LARGE_AUTHOR_PROFILE}],components,supports};
}
export function assertExactLargeAuthorDraft(d:AuthorDraft,input:LargeAuthorRecipe){
 const expected=buildLargeAuthorDraft(input);
 // The linked large batch route accepts only the exact deterministic authoring
 // recipe. Arbitrary edited/imported CAD drafts are not smuggled through it.
 if(JSON.stringify(d)!==JSON.stringify(expected))throw Error('Large batch draft differs from exact reviewed recipe; no arbitrary geometry adoption');
 return d;
}
