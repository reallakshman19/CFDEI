import {number,integer,type FieldValues,type EngineeringResult} from "./values.ts";
import {quadraticAt,lastLiftCycle,lastLiftPeakPhase,refinedLiftPeakCycles} from "./dfgObservations.ts";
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
/** Audit is opt-in. Halfway bounce-back is a diagnostic counterfactual, not a solver default. */
export type DfgAuditOptions={wall?:"BFL"|"HALFWAY"|"BFL_REST_CORRECTION"};
export function dfgSolve(input:DfgInput,onProgress?:DfgProgress,audit?:DfgAuditOptions):EngineeringResult {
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
 // Streaming destinations are static; the audit distinguishes new open-boundary populations
 // from wall-reflected populations that Zou-He reconstruction overwrites at the corners.
 const written=audit?new Uint8Array(N*9):null;
 if(written)for(let k=0;k<N;k++)if(active[k])for(let q=0;q<9;q++){
  const to=target[9*k+q];if(to>=0)written[to]++;else if(to===-1||to===-4)written[9*k+opp[q]]++;
 }
 if(written){for(let k=0;k<N;k++)if(active[k])for(let q=0;q<9;q++){const count=written[9*k+q],i=k%nx,unknown=(i===0&&[1,5,8].includes(q))||(i===nx-1&&[3,6,7].includes(q));if(count>1||(!unknown&&count!==1))throw Error("Streaming destination audit: unexpected population coverage");}}
 const massAudit={steps:0,wallLeak:0,wallAbsLeak:0,wallUncorrected:0,wallRestCorrection:0,storage:0,boundary:0,cornerOverwrite:0,collision:0,closure:0,absClosure:0,absCorrected:0,peakClosure:0,fluxScale:0,maxAbsWall:0};
 const massHistory:{t:number;storage:number;boundary:number;wallLeak:number;cornerOverwrite:number;collision:number;closure:number;scale:number}[]=[];
 let interval={storage:0,boundary:0,wallLeak:0,cornerOverwrite:0,collision:0,closure:0,scale:0};
 const sumMass=(f:Float64Array)=>{let total=0;for(let k=0;k<N;k++)if(active[k]){let o=9*k;total+=f[o]+f[o+1]+f[o+2]+f[o+3]+f[o+4]+f[o+5]+f[o+6]+f[o+7]+f[o+8];}return total;};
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
  let vmax=0,rmin=Infinity,rmax=0,mBefore=0,mPost=0,wallLeak=0,wallUncorrected=0,wallRestCorrection=0,openLost=0,openAdded=0,cornerOverwrite=0;
  for(let k=0;k<N;k++){if(!active[k])continue;const o=9*k;
   const r=a[o]+a[o+1]+a[o+2]+a[o+3]+a[o+4]+a[o+5]+a[o+6]+a[o+7]+a[o+8];
   if(audit)mBefore+=r;
   const ux=(a[o+1]-a[o+3]+a[o+5]-a[o+6]-a[o+7]+a[o+8])/r,uy=(a[o+2]-a[o+4]+a[o+5]+a[o+6]-a[o+7]-a[o+8])/r,u2=ux*ux+uy*uy;
   vmax=Math.max(vmax,u2);rmin=Math.min(rmin,r);rmax=Math.max(rmax,r);
   for(let q=0;q<9;q++){const uu=cx[q]*ux+cy[q]*uy;eqv[q]=weight[q]*r*(1+3*uu+4.5*uu*uu-1.5*u2);}
   for(let q=0;q<9;q++){const delta=a[o+q]-eqv[q],rev=a[o+opp[q]]-eqv[opp[q]];post[o+q]=a[o+q]-.5*op*(delta+rev)-.5*om*(delta-rev);if(audit)mPost+=post[o+q];}
  }
  stabilityLatticeSpeed=Math.sqrt(vmax);maxMach=Math.max(maxMach,Math.sqrt(3*vmax));minRho=Math.min(minRho,rmin);maxRho=Math.max(maxRho,rmax);
  if(!Number.isFinite(vmax)||rmin<=0||rmax>2||vmax>.25){warnings.push("Nonphysical lattice state reached; result retained at last completed step, not a valid comparison.");break;}
  let fx=0,fy=0;
  for(let k=0;k<N;k++){if(!active[k])continue;const o=9*k;let localLeak=0;for(let q=0;q<9;q++){const id=o+q,to=target[id],f=post[id];
   if(to>=0)b[to]=f;else if(to===-1)b[o+opp[q]]=f;else if(to===-4){const t=fraction[id],g=audit?.wall==="HALFWAY"?f:t<.5&&far[id]>=0?2*t*f+(1-2*t)*post[far[id]]:t>=.5?f/(2*t)+(2*t-1)/(2*t)*post[o+opp[q]]:f;b[o+opp[q]]=g;fx+=(f+g)*cx[q];fy+=(f+g)*cy[q];if(audit)localLeak+=g-f;}else if(to===-2&&audit)openLost+=f;
  }if(audit){wallUncorrected+=localLeak;if(audit.wall==="BFL_REST_CORRECTION"&&localLeak!==0){b[o]-=localLeak;if(!Number.isFinite(b[o])||b[o]<0)throw Error("Experimental local rest-population correction became nonphysical");wallRestCorrection-=localLeak;}else wallLeak+=localLeak;}}
  // Zou-He velocity inlet and pressure outlet. Apply wall reflections before
  // reconstruction at corner nodes; no periodic wrap or prescribed body force.
  const accountOld=(o:number,qs:number[])=>{if(written)for(const q of qs)if(written[o+q])cornerOverwrite+=b[o+q];};
  const accountNew=(o:number,qs:number[])=>{if(audit)for(const q of qs)openAdded+=b[o+q];};
  for(let j=0;j<ny;j++){
   let o=9*j*nx,u=profile(j),r=(b[o]+b[o+2]+b[o+4]+2*(b[o+3]+b[o+6]+b[o+7]))/(1-u);
   if(audit)accountOld(o,[1,5,8]);
   b[o+1]=b[o+3]+2*r*u/3;b[o+5]=b[o+7]+(b[o+4]-b[o+2])/2+r*u/6;b[o+8]=b[o+6]+(b[o+2]-b[o+4])/2+r*u/6;
   if(audit)accountNew(o,[1,5,8]);
   o=9*(j*nx+nx-1);r=1;u=-1+(b[o]+b[o+2]+b[o+4]+2*(b[o+1]+b[o+5]+b[o+8]))/r;
   const oo=o-9,rr=b[oo]+b[oo+1]+b[oo+2]+b[oo+3]+b[oo+4]+b[oo+5]+b[oo+6]+b[oo+7]+b[oo+8],v=(b[oo+2]-b[oo+4]+b[oo+5]+b[oo+6]-b[oo+7]-b[oo+8])/rr;
   if(audit)accountOld(o,[3,7,6]);
   b[o+3]=b[o+1]-2*r*u/3;b[o+7]=b[o+5]+(b[o+2]-b[o+4])/2-r*u/6-r*v/2;b[o+6]=b[o+8]+(b[o+4]-b[o+2])/2-r*u/6+r*v/2;
   if(audit)accountNew(o,[3,7,6]);
  }
  if(audit){
   const storage=sumMass(b)-mBefore,boundary=openAdded-openLost-cornerOverwrite,collision=mPost-mBefore,closure=storage-boundary-wallLeak-collision;
   const scale=Math.abs(ul*ny),m=massAudit;
   if(s*dt>=burn){m.steps++;m.wallLeak+=wallLeak;m.wallUncorrected+=wallUncorrected;m.wallRestCorrection+=wallRestCorrection;m.wallAbsLeak+=Math.abs(wallLeak);m.storage+=storage;m.boundary+=boundary;m.cornerOverwrite+=cornerOverwrite;m.collision+=collision;m.closure+=closure;m.absClosure+=Math.abs(closure);m.absCorrected+=Math.abs(storage-boundary);m.peakClosure=Math.max(m.peakClosure,Math.abs(closure));m.fluxScale+=scale;m.maxAbsWall=Math.max(m.maxAbsWall,Math.abs(wallLeak)/scale);}
   interval.storage+=storage;interval.boundary+=boundary;interval.wallLeak+=wallLeak;interval.cornerOverwrite+=cornerOverwrite;interval.collision+=collision;interval.closure+=closure;interval.scale+=scale;
   if(s%stride===0||s===steps){massHistory.push({t:s*dt,...interval});interval={storage:0,boundary:0,wallLeak:0,cornerOverwrite:0,collision:0,closure:0,scale:0};}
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
 const phase=audit&&re===100?lastLiftPeakPhase(xvals,lift,pressQuadratic):null;
 const refined=audit&&re===100?refinedLiftPeakCycles(xvals,lift,drag,pressQuadratic):null;
 const refinedLast=refined?.[1]??null;
 // Diagnostic proxy only: signed axial velocity on the cylinder centreline. This
 // does not establish the two-dimensional separatrix endpoint in an asymmetric wake.
 let centrelineReverseExtent:number|null=null;
 if(audit&&re===20){const y=ym/dx-.5,j0=Math.floor(y),j1=Math.ceil(y);let prev:number|null=null,prevX=0;
  for(let i=Math.ceil((xm+radius)/dx);i<nx;i++){if(!active[j0*nx+i]||!active[j1*nx+i])continue;
   const u0=macros(j0*nx+i)[1],u1=macros(j1*nx+i)[1],u=u0+(u1-u0)*(y-j0),x=i*dx;
   if(prev!==null&&prev<0&&u>=0){centrelineReverseExtent=(prevX+(x-prevX)*(-prev)/(u-prev))-(xm+radius);break;}
   prev=u;prevX=x;
  }
 }
 // Comparable observation window is separate from refinement and source qualification.
 let auditReady="NOT_ASSESSED";
 if(audit){
  auditReady="UNRESOLVED_HISTORY";
  const completed=executed===steps&&xvals.length>=20,sourceWindow=re===20?burn>=20&&executed*dt>=25-1e-9:re===100?burn>=25&&executed*dt>=30-1e-9:false;
  const closeHalves=(v:number[])=>{const m=Math.floor(v.length/2),a=mean(v.slice(0,m)),b=mean(v.slice(m));return a!==null&&b!==null&&Math.abs(a-b)<=.02*Math.max(Math.abs(a),Math.abs(b),1e-12);};
  if(completed&&sourceWindow&&re===20){auditReady=closeHalves(drag)&&closeHalves(lift)&&closeHalves(pressQuadratic)?"READY_FOR_COMPARISON":"UNRESOLVED_STEADY_WINDOW";}
  else if(completed&&sourceWindow&&re===100){const maxima:number[]=[];for(let i=1;i<lift.length-1;i++)if(lift[i]>lift[i-1]&&lift[i]>=lift[i+1])maxima.push(i);
   if(maxima.length>=4){const spread=(a:number[])=>Math.max(...a)-Math.min(...a)<=.02*Math.max(...a.map(Math.abs),1e-12);if(refined&&phase&&cycle&&spread(refined.map(x=>x.period_s))&&spread(refined.map(x=>x.lift_max))){
    const st=d/U/refined[1].period_s,rawSt=d/U/refined[1].raw_period_s,p=refined[1].pressure_half_pa,rawP=refined[1].raw_pressure_half_pa;
    const sensitivityCrosses=(a:number,b:number,lo:number,hi:number)=>{const e=Math.abs(a-b);return (a>=lo&&a<=hi)&&(a-e<lo||a+e>hi);};
    auditReady=sensitivityCrosses(st,rawSt,.295,.305)||sensitivityCrosses(p,rawP,2.46,2.50)?"UNRESOLVED_SAMPLE_CLOCK":"READY_FOR_COMPARISON";
   }else auditReady="UNRESOLVED_PERIODIC_WINDOW";}else auditReady="UNRESOLVED_PERIODIC_WINDOW";
  }
 }
 const reference=re===20?{drag:5.579535,lift:.0106189,pressure:.117520}:null;
 // Only show DFG errors for matched SI geometry and physical properties.
 const exact=Math.abs(d-.1)<1e-12&&Math.abs(nu-.001)<1e-12&&Math.abs(rho-1)<1e-12&&Math.abs(H-.41)<1e-12;
 return {values:{reynolds:re,cells_per_diameter:n,nx,ny,fluid_cells:active.reduce((s,x)=>s+x,0),diameter_m:d,channel_length_m:L,channel_height_m:H,mean_inlet_velocity_m_s:U,lattice_mean_velocity:ul,tau,dt_s:dt,steps:executed,time_s:executed*dt,samples:xvals.length,drag_mean:mean(drag),drag_max:vmax(drag),lift_mean:avgL,lift_min:vmin(lift),lift_max:vmax(lift),pressure_difference_mean_pa:mean(press),pressure_difference_max_pa:vmax(press),pressure_difference_quadratic_mean_pa:mean(pressQuadratic),pressure_difference_quadratic_max_pa:vmax(pressQuadratic),last_complete_cycle_start_s:cycle?.start??null,last_complete_cycle_end_s:cycle?.end??null,last_cycle_drag_max:cycle?.drag.max??null,last_cycle_lift_max:cycle?.lift.max??null,last_cycle_pressure_min_pa:cycle?.pressure.min??null,last_cycle_pressure_max_pa:cycle?.pressure.max??null,last_cycle_strouhal:cycle?d/U/cycle.period:null,strouhal:st,measured_periods:re===20?0:Math.max(0,crossings.length-1),max_lattice_mach:maxMach,minimum_lattice_density:minRho,maximum_lattice_density:maxRho,last_lattice_speed:stabilityLatticeSpeed,mean_relative_mass_discrepancy:mean(massErrors),...(audit?{audit_wall_scheme:audit.wall??"BFL",audit_reference_readiness:auditReady,audit_refined_cycle_strouhal:refinedLast?d/U/refinedLast.period_s:null,audit_refined_cycle_drag_max:refinedLast?.drag_max??null,audit_refined_cycle_lift_max:refinedLast?.lift_max??null,audit_refined_half_lift_pressure_pa:refinedLast?.pressure_half_pa??null,audit_raw_clock_strouhal:refinedLast?d/U/refinedLast.raw_period_s:null,audit_raw_clock_half_lift_pressure_pa:refinedLast?.raw_pressure_half_pa??null,audit_previous_refined_strouhal:refined?d/U/refined[0].period_s:null,audit_previous_refined_half_lift_pressure_pa:refined?.[0].pressure_half_pa??null,audit_phase_peak_start_s:phase?.start??null,audit_phase_peak_end_s:phase?.end??null,audit_phase_half_time_s:phase?.target??null,audit_pressure_at_half_lift_cycle_pa:phase?.pressure??null,audit_centreline_reverse_extent_proxy_m:centrelineReverseExtent,audit_steps:massAudit.steps,audit_storage_lattice_mass:massAudit.storage,audit_boundary_net_lattice_mass:massAudit.boundary,audit_wall_leak_lattice_mass:massAudit.wallLeak,audit_uncorrected_wall_leak_lattice_mass:massAudit.wallUncorrected,audit_rest_correction_lattice_mass:massAudit.wallRestCorrection,audit_corner_overwrite_lattice_mass:massAudit.cornerOverwrite,audit_collision_lattice_mass:massAudit.collision,audit_signed_closure_lattice_mass:massAudit.closure,audit_mean_abs_closure_relative:massAudit.fluxScale?massAudit.absClosure/massAudit.fluxScale:null,audit_mean_abs_storage_corrected_residual:massAudit.fluxScale?massAudit.absCorrected/massAudit.fluxScale:null,audit_mean_abs_wall_leak_relative:massAudit.fluxScale?massAudit.wallAbsLeak/massAudit.fluxScale:null,audit_max_abs_wall_leak_relative:massAudit.maxAbsWall,audit_peak_absolute_closure_lattice_mass:massAudit.peakClosure}:{}), inlet_mass_flow_kg_m_s:lastIn*rho*dx*dx/dt,outlet_mass_flow_kg_m_s:lastOut*rho*dx*dx/dt,reference_drag_re20:exact&&reference?reference.drag:null,reference_lift_re20:exact&&reference?reference.lift:null,reference_pressure_re20_pa:exact&&reference?reference.pressure:null,reference_drag_max_re100_low:exact&&re===100?3.22:null,reference_drag_max_re100_high:exact&&re===100?3.24:null,reference_lift_max_re100_low:exact&&re===100?.99:null,reference_lift_max_re100_high:exact&&re===100?1.01:null,reference_strouhal_re100_low:exact&&re===100?.295:null,reference_strouhal_re100_high:exact&&re===100?.305:null},warnings,
 mesh:{nx,ny,lx:L+dx,ly:H,origin_x_m:0,origin_y_m:dx/2,dx_m:dx,dy_m:dx,active:Array.from(active),field:Array.from(field)},series:[...(audit?[{label:"Audit storage change / inlet scale",x:massHistory.map(x=>x.t),y:massHistory.map(x=>x.storage/x.scale)},{label:"Audit open-boundary net / inlet scale",x:massHistory.map(x=>x.t),y:massHistory.map(x=>x.boundary/x.scale)},{label:"Audit curved-wall leakage / inlet scale",x:massHistory.map(x=>x.t),y:massHistory.map(x=>x.wallLeak/x.scale)},{label:"Audit closure residual / inlet scale",x:massHistory.map(x=>x.t),y:massHistory.map(x=>x.closure/x.scale)}]:[]),{label:"Quadratic pressure difference (Pa)",x:xvals,y:pressQuadratic},{label:"Drag coefficient",x:xvals,y:drag},{label:"Lift coefficient",x:xvals,y:lift},{label:"Pressure difference (Pa)",x:xvals,y:press}]};
}
export function readDfgInputs(v:FieldValues):DfgInput{return {re:number(v,"reynolds",0,true),resolution:integer(v,"cells_per_diameter",4,80),uLattice:number(v,"lattice_mean_velocity",0,true),duration_s:number(v,"duration_s",0,true),sample_interval_s:number(v,"sample_interval_s",0,true),sample_start_s:number(v,"sample_start_s",0),rho:number(v,"density_kg_m3",0,true),nu:number(v,"kinematic_viscosity_m2_s",0,true),diameter:number(v,"diameter_m",0,true),trt_magic:number(v,"trt_magic",0,true)};}
export function dfgFlow(v:FieldValues,onProgress?:DfgProgress){const audit=v.mass_audit;if(audit!==undefined&&audit!==""&&audit!=="off"&&audit!=="storage_aware")throw Error("Invalid mass audit selection");return dfgSolve(readDfgInputs(v),onProgress,audit==="storage_aware"?{wall:"BFL"}:undefined);}
