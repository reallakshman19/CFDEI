import {number,integer,type FieldValues,type EngineeringResult} from "./values.ts";
import {quadraticAt,lastLiftCycle} from "./dfgObservations.ts";
const cx=[0,1,0,-1,0,1,-1,-1,1],cy=[0,0,1,0,-1,1,1,-1,-1],opp=[0,3,4,1,2,7,8,5,6],weight=[4/9,1/9,1/9,1/9,1/9,1/36,1/36,1/36,1/36];
const eq=(q:number,r:number,x:number,y:number)=>{const u=cx[q]*x+cy[q]*y;return weight[q]*r*(1+3*u+4.5*u*u-1.5*(x*x+y*y));};
export type DfgInput={re:number;resolution:number;uLattice:number;duration_s:number;sample_interval_s:number;sample_start_s:number;rho:number;nu:number;diameter:number;trt_magic:number};
export function dfgPlan(input:DfgInput) {
 const {re,resolution:n,uLattice:ul,duration_s:duration,sample_interval_s:sample,sample_start_s:burn,rho,nu,diameter:d,trt_magic:magic}=input;
 if(!(re>0&&n>=4&&n<=80&&Number.isInteger(n)&&ul>0&&ul<=.12&&duration>0&&sample>0&&burn>=0&&burn<duration&&rho>0&&nu>0&&d>0&&magic>0))throw Error("Invalid DFG inputs or lattice speed above 0.12");
 // Fixed benchmark ratios, ideal plane channel. y cell centres; x=0,L boundary planes.
 const dx=d/n,ny=Math.round(4.1*n),nx=22*n+1,U=re*nu/d,dt=dx*ul/U;
 const steps=Math.ceil(duration/dt),stride=Math.max(1,Math.round(sample/dt));
 if(!Number.isFinite(dt)||dt<=0||!Number.isSafeInteger(steps)||steps<1||!Number.isFinite(stride))throw Error("DFG duration and time step do not define a finite run");
 return {dx,nx,ny,U,dt,steps,stride,cellSteps:nx*ny*steps};
}
function isFluidCell(i:number,j:number,dx:number,d:number){
 const x=i*dx-2*d,y=(j+.5)*dx-2*d,r=d/2;
 return x*x+y*y>r*r;
}
export function dfgCellCounts(nx:number,ny:number,dx:number,diameter:number){
 let active=0;
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(isFluidCell(i,j,dx,diameter))active++;
 return {active,solid:nx*ny-active};
}
export type DfgProgress=(completed:number,total:number)=>void;
export function dfgSolve(input:DfgInput,onProgress?:DfgProgress):EngineeringResult {
 const {re,resolution:n,uLattice:ul,sample_start_s:burn,rho,nu,diameter:d,trt_magic:magic}=input;
 const {dx,ny,nx,U,dt,steps,stride}=dfgPlan(input);
 const H=ny*dx,L=(nx-1)*dx,ym=2*d,xm=2*d,radius=d/2;
 const N=nx*ny,active=new Uint8Array(N),post=new Float64Array(N*9),target=new Int32Array(N*9),fraction=new Float64Array(N*9),far=new Int32Array(N*9);far.fill(-1);target.fill(-3);
 let a=new Float64Array(N*9),b=new Float64Array(N*9);const field=new Float64Array(N),density=new Float64Array(N),eqv=new Float64Array(9);
 const tau=.5+3*ul*n/re,op=1/tau,om=1/(.5+magic/(tau-.5)),profile=(j:number)=>{const y=(j+.5)*dx;return 6*ul*y*(H-y)/(H*H);};
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=j*nx+i;active[k]=isFluidCell(i,j,dx,d)?1:0;if(active[k])for(let q=0;q<9;q++)a[9*k+q]=eq(q,1,profile(j),0);}
 // Precompute streaming destinations, wall half-way reflections, and curved-body
 // Bouzidi-Firdaouss-Lallemand interpolation fractions via analytic link-circle intersection.
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const k=j*nx+i;if(!active[k])continue;
  for(let q=0;q<9;q++){const id=9*k+q,ii=i+cx[q],jj=j+cy[q];
   if(jj<0||jj>=ny){target[id]=-1;continue;}if(ii<0||ii>=nx){target[id]=-2;continue;}
   const next=jj*nx+ii;if(active[next]){target[id]=9*next+q;continue;}
   const x=i*dx-xm,y=(j+.5)*dx-ym,vx=cx[q]*dx,vy=cy[q]*dx,s=vx*vx+vy*vy,c=x*x+y*y-radius*radius,bb=x*vx+y*vy;
   const t=(-bb-Math.sqrt(Math.max(0,bb*bb-s*c)))/s;fraction[id]=Math.min(1,Math.max(0,t));target[id]=-4;
   const ki=i-cx[q],kj=j-cy[q];if(ki>=0&&ki<nx&&kj>=0&&kj<ny&&active[kj*nx+ki])far[id]=9*(kj*nx+ki)+q;
  }
 }
 const warnings=["2D open velocity-inlet / density-outlet TRT lattice Boltzmann; curved-link wall interpolation; no turbulence, 3D or plant clearance."];
 if(Math.abs(H-4.1*d)>1e-10)warnings.push("Grid-rounded channel height differs from DFG ratio; use a multiple of 10 diameter cells for exact height.");
 const xvals:number[]=[],drag:number[]=[],lift:number[]=[],press:number[]=[],pressQuadratic:number[]=[],massErrors:number[]=[];
 let cd=0,cl=0,maxMach=0,minRho=Infinity,maxRho=0,lastIn=0,lastOut=0,executed=0,stabilityLatticeSpeed=0;
 function macros(k:number){const o=9*k,r=a[o]+a[o+1]+a[o+2]+a[o+3]+a[o+4]+a[o+5]+a[o+6]+a[o+7]+a[o+8];return [r,(a[o+1]-a[o+3]+a[o+5]-a[o+6]-a[o+7]+a[o+8])/r,(a[o+2]-a[o+4]+a[o+5]+a[o+6]-a[o+7]-a[o+8])/r];}
 function probe(x:number,dir:number,quadratic=false){
  const yf=ym/dx-.5,j0=Math.max(0,Math.floor(yf)),j1=Math.min(ny-1,Math.ceil(yf));
  const row=(j:number)=>{let i=Math.round(x/dx);while(i>=0&&i<nx&&!active[j*nx+i])i+=dir;
   const i2=i+dir,i3=i+2*dir;if(i<0||i2<0||i>=nx||i2>=nx)throw Error("Pressure probe outside fluid");
   const p1=density[j*nx+i],p2=density[j*nx+i2];
   if(quadratic&&i3>=0&&i3<nx&&active[j*nx+i3])return quadraticAt(x/dx,i,dir,[p1,p2,density[j*nx+i3]]);
   return p1+(p2-p1)*(x/dx-i)/dir;
  };
  // Retain original linear estimate; refined estimate interpolates at exact y.
  return quadratic?row(j0)+(row(j1)-row(j0))*(yf-j0):(row(j0)+row(j1))/2;
 }
 for(let s=1;s<=steps;s++){
  let vmax=0,rmin=Infinity,rmax=0;
  for(let k=0;k<N;k++){if(!active[k])continue;const o=9*k;
   const r=a[o]+a[o+1]+a[o+2]+a[o+3]+a[o+4]+a[o+5]+a[o+6]+a[o+7]+a[o+8];
   const ux=(a[o+1]-a[o+3]+a[o+5]-a[o+6]-a[o+7]+a[o+8])/r,uy=(a[o+2]-a[o+4]+a[o+5]+a[o+6]-a[o+7]-a[o+8])/r,u2=ux*ux+uy*uy;
   vmax=Math.max(vmax,u2);rmin=Math.min(rmin,r);rmax=Math.max(rmax,r);
   for(let q=0;q<9;q++){const uu=cx[q]*ux+cy[q]*uy;eqv[q]=weight[q]*r*(1+3*uu+4.5*uu*uu-1.5*u2);}
   for(let q=0;q<9;q++){const delta=a[o+q]-eqv[q],rev=a[o+opp[q]]-eqv[opp[q]];post[o+q]=a[o+q]-.5*op*(delta+rev)-.5*om*(delta-rev);}
  }
  stabilityLatticeSpeed=Math.sqrt(vmax);maxMach=Math.max(maxMach,Math.sqrt(3*vmax));minRho=Math.min(minRho,rmin);maxRho=Math.max(maxRho,rmax);
  if(!Number.isFinite(vmax)||rmin<=0||rmax>2||vmax>.25){warnings.push("Nonphysical lattice state reached; result retained at last completed step, not a valid comparison.");break;}
  let fx=0,fy=0;
  for(let k=0;k<N;k++){if(!active[k])continue;const o=9*k;for(let q=0;q<9;q++){const id=o+q,to=target[id],f=post[id];
   if(to>=0)b[to]=f;else if(to===-1)b[o+opp[q]]=f;else if(to===-4){const t=fraction[id],g=t<.5&&far[id]>=0?2*t*f+(1-2*t)*post[far[id]]:t>=.5?f/(2*t)+(2*t-1)/(2*t)*post[o+opp[q]]:f;b[o+opp[q]]=g;fx+=(f+g)*cx[q];fy+=(f+g)*cy[q];}
  }}
  // Zou-He velocity inlet and pressure outlet. Apply wall reflections before
  // reconstruction at corner nodes; no periodic wrap or prescribed body force.
  for(let j=0;j<ny;j++){
   let o=9*j*nx,u=profile(j),r=(b[o]+b[o+2]+b[o+4]+2*(b[o+3]+b[o+6]+b[o+7]))/(1-u);
   b[o+1]=b[o+3]+2*r*u/3;b[o+5]=b[o+7]+(b[o+4]-b[o+2])/2+r*u/6;b[o+8]=b[o+6]+(b[o+2]-b[o+4])/2+r*u/6;
   o=9*(j*nx+nx-1);r=1;u=-1+(b[o]+b[o+2]+b[o+4]+2*(b[o+1]+b[o+5]+b[o+8]))/r;
   const oo=o-9,rr=b[oo]+b[oo+1]+b[oo+2]+b[oo+3]+b[oo+4]+b[oo+5]+b[oo+6]+b[oo+7]+b[oo+8],v=(b[oo+2]-b[oo+4]+b[oo+5]+b[oo+6]-b[oo+7]-b[oo+8])/rr;
   b[o+3]=b[o+1]-2*r*u/3;b[o+7]=b[o+5]+(b[o+2]-b[o+4])/2-r*u/6-r*v/2;b[o+6]=b[o+8]+(b[o+4]-b[o+2])/2-r*u/6+r*v/2;
  }
  [a,b]=[b,a];executed=s;cd=2*fx/(ul*ul*n);cl=2*fy/(ul*ul*n);
  if(s%stride===0||s===steps){
   lastIn=0;lastOut=0;for(let k=0;k<N;k++)if(active[k]){const [r,u,v]=macros(k);density[k]=r;field[k]=Math.hypot(u,v)*dx/dt;if(k%nx===0)lastIn+=r*u;if(k%nx===nx-1)lastOut+=r*u;}
   const p=(probe(xm-radius,-1)-probe(xm+radius,1))/3*rho*(dx/dt)**2;
   if(s*dt>=burn){xvals.push(s*dt);drag.push(cd);lift.push(cl);press.push(p);pressQuadratic.push((probe(xm-radius,-1,true)-probe(xm+radius,1,true))/3*rho*(dx/dt)**2);massErrors.push(Math.abs(lastIn-lastOut)/Math.max(Math.abs(lastIn),1e-30));}
  }
  onProgress?.(s,steps);
 }
 for(let k=0;k<N;k++)if(active[k]){const [r,u,v]=macros(k);density[k]=r;field[k]=Math.hypot(u,v)*dx/dt;}
 const mean=(x:number[])=>x.length?x.reduce((s,v)=>s+v,0)/x.length:null,avgL=mean(lift),crossings:number[]=[];
 if(avgL!==null)for(let i=1;i<lift.length;i++)if(lift[i-1]<avgL&&lift[i]>=avgL)crossings.push(xvals[i-1]+(avgL-lift[i-1])/(lift[i]-lift[i-1])*(xvals[i]-xvals[i-1]));
 const st=re===20?null:crossings.length>=3?(crossings.length-1)/(crossings[crossings.length-1]-crossings[0])*d/U:null;
 if(maxMach>.2)warnings.push("Maximum lattice Mach exceeds 0.2; compressibility error may affect force and pressure.");
 if(re===20)warnings.push("DFG Re20 reference is steady; oscillatory numerical transients are not a physical shedding estimate.");else if(st===null)warnings.push("Fewer than three rising mean-lift crossings; no resolved shedding Strouhal reported.");
 if(executed<steps)warnings.push("Incomplete time history; extend/reduce time step before comparing.");
 warnings.push("Legacy pressure difference is a local two-node radial extrapolation; three-node quadratic/exact-y estimate reported separately; force is momentum exchange, not a body-fitted stress integral. Results require mesh/time refinement.");
 const vmax=(x:number[])=>x.length?Math.max(...x):null,vmin=(x:number[])=>x.length?Math.min(...x):null;
 const cycle=re===100?lastLiftCycle(xvals,lift,drag,pressQuadratic):null;
 const reference=re===20?{drag:5.579535,lift:.0106189,pressure:.117520}:null;
 // Only show DFG errors for matched SI geometry and physical properties.
 const exact=Math.abs(d-.1)<1e-12&&Math.abs(nu-.001)<1e-12&&Math.abs(rho-1)<1e-12&&Math.abs(H-.41)<1e-12;
 return {values:{reynolds:re,cells_per_diameter:n,nx,ny,fluid_cells:active.reduce((s,x)=>s+x,0),diameter_m:d,channel_length_m:L,channel_height_m:H,mean_inlet_velocity_m_s:U,lattice_mean_velocity:ul,tau,dt_s:dt,steps:executed,time_s:executed*dt,samples:xvals.length,drag_mean:mean(drag),drag_max:vmax(drag),lift_mean:avgL,lift_min:vmin(lift),lift_max:vmax(lift),pressure_difference_mean_pa:mean(press),pressure_difference_max_pa:vmax(press),pressure_difference_quadratic_mean_pa:mean(pressQuadratic),pressure_difference_quadratic_max_pa:vmax(pressQuadratic),last_complete_cycle_start_s:cycle?.start??null,last_complete_cycle_end_s:cycle?.end??null,last_cycle_drag_max:cycle?.drag.max??null,last_cycle_lift_max:cycle?.lift.max??null,last_cycle_pressure_min_pa:cycle?.pressure.min??null,last_cycle_pressure_max_pa:cycle?.pressure.max??null,last_cycle_strouhal:cycle?d/U/cycle.period:null,strouhal:st,measured_periods:re===20?0:Math.max(0,crossings.length-1),max_lattice_mach:maxMach,minimum_lattice_density:minRho,maximum_lattice_density:maxRho,last_lattice_speed:stabilityLatticeSpeed,mean_relative_mass_discrepancy:mean(massErrors), inlet_mass_flow_kg_m_s:lastIn*rho*dx*dx/dt,outlet_mass_flow_kg_m_s:lastOut*rho*dx*dx/dt,reference_drag_re20:exact&&reference?reference.drag:null,reference_lift_re20:exact&&reference?reference.lift:null,reference_pressure_re20_pa:exact&&reference?reference.pressure:null,reference_drag_max_re100_low:exact&&re===100?3.22:null,reference_drag_max_re100_high:exact&&re===100?3.24:null,reference_lift_max_re100_low:exact&&re===100?.99:null,reference_lift_max_re100_high:exact&&re===100?1.01:null,reference_strouhal_re100_low:exact&&re===100?.295:null,reference_strouhal_re100_high:exact&&re===100?.305:null},warnings,
 mesh:{nx,ny,lx:L+dx,ly:H,origin_x_m:0,origin_y_m:dx/2,dx_m:dx,dy_m:dx,active:Array.from(active),field:Array.from(field)},series:[{label:"Quadratic pressure difference (Pa)",x:xvals,y:pressQuadratic},{label:"Drag coefficient",x:xvals,y:drag},{label:"Lift coefficient",x:xvals,y:lift},{label:"Pressure difference (Pa)",x:xvals,y:press}]};
}
export function readDfgInputs(v:FieldValues):DfgInput{return {re:number(v,"reynolds",0,true),resolution:integer(v,"cells_per_diameter",4,80),uLattice:number(v,"lattice_mean_velocity",0,true),duration_s:number(v,"duration_s",0,true),sample_interval_s:number(v,"sample_interval_s",0,true),sample_start_s:number(v,"sample_start_s",0),rho:number(v,"density_kg_m3",0,true),nu:number(v,"kinematic_viscosity_m2_s",0,true),diameter:number(v,"diameter_m",0,true),trt_magic:number(v,"trt_magic",0,true)};}
export function dfgFlow(v:FieldValues,onProgress?:DfgProgress){return dfgSolve(readDfgInputs(v),onProgress);}
