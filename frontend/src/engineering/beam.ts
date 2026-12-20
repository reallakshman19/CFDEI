import {number,integer,optional,selection,type FieldValues,type EngineeringResult} from "./values.ts";
import {zeros,firstMode} from "./linear.ts";
export function beam(v:FieldValues):EngineeringResult {
  const L=number(v,"length_m",0,true),root=number(v,"root_od_m",0,true),tip=number(v,"tip_od_m",0,true);
  const bore=number(v,"bore_m",0),E=number(v,"young_pa",0,true),rho=number(v,"solid_density",0,true);
  const sensor=number(v,"sensor_mass_kg_m",0),added=number(v,"added_mass_kg_m",0);
  const n=integer(v,"elements",2,80),tol=number(v,"tolerance",0,true),max=integer(v,"iterations",2,500);
  if(bore>=Math.min(root,tip)||tip>root)throw Error("Invalid bore/taper");
  const geometry=selection(v,"geometry",["tapered","stepped"] as const),mounting=selection(v,"mounting",["fixed","springs"] as const);
  const step=geometry==="stepped"?number(v,"reduced_length_m",0,true):null;
  if(step!==null&&step>=L)throw Error("Reduced shank length must be less than insertion length");
  const nodes=step===null?Array.from({length:n+1},(_,i)=>L*i/n):(()=>{
    const n1=Math.min(n-1,Math.max(1,Math.round(n*(L-step)/L))),n2=n-n1;
    return [...Array.from({length:n1+1},(_,i)=>(L-step)*i/n1),...Array.from({length:n2},(_,i)=>L-step+step*(i+1)/n2)];
  })();
  const od=(x:number)=>step===null?root+(tip-root)*x/L:x<L-step?root:tip;
  const offset=mounting==="fixed"?2:0,nD=2*(n+1)-offset;
  const K=Array.from({length:nD},()=>zeros(nD)),M=Array.from({length:nD},()=>zeros(nD)),M0=Array.from({length:nD},()=>zeros(nD));
  if(mounting==="springs"){K[0][0]=number(v,"root_translation_n_m",0,true);K[1][1]=number(v,"root_rotation_nm_rad",0,true);}
  const pointMass=optional(v,"sensor_point_mass_kg",0);
  const pointX=pointMass!==undefined?number(v,"sensor_point_location_m",0):0;
  if(pointX>L)throw Error("Point sensor location lies outside the beam");
  const points=[-.8611363115940526,-.3399810435848563,.3399810435848563,.8611363115940526];
  const weights=[.3478548451374538,.6521451548625461,.6521451548625461,.3478548451374538];
  for(let e=0;e<n;e++){
    const h=nodes[e+1]-nodes[e];
    for(let g=0;g<4;g++){
      const z=(points[g]+1)/2,x=nodes[e]+z*h,d=od(x),A=Math.PI*(d*d-bore*bore)/4,I=Math.PI*(d**4-bore**4)/64,w=weights[g]*h/2;
      const N=[1-3*z*z+2*z**3,h*(z-2*z*z+z**3),3*z*z-2*z**3,h*(-z*z+z**3)];
      const B=[(-6+12*z)/h**2,(-4+6*z)/h,(6-12*z)/h**2,(-2+6*z)/h];
      for(let i=0;i<4;i++)for(let j=0;j<4;j++){
        const a=2*e+i-offset,b=2*e+j-offset;if(a<0||b<0)continue;
        K[a][b]+=w*E*I*B[i]*B[j];M0[a][b]+=w*(rho*A+sensor)*N[i]*N[j];M[a][b]+=w*(rho*A+sensor+added)*N[i]*N[j];
      }
    }
    if(pointMass!==undefined&&pointMass>0&&pointX>=nodes[e]&&(pointX<nodes[e+1]||e===n-1)){
      const z=(pointX-nodes[e])/h,N=[1-3*z*z+2*z**3,h*(z-2*z*z+z**3),3*z*z-2*z**3,h*(-z*z+z**3)];
      for(let i=0;i<4;i++)for(let j=0;j<4;j++){const a=2*e+i-offset,b=2*e+j-offset;if(a>=0&&b>=0){M[a][b]+=pointMass*N[i]*N[j];M0[a][b]+=pointMass*N[i]*N[j];}}
    }
  }
  const mode=firstMode(K,M,tol,max),f=Math.sqrt(mode.lambda)/(2*Math.PI);
  const dry=added===0?mode:firstMode(K,M0,tol,max);
  const F=optional(v,"tip_force_n"),u=F===undefined?null:mode.solve(Float64Array.from({length:nD},(_,i)=>i===nD-2?F:0));
  const Iroot=Math.PI*(root**4-bore**4)/64,U=optional(v,"velocity_m_s",0),St=optional(v,"strouhal",0,true);
  const shedding=U!==undefined&&St!==undefined?St*U/tip:null;
  const shape=nodes.map((_,i)=>2*i-offset<0?0:mode.x[2*i-offset]/mode.x[nD-2]);
  const stresses=F===undefined?null:nodes.map(x=>{const d=od(x);return F*(L-x)*d/2/(Math.PI*(d**4-bore**4)/64);});
  const values:EngineeringResult["values"]={fundamental_hz:f,dry_frequency_hz:Math.sqrt(dry.lambda)/(2*Math.PI),
    wet_reduced_frequency_hz:added>0?f:null,eigen_residual:mode.residual,dry_eigen_residual:dry.residual,iterations:mode.iterations,
    tip_deflection_m:u===null?null:u[nD-2],root_moment_nm:F===undefined?null:F*L,
    nominal_root_bending_pa:F===undefined?null:F*L*root/2/Iroot,
    max_nominal_span_bending_pa:stresses===null?null:Math.max(...stresses.map(Math.abs)),shedding_hz:shedding,frequency_ratio:shedding===null?null:shedding/f};
  const warnings=["Euler–Bernoulli beam with explicit distributed/sensor/added mass and selected root constraint; excludes local fillet stress concentration, pressure and fatigue-code assessment."];
  if(L/root<10)warnings.push("Short/thick shank: shear deformation and 3D support compliance may be material.");
  if(mode.residual>tol||dry.residual>tol)warnings.push("Eigen iteration stopped before requested residual; retained numerical result.");
  const series=[{label:"Normalized fundamental mode",x:nodes,y:shape}];
  if(stresses!==null)series.push({label:"Nominal bending stress (Pa)",x:nodes,y:stresses});
  return {values,warnings,series};
}
