// Presentation-only previews and exact probes. Existing worker gates remain authoritative.
import {supportSpan} from '../engineering/fit.ts';
import {mesh} from '../engineering/mesh.ts';
import {dfgPlan,readDfgInputs} from '../engineering/dfgFlow.ts';
import {integer,number,type FieldValues,type EngineeringResult} from '../engineering/values.ts';
export const diagnosticMethods=['FIT_SUPPORT','FLOW2D','DFG2D','ACOUSTIC2D'] as const;
export type DiagnosticMethod=typeof diagnosticMethods[number];
export const isDiagnosticMethod=(m:string):m is DiagnosticMethod=>(diagnosticMethods as readonly string[]).includes(m);
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export function diagnosticNumericInvalid(method:DiagnosticMethod,key:string,raw:string):boolean{
 if(!numeric.test(raw.trim())||!Number.isFinite(Number(raw)))return true;
 const n=Number(raw);
 if(key==='pressure_gradient_pa_m'||key==='center_x_m'||key==='center_y_m')return false;
 if(key==='sample_start_s')return n<0;
 if(key==='od_mm')return n<60||n>762;
 const range:Record<string,[number,number]>={nx:method==='ACOUSTIC2D'?[2,32]:[4,160],ny:method==='ACOUSTIC2D'?[2,20]:[4,160],steps:[1,20000],pressure_iterations:[1,3000],iterations:[2,300],cells_per_diameter:[4,80]};
 if(range[key])return !Number.isInteger(n)||n<range[key][0]||n>range[key][1];
 return n<=0||(key==='lattice_mean_velocity'&&n>.12);
}
export type DomainPlan={kind:'domain';nx:number;ny:number;lx:number;ly:number;dx:number;dy:number;metrics:[string,string|number][];obstacle?:{x:number;y:number;r:number};error?:string};
export type SupportPreview={kind:'support';classification:string;od:number;span:number;limits:number[]};
export type DiagnosticPlan=DomainPlan|SupportPreview|{kind:'invalid';error:string};
export function diagnosticPlan(method:DiagnosticMethod,v:FieldValues):DiagnosticPlan{
 try{
  if(method==='FIT_SUPPORT'){
   const od=number(v,'od_mm'),span=number(v,'span_m'),classification=supportSpan(od,span);
   // Find display-only transitions through the authoritative existing classifier, not copied coefficients.
   const order=['stiff','medium_stiff','medium','flexible'];const limits=[0,1,2].map(index=>{let lo=0,hi=100;
    for(let i=0;i<48;i++){const mid=(lo+hi)/2;if(order.indexOf(supportSpan(od,mid))<=index)lo=mid;else hi=mid;}return lo;});
   return {kind:'support',classification,od,span,limits};
  }
  if(method==='DFG2D'){
   const input=readDfgInputs(v),p=dfgPlan(input),d=input.diameter;
   return {kind:'domain',nx:p.nx,ny:p.ny,lx:(p.nx-1)*p.dx,ly:p.ny*p.dx,dx:p.dx,dy:p.dx,obstacle:{x:2*d,y:2*d,r:d/2},
    metrics:[['Configured nodes',p.nx*p.ny],['Declared inlet mean speed (m/s)',p.U],['Time step (s)',p.dt],['Requested steps',p.steps],['Work estimate (cell-steps)',p.cellSteps],['Sampling stride (steps)',p.stride]]};
  }
  if(method==='FLOW2D'){
   const m=mesh(v),rho=number(v,'density_kg_m3',0,true),mu=number(v,'viscosity_pa_s',0,true),dt=number(v,'dt_s',0,true),steps=integer(v,'steps',1,20000);
   number(v,'pressure_gradient_pa_m');number(v,'tolerance',0,true);integer(v,'pressure_iterations',1,3000);
   const term=dt*(mu/rho)*(1/m.dx**2+1/m.dy**2),work=m.nx*m.ny*steps;
   const error=term>.5?'Explicit viscous stability limit exceeded; reduce time step':work>12000000?'Requested work exceeds browser memory/time budget; reduce batch size':undefined;
   return {kind:'domain',nx:m.nx,ny:m.ny,lx:m.lx,ly:m.ly,dx:m.dx,dy:m.dy,obstacle:v.geometry==='cylinder'?{x:Number(v.center_x_m),y:Number(v.center_y_m),r:Number(v.radius_m)}:undefined,
    metrics:[['Active cells',m.active.reduce((a,b)=>a+b,0)],['Solid cells',m.active.reduce((a,b)=>a+1-b,0)],['Viscous stability term (limit 0.5)',term],['Requested cell-steps (limit 12,000,000)',work]],error};
  }
  const nx=integer(v,'nx',2,32),ny=integer(v,'ny',2,20),lx=number(v,'lx_m',0,true),ly=number(v,'ly_m',0,true);number(v,'sound_m_s',0,true);number(v,'tolerance',0,true);integer(v,'iterations',2,300);
  const free=nx*(ny+1);
  return {kind:'domain',nx,ny,lx,ly,dx:lx/nx,dy:ly/ny,metrics:[['Triangles',2*nx*ny],['Free nodes (limit 480)',free]],error:free>480?'Dense FEM limit is 480 free nodes; select a smaller mesh':undefined};
 }catch(e){return {kind:'invalid',error:e instanceof Error?e.message:String(e)};}
}
export type ResultMesh=NonNullable<EngineeringResult['mesh']>;
export function meshProbe(m:ResultMesh,i:number,j:number){
 if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<0||i>=m.nx||j>=m.ny)throw Error('Select an exact cell inside the computed mesh');
 const k=j*m.nx+i,dx=m.dx_m??m.lx/m.nx,dy=m.dy_m??m.ly/m.ny;
 return {i,j,x_m:(m.origin_x_m??m.lx/m.nx/2)+i*dx,y_m:(m.origin_y_m??m.ly/m.ny/2)+j*dy,active:m.active[k],field:m.field[k]};
}
export function rasterIndex(m:ResultMesh,x:number,y:number,w:number,h:number){
 return {i:Math.max(0,Math.min(m.nx-1,Math.floor(x/w*m.nx))),j:Math.max(0,Math.min(m.ny-1,m.ny-1-Math.floor(y/h*m.ny)))};
}
export function fieldRange(m:ResultMesh){let min=Infinity,max=-Infinity,active=0;for(let k=0;k<m.field.length;k++)if(m.active[k]&&Number.isFinite(m.field[k])){const v=m.field[k];active++;min=Math.min(min,v);max=Math.max(max,v);}return {min:active?min:null,max:active?max:null,active};}
