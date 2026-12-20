import {number,integer,type FieldValues,type EngineeringResult} from "./values.ts";
import {mesh,meshReceipt,meshStats} from "./mesh.ts";
import {cg} from "./poisson.ts";
import {zeros} from "./linear.ts";
// Staggered MAC finite-volume projection, periodic x; no-slip y and staircase obstacles.
// Donor-cell convective flux, explicit diffusion, imposed acceleration dp/dx / rho.
export function flow(v:FieldValues):EngineeringResult {
  const m=mesh(v),{nx,ny,dx,dy,active}=m,N=nx*ny;
  const rho=number(v,"density_kg_m3",0,true),mu=number(v,"viscosity_pa_s",0,true),nu=mu/rho;
  const gradient=number(v,"pressure_gradient_pa_m"),dt=number(v,"dt_s",0,true),steps=integer(v,"steps",1,20000);
  const tol=number(v,"tolerance",0,true),pmax=integer(v,"pressure_iterations",1,3000);
  if(dt*nu*(1/dx**2+1/dy**2)>.5)throw Error("Explicit viscous stability limit exceeded; reduce time step");
  if(N*steps>12_000_000)throw Error("Requested work exceeds browser memory/time budget; reduce batch size");
  const at=(i:number,j:number)=>j<0||j>=ny?-1:j*nx+(i+nx)%nx;
  const fluid=(i:number,j:number)=>{const k=at(i,j);return k>=0&&active[k]===1;};
  const uOpen=(i:number,j:number)=>fluid(i-1,j)&&fluid(i,j);
  const vOpen=(i:number,j:number)=>fluid(i,j-1)&&fluid(i,j);
  let u=zeros(N),w=zeros(N),pressure=zeros(N);
  const get=(arr:Float64Array,i:number,j:number)=>{const k=at(i,j);return k<0?0:arr[k];};
  const count=active.reduce((a,b)=>a+b,0);
  const project=(a:Float64Array)=>{let sum=0;for(let k=0;k<N;k++)if(active[k])sum+=a[k];
    for(let k=0;k<N;k++)a[k]=active[k]?a[k]-sum/count:0;};
  const apply=(p:Float64Array)=>{const y=zeros(N);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=at(i,j);if(!active[k])continue;
      for(const [a,b,c] of [[i-1,j,1/dx**2],[i+1,j,1/dx**2],[i,j-1,1/dy**2],[i,j+1,1/dy**2]])
        if(fluid(a,b))y[k]+=c*(p[k]-p[at(a,b)]);
    }return y;};
  const div=(a:Float64Array,b:Float64Array,i:number,j:number)=>
    (get(a,i+1,j)-get(a,i,j))/dx+(get(b,i,j+1)-get(b,i,j))/dy;
  const adv=(speed:number,a:number,b:number,h:number)=>speed>=0?speed*(a-b)/h:speed*(b-a)/h;
  let maxDiv=0,pressureResidual=0,executed=0,maxCfl=0;const warnings:string[]=[];
  for(let s=0;s<steps;s++){
    let cfl=0;for(let k=0;k<N;k++)cfl=Math.max(cfl,Math.abs(u[k])/dx+Math.abs(w[k])/dy);
    maxCfl=Math.max(maxCfl,dt*cfl);
    if(dt*cfl+2*dt*nu*(1/dx**2+1/dy**2)>1){warnings.push("Combined convection/diffusion stability limit reached; retained last completed step.");break;}
    const U=zeros(N),W=zeros(N);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const k=at(i,j);
      if(uOpen(i,j)){
        const a=u[k],l=get(u,i-1,j),r=get(u,i+1,j),b=j===0?-a:get(u,i,j-1),t=j===ny-1?-a:get(u,i,j+1);
        const cross=(get(w,i-1,j)+get(w,i,j)+get(w,i-1,j+1)+get(w,i,j+1))/4;
        const ax=a>=0?adv(a,a,l,dx):adv(-a,a,r,dx),ay=cross>=0?adv(cross,a,b,dy):adv(-cross,a,t,dy);
        U[k]=a+dt*(gradient/rho+nu*((l-2*a+r)/dx**2+(b-2*a+t)/dy**2)-ax-ay);
      }
      if(vOpen(i,j)){
        const a=w[k],l=get(w,i-1,j),r=get(w,i+1,j),b=get(w,i,j-1),t=get(w,i,j+1);
        const cross=(get(u,i,j-1)+get(u,i+1,j-1)+get(u,i,j)+get(u,i+1,j))/4;
        const ax=cross>=0?adv(cross,a,l,dx):adv(-cross,a,r,dx),ay=a>=0?adv(a,a,b,dy):adv(-a,a,t,dy);
        W[k]=a+dt*(nu*((l-2*a+r)/dx**2+(b-2*a+t)/dy**2)-ax-ay);
      }
    }
    const rhs=zeros(N);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=at(i,j);if(active[k])rhs[k]=-rho/dt*div(U,W,i,j);}
    project(rhs);const sol=cg(apply,rhs,tol,pmax,project);pressure=sol.x;pressureResidual=Math.max(pressureResidual,sol.relative_residual);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const k=at(i,j);
      u[k]=uOpen(i,j)?U[k]-dt/rho*(pressure[k]-pressure[at(i-1,j)])/dx:0;
      w[k]=vOpen(i,j)?W[k]-dt/rho*(pressure[k]-pressure[at(i,j-1)])/dy:0;
    }
    maxDiv=0;for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(fluid(i,j))maxDiv=Math.max(maxDiv,Math.abs(div(u,w,i,j)));
    executed++;
    if(!Number.isFinite(maxDiv))throw Error("Nonfinite flow state");
  }
  const speeds=zeros(N);let sum=0,maximum=0;
  const profile=Array.from({length:ny},(_,j)=>{let s=0,n=0;for(let i=0;i<nx;i++)if(fluid(i,j)){
    const k=at(i,j),a=(get(u,i,j)+get(u,i+1,j))/2,b=(get(w,i,j)+get(w,i,j+1))/2;
    speeds[k]=Math.hypot(a,b);maximum=Math.max(maximum,speeds[k]);s+=a;sum+=a;n++;
  }return n?s/n:0;});
  warnings.unshift("2D periodic pressure-driven laminar model; staircase obstacle; no 3D turbulence, structural force or fatigue clearance.");
  if(pressureResidual>tol)warnings.push("Pressure projection exceeded requested residual in one or more steps.");
  return {values:{...meshStats(m),steps:executed,time_s:executed*dt,mean_axial_velocity_m_s:sum/count,max_speed_m_s:maximum,
    max_divergence_s_inv:maxDiv,max_convective_cfl:maxCfl,max_pressure_relative_residual:pressureResidual},
    warnings,mesh:meshReceipt(m,speeds),series:[{label:"Mean axial velocity by height (m/s)",x:profile.map((_,j)=>(j+.5)*dy),y:profile}]};
}
