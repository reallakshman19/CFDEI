import {number,integer,optional,selection,type FieldValues,type EngineeringResult} from "./values.ts";
import {zeros,firstMode,cholesky,dot,multiply} from "./linear.ts";

// R04: conservative numerical validity gate, not a thermowell code method.
// User input and the existing mesh limits remain unchanged; an independent
// doubled-mesh verification must also pass before a result is issued.
export const TW_BEAM_QUALITY={version:"R04-TW-beam-quality/1",maximumTolerance:1e-7,maximumScaledResidual:1e-6,maximumMassNormalizationError:1e-8,maximumRelativeMeshChange:.01} as const;
const invalid=(reason:string):never=>{throw Error("NUMERICAL_INVALID: "+reason+"; no thermowell frequency, ratio or current result is available");};
const positive=(x:number)=>Number.isFinite(x)&&x>0;
function checkedMode(k:Float64Array[],m:Float64Array[],tolerance:number,max:number,label:string){
 // Both dry and wet mass must be SPD; reject non-finite assembly before factorization.
 for(const [name,a] of [["stiffness",k],["mass",m]] as const){
   if(a.some((r,i)=>!positive(r[i])||!r.every(Number.isFinite)))invalid(label+" "+name+" matrix is nonfinite or has nonpositive diagonal");
   for(let i=0;i<a.length;i++)for(let j=0;j<i;j++){
      const scale=Math.max(Math.sqrt(a[i][i])*Math.sqrt(a[j][j]),Math.abs(a[i][j]),Math.abs(a[j][i]),Number.MIN_VALUE);
      if(Math.abs(a[i][j]-a[j][i])>1e-10*scale)invalid(label+" "+name+" matrix is nonsymmetric");
   }
 }
 let mode:ReturnType<typeof firstMode>,massSolve:ReturnType<typeof cholesky>;
 try{massSolve=cholesky(m);mode=firstMode(k,m,tolerance,max);}catch(e){return invalid(label+" matrix factorization or eigen solve failed: "+String(e));}
 const x=mode.x,lambda=mode.lambda,mx=multiply(m,x),kx=multiply(k,x);
 const normalized=dot(x,mx);
 if(!positive(lambda)||!positive(normalized)||!x.every(Number.isFinite)||!Number.isFinite(mode.residual)||Math.abs(normalized-1)>TW_BEAM_QUALITY.maximumMassNormalizationError)invalid(label+" invalid eigenpair or mass normalization");
 // Generalized eigenproblem residual in the mass metric: invariant to units
 // of translational vs rotational DOFs, unlike a raw Euclidean DOF norm.
 const r=Float64Array.from(kx,(a,i)=>a-lambda*mx[i]);
 const norm=(a:Float64Array)=>Math.sqrt(dot(a,massSolve(a)));
 const denom=norm(kx)+lambda*Math.sqrt(normalized);
 const scaled=norm(r)/denom;
 if(!positive(denom)||!Number.isFinite(scaled)||mode.residual>tolerance||scaled>TW_BEAM_QUALITY.maximumScaledResidual)invalid(label+" eigen convergence not verified (raw residual "+mode.residual+", mass-scaled residual "+scaled+", effective tolerance "+tolerance+", iterations "+mode.iterations+")");
 return {...mode,scaledResidual:scaled,massNormalizationError:Math.abs(normalized-1)};
}
export function beam(v:FieldValues):EngineeringResult {
  const L=number(v,"length_m",0,true),root=number(v,"root_od_m",0,true),tip=number(v,"tip_od_m",0,true);
  const bore=number(v,"bore_m",0),E=number(v,"young_pa",0,true),rho=number(v,"solid_density",0,true);
  const sensor=number(v,"sensor_mass_kg_m",0),added=number(v,"added_mass_kg_m",0);
  const n=integer(v,"elements",2,80),tol=number(v,"tolerance",0,true),max=integer(v,"iterations",2,500);
  if(bore>=Math.min(root,tip)||tip>root)throw Error("Invalid bore/taper");
  const geometry=selection(v,"geometry",["tapered","stepped"] as const),mounting=selection(v,"mounting",["fixed","springs"] as const);
  const step=geometry==="stepped"?number(v,"reduced_length_m",0,true):null;
  if(step!==null&&step>=L)throw Error("Reduced shank length must be less than insertion length");
  const effectiveTolerance=Math.min(tol,TW_BEAM_QUALITY.maximumTolerance);
  const od=(x:number)=>step===null?root+(tip-root)*x/L:x<L-step?root:tip;
  const pointMass=optional(v,"sensor_point_mass_kg",0);
  // Explicit opt-in equipment inertia and signed prescribed load. Legacy input
  // sets omit all four fields and retain their original result schema.
  const proposed=["reviewed_tip_mass_kg","reviewed_tip_rotary_kg_m2","reviewed_uniform_load_n_m","reviewed_beam_basis"].some(k=>v[k]!==undefined&&v[k]!=="");
  const tipMass=proposed?number(v,"reviewed_tip_mass_kg",0):0;
  const tipRotary=proposed?number(v,"reviewed_tip_rotary_kg_m2",0):0;
  const q=proposed?number(v,"reviewed_uniform_load_n_m"):0;
  const reviewBasis=proposed?String(v.reviewed_beam_basis??"").trim():"";
  if(proposed&&!reviewBasis)throw Error("Explicit thermowell equipment, root and prescribed load review basis is required");
  if(proposed&&pointMass!==undefined&&pointMass>0)throw Error("Use either the existing point sensor or the reviewed tip equipment; separate double-counting review is not supported");
  const pointX=pointMass!==undefined?number(v,"sensor_point_location_m",0):0;
  if(pointX>L)throw Error("Point sensor location lies outside the beam");
  const translation=mounting==="springs"?number(v,"root_translation_n_m",0,true):null,rotation=mounting==="springs"?number(v,"root_rotation_nm_rad",0,true):null;
  function assemble(n:number){
  const nodes=step===null?Array.from({length:n+1},(_,i)=>L*i/n):(()=>{
    const n1=Math.min(n-1,Math.max(1,Math.round(n*(L-step)/L))),n2=n-n1;
    return [...Array.from({length:n1+1},(_,i)=>(L-step)*i/n1),...Array.from({length:n2},(_,i)=>L-step+step*(i+1)/n2)];
  })();
  const offset=mounting==="fixed"?2:0,nD=2*(n+1)-offset;
  const K=Array.from({length:nD},()=>zeros(nD)),M=Array.from({length:nD},()=>zeros(nD)),M0=Array.from({length:nD},()=>zeros(nD)),load=zeros(nD);
  M0[nD-2][nD-2]+=tipMass;M[nD-2][nD-2]+=tipMass;
  M0[nD-1][nD-1]+=tipRotary;M[nD-1][nD-1]+=tipRotary;
  if(translation!==null&&rotation!==null){K[0][0]=translation;K[1][1]=rotation;}
  const points=[-.8611363115940526,-.3399810435848563,.3399810435848563,.8611363115940526];
  const weights=[.3478548451374538,.6521451548625461,.6521451548625461,.3478548451374538];
  for(let e=0;e<n;e++){
    const h=nodes[e+1]-nodes[e];
    if(!positive(h))invalid("Nonpositive element length");
    for(let g=0;g<4;g++){
      const z=(points[g]+1)/2,x=nodes[e]+z*h,d=od(x),A=Math.PI*(d*d-bore*bore)/4,I=Math.PI*(d**4-bore**4)/64,w=weights[g]*h/2;
      if(![A,I,w,E*I,rho*A+sensor,rho*A+sensor+added].every(positive))invalid("Nonpositive or nonfinite beam mass, section or stiffness");
      const N=[1-3*z*z+2*z**3,h*(z-2*z*z+z**3),3*z*z-2*z**3,h*(-z*z+z**3)];
      const B=[(-6+12*z)/h**2,(-4+6*z)/h,(6-12*z)/h**2,(-2+6*z)/h];
      for(let i=0;i<4;i++){const a=2*e+i-offset;if(a>=0)load[a]+=w*q*N[i];}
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
  const dry=checkedMode(K,M0,effectiveTolerance,max,n+"-element dry");
  // An invalid wet solve is never substituted with dry. If there is no added
  // mass this is explicitly a dry-only request and wet frequency stays null.
  const mode=added===0?dry:checkedMode(K,M,effectiveTolerance,max,n+"-element wet");
  const dryHz=Math.sqrt(dry.lambda)/(2*Math.PI),f=Math.sqrt(mode.lambda)/(2*Math.PI);
  if(!positive(dryHz)||!positive(f))invalid("Nonpositive or nonfinite frequency");
  return {nodes,offset,nD,dry,mode,dryHz,f,load};
  }
  const {nodes,offset,nD,dry,mode,dryHz,f,load}=assemble(n),refined=assemble(2*n);
  const dryChange=Math.abs(dryHz/refined.dryHz-1),wetChange=added===0?null:Math.abs(f/refined.f-1);
  if(!Number.isFinite(dryChange)||dryChange>TW_BEAM_QUALITY.maximumRelativeMeshChange||wetChange!==null&&(!Number.isFinite(wetChange)||wetChange>TW_BEAM_QUALITY.maximumRelativeMeshChange))invalid("Doubled-mesh frequency change exceeds 1% (dry "+dryChange+", wet "+wetChange+")");
  if(added>0&&f>dryHz*(1+1e-8))invalid("Positive added mass increased the wet frequency");
  const F=proposed?number(v,"tip_force_n"):optional(v,"tip_force_n");
  const u=F===undefined?null:mode.solve(Float64Array.from(load,(x,i)=>x+(i===nD-2?F:0)));
  const rootMoment=F===undefined?null:F*L+q*L*L/2;
  const rootForce=F===undefined?null:F+q*L;
  const momentAt=(x:number)=>(F??0)*(L-x)+q*(L-x)**2/2;
  const Iroot=Math.PI*(root**4-bore**4)/64,U=optional(v,"velocity_m_s",0),St=optional(v,"strouhal",0,true);
  const shedding=U!==undefined&&St!==undefined?St*U/tip:null;
  if(!Number.isFinite(mode.x[nD-2])||mode.x[nD-2]===0)invalid("Mode cannot be normalized at the tip");
  const shape=nodes.map((_,i)=>2*i-offset<0?0:mode.x[2*i-offset]/mode.x[nD-2]);
  const stresses=F===undefined?null:nodes.map(x=>{const d=od(x);return momentAt(x)*d/2/(Math.PI*(d**4-bore**4)/64);});
  const values:EngineeringResult["values"]={fundamental_hz:f,dry_frequency_hz:dryHz,
    wet_reduced_frequency_hz:added>0?f:null,eigen_residual:mode.residual,dry_eigen_residual:dry.residual,iterations:mode.iterations,
    numerical_quality:TW_BEAM_QUALITY.version,requested_tolerance:tol,effective_tolerance:effectiveTolerance,
    dry_iterations:dry.iterations,wet_iterations:added>0?mode.iterations:null,
    dry_scaled_eigen_residual:dry.scaledResidual,wet_scaled_eigen_residual:added>0?mode.scaledResidual:null,
    dry_mass_normalization_error:dry.massNormalizationError,wet_mass_normalization_error:added>0?mode.massNormalizationError:null,
    verification_mesh_elements:2*n,dry_refined_frequency_hz:refined.dryHz,wet_refined_frequency_hz:added>0?refined.f:null,
    dry_relative_mesh_change:dryChange,wet_relative_mesh_change:wetChange,
    dry_refined_scaled_eigen_residual:refined.dry.scaledResidual,wet_refined_scaled_eigen_residual:added>0?refined.mode.scaledResidual:null,
    tip_deflection_m:u===null?null:u[nD-2],root_moment_nm:rootMoment,
    nominal_root_bending_pa:rootMoment===null?null:rootMoment*root/2/Iroot,
    max_nominal_span_bending_pa:stresses===null?null:Math.max(...stresses.map(Math.abs)),shedding_hz:shedding,frequency_ratio:shedding===null?null:shedding/f};
  if(proposed){
    Object.assign(values,{reviewed_beam_revision:"R19-explicit-linear-EB-tip-equipment/1",reviewed_beam_basis:reviewBasis,
      reviewed_tip_mass_kg:tipMass,reviewed_tip_rotary_kg_m2:tipRotary,reviewed_uniform_load_n_m:q,
      root_reaction_force_n:rootForce===null?null:-rootForce,root_reaction_moment_nm:rootMoment===null?null:-rootMoment,
      root_translation_m:mounting==="fixed"?0:u?.[0]??null,root_rotation_rad:mounting==="fixed"?0:u?.[1]??null,
      engineering_disposition:"DIAGNOSTIC ONLY; ASME/EI authority held"});
  }
  const warnings=["Euler–Bernoulli beam with explicit distributed/sensor/added mass and selected root constraint; excludes local fillet stress concentration, pressure and fatigue-code assessment."];
  if(proposed)warnings.push("Explicit reviewed tip translational and rotary inertia are included in both dry and wet mass. Prescribed uniform and tip loads are signed mechanical controls only, not inferred wake forces. Nominal beam stresses exclude weld/fillet hotspot and are not ASME/EI acceptance.");
  if(L/root<10)warnings.push("Short/thick shank: shear deformation and 3D support compliance may be material.");
  warnings.push("Dry and declared wet eigenpairs independently verified: finite positive mass/stiffness, solver-owned tolerance cap, generalized mass-scaled residual, mass normalization, and doubled-mesh frequency change ≤1%. Requested-mesh result retained; no ASME PTC qualification.");
  if(!Object.values(values).every(v=>v===null||typeof v==="string"||Number.isFinite(v))||!shape.every(Number.isFinite)||stresses!==null&&!stresses.every(Number.isFinite)||u!==null&&!u.every(Number.isFinite))invalid("Nonfinite beam result");
  const series=[{label:"Normalized fundamental mode",x:nodes,y:shape}];
  if(stresses!==null)series.push({label:"Nominal bending stress (Pa)",x:nodes,y:stresses});
  return {values,warnings,series};
}
