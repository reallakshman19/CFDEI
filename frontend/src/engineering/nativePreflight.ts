import {nativeMeshProfiles as profiles} from "./nativeMeshProfiles.generated.ts";

export type MeshProfile="coarse"|"medium"|"fine";
type Family="elbow_fit_des"|"deadleg_fip_les"|"thermowell_viv_fsi";
export type NativeMeshRequest={
  case_type:Family|"stl_spool_des";pipe_id_m:number;bend_radius_d:number;mesh_profile:MeshProfile|null;
  dry_run:boolean;density_kg_m3:number;viscosity_pa_s:number;inlet_velocity_m_s:number;
  dead_leg_spec?:{
    geometry:"square_surrogate"|"circular_saddle";branch_id_m:number;branch_length_m:number;
    circular_cells_per_diameter:number;junction_edge:"sharp"|"chamfered";chamfer_radius_m:number;
    pressure_probe_fractions:number[]|null;operating_pressure_pa:number;operating_temp_k:number;sound_speed_m_s:number;
    molar_mass_kg_kmol:number;
  }|null;
  thermowell_spec?:{
    insertion_length_m:number;root_od_m:number;tip_od_m:number;bore_id_m:number;tip_thickness_m:number;
    solid_circumferential_sectors:number|null;solid_axial_cells:number|null;
  }|null;
};
export type Probe={name:string;fraction:number;fromCrownM:number;axisYM:number};
type DataItem={key:string;name:string;value:number;unit?:string};
type Geometry=
  |{kind:"fit";diameter:number;radius:number}
  |{kind:"fip";diameter:number;branch:number;length:number;chamfer:number;circular:boolean;probes:Probe[]}
  |{kind:"tw";diameter:number;height:number;length:number;root:number;tip:number;bore:number;tipThickness:number};
export type NativePreflight={
  family:Family;profile:MeshProfile|"default";issues:string[];geometry:Geometry|null;
  entries:DataItem[];boundaries:string;
};
const finite=(...nums:number[])=>nums.every(Number.isFinite);
const positive=(...nums:number[])=>finite(...nums)&&nums.every(n=>n>0);
const intRange=(n:number,min:number,max:number)=>Number.isInteger(n)&&n>=min&&n<=max;
const entry=(key:string,name:string,value:number,unit?:string):DataItem=>({key,name,value,unit});
const m=(key:string,name:string,value:number)=>entry(key,name,value,"m");
// Python's round selects the even integer on ties; this mirrors the tee's partition.
const roundEven=(n:number)=>n-Math.floor(n)===.5?Math.floor(n)+(Math.floor(n)%2):Math.round(n);
const fmtDivisions=(values:readonly number[],names:readonly string[],keys:readonly string[])=>values.map((v,i)=>entry(keys[i],names[i],v));

export function nativePreflight(req:NativeMeshRequest):NativePreflight|null {
  if(req.case_type==="stl_spool_des")return null;
  const profile=req.mesh_profile??"default", table=profiles[profile], d=req.pipe_id_m;
  const result:NativePreflight={family:req.case_type,profile,issues:[],geometry:null,entries:[],boundaries:""};
  const {issues,entries}=result;
  if(!positive(d))issues.push("Pipe ID must be a positive finite length in metres.");
  if(!positive(req.density_kg_m3,req.viscosity_pa_s,req.inlet_velocity_m_s))issues.push("Enter positive SI density, dynamic viscosity and inlet velocity.");
  if(req.case_type==="elbow_fit_des"){
    const radius=req.bend_radius_d*d,c=table.elbow;
    result.boundaries="Velocity inlet, pressure outlet, no-slip elbow wall. Plant rotation changes export axes, not bend geometry.";
    if(!finite(req.bend_radius_d,radius)||req.bend_radius_d<=.5||req.bend_radius_d>10)issues.push("Bend radius must be greater than 0.5D and at most 10D.");
    if(positive(d,radius)&&req.bend_radius_d>.5&&req.bend_radius_d<=10){
      result.geometry={kind:"fit",diameter:d,radius};
      entries.push(m("pipe_id","Pipe ID",d),m("bend_radius","Centreline bend radius",radius),
        m("arc_spacing","Nominal bend centreline spacing",Math.PI*radius/2/c.n_bend));
    }
    entries.push(...fmtDivisions([c.n_core,c.n_ring,c.n_up,c.n_bend,c.n_down],
      ["Core divisions per side","Ring divisions radially","Upstream divisions","Bend divisions","Downstream divisions"],
      ["n_core","n_ring","n_up","n_bend","n_down"]),
      entry("cells","Estimated blockMesh cells",(c.n_core**2+4*c.n_ring*c.n_core)*(c.n_up+c.n_bend+c.n_down)));
  } else if(req.case_type==="deadleg_fip_les"){
    const f=req.dead_leg_spec;
    if(!f){issues.push("Complete the dead-leg geometry.");return result;}
    const circular=f.geometry==="circular_saddle",branch=f.branch_id_m,L=f.branch_length_m;
    const half=(circular?.5:Math.sqrt(Math.PI)/4)*d;
    const chamfer=f.junction_edge==="chamfered"?f.chamfer_radius_m:0,halfBranch=Math.sqrt(Math.PI)/4*branch;
    result.boundaries="Velocity inlet, wave-transmissive pressure outlet, no-slip walls and closed branch cap.";
    const geometryOK=positive(branch,L,d)&&branch<d&&finite(chamfer)&&chamfer>=0&&chamfer<L
      &&(circular?f.junction_edge==="sharp":halfBranch+chamfer<half);
    if(!geometryOK)issues.push("Branch ID must be smaller than the header ID, with positive length. Circular saddles need a sharp edge; a square-tee chamfer must fit inside the branch and header.");
    const fExtras=f.pressure_probe_fractions??[];
    const probeOK=fExtras.length<=8&&new Set(fExtras).size===fExtras.length&&fExtras.every(x=>Number.isFinite(x)&&x>0&&x<.98);
    if(!probeOK)issues.push("Use at most eight unique probe fractions, each strictly between 0 and 0.98. Empty entries are not valid.");
    if(!finite(f.operating_pressure_pa,f.operating_temp_k,f.sound_speed_m_s,f.molar_mass_kg_kmol)||
       f.operating_pressure_pa<=1e4||f.operating_temp_k<=100||f.sound_speed_m_s<=50||f.molar_mass_kg_kmol<=2||
       f.sound_speed_m_s**2*f.molar_mass_kg_kmol/(8314.462618*f.operating_temp_k)<=1)
      issues.push("Check absolute pressure (Pa), temperature (K), molar mass (kg/kmol) and sound speed (m/s); the gas inputs must imply gamma > 1.");
    if(geometryOK){
      const probes=[.99,...(probeOK?fExtras:[])].map((v,i)=>({name:i===0?"Cap probe":"Extra "+i,
        fraction:v,fromCrownM:L*v,axisYM:half+L*v}));
      result.geometry={kind:"fip",diameter:d,branch,length:L,chamfer,circular,probes};
      entries.push(m("header_id","Header ID",d),m("branch_id","Branch ID",branch),m("branch_length","Crown to closed cap",L));
    }
    if(circular){
      const cells=profile==="default"?f.circular_cells_per_diameter:profiles[profile].circular;
      if(!intRange(f.circular_cells_per_diameter,4,40))issues.push("Background cells per diameter must be an integer from 4 to 40.");
      entries.push(entry("background_cpd","Configured background cells per nominal header ID",cells));
      if(positive(d)&&cells>0)entries.push(m("background_pitch","Nominal background spacing before local refinement",d/cells));
    }else{
      const [up,junction,down,transverse,axial]=table.tee;
      entries.push(...fmtDivisions(table.tee,["Upstream divisions","Junction divisions","Downstream divisions","Header transverse subdivisions target","Branch axial divisions"],["n_up","n_junction","n_down","n_transverse","n_branch"]));
      if(geometryOK){
        const mouth=halfBranch+chamfer,z=[-half,-mouth,mouth,half];
        const zDiv=z.slice(1).map((right,i)=>Math.max(1,roundEven(transverse*(right-z[i])/(2*half))));
        const dx=Math.min((4*d-mouth)/up,2*mouth/junction,(8*d-mouth)/down,2*half/transverse,
          ...z.slice(1).map((right,i)=>(right-z[i])/zDiv[i]),2*halfBranch/junction,2*halfBranch/zDiv[1],(L-chamfer)/axial);
        const chamferLayers=chamfer>0?Math.max(1,Math.ceil(chamfer/dx)):0;
        entries.push(m("spacing","Estimated minimum configured spacing",chamferLayers?Math.min(dx,chamfer/chamferLayers):dx),
          entry("cells","Estimated blockMesh cells",(up+junction+down)*transverse*zDiv.reduce((a,b)=>a+b)+(axial+chamferLayers)*junction*zDiv[1]));
      }
    }
  } else {
    const w=req.thermowell_spec;
    if(!w){issues.push("Complete the thermowell geometry.");return result;}
    const half=Math.sqrt(Math.PI)*d/4,height=2*half,L=w.insertion_length_m,root=w.root_od_m,tip=w.tip_od_m,bore=w.bore_id_m,thickness=w.tip_thickness_m;
    result.boundaries="Crossflow inlet to outlet; the thermowell root is attached at the channel wall and insertion is along +Z. The fluid channel is an area-equivalent square, not circular confinement.";
    const geometryOK=positive(d,L,root,tip,bore,thickness)&&L>.02&&L<height&&thickness<L&&bore>.002&&tip>.006&&root>.008&&bore<tip&&tip<=root&&root<height;
    if(!geometryOK)issues.push("Check thermowell sizes: bore < tip OD ≤ root OD, positive closed-tip thickness below insertion, and positive clearance in the square channel. Native input minima also apply.");
    if(geometryOK){
      result.geometry={kind:"tw",diameter:d,height,length:L,root,tip,bore,tipThickness:thickness};
      entries.push(m("insertion","Insertion (+Z)",L),m("root_od","Root outside diameter",root),m("tip_od","Tip outside diameter",tip),
        m("bore_id","Bore ID",bore),m("tip_thickness","Closed-tip thickness",thickness),m("clearance","Tip clearance to opposite wall",height-L));
    }
    const c=table["tw-fluid"],s=table["tw-solid"],ns=w.solid_circumferential_sectors??s.n_sector,na=w.solid_axial_cells??s.n_axial;
    if(!intRange(ns,8,128)||ns%4!==0||!intRange(na,2,96))issues.push("Solid sectors must be a multiple of four from 8 to 128; solid axial cells must be an integer from 2 to 96.");
    entries.push(...fmtDivisions([c.n_side,c.n_radial,c.n_axial,c.n_clear,ns,na],
      ["Fluid side divisions","Fluid radial divisions","Fluid insertion divisions","Fluid clearance divisions","Solid sectors","Solid axial divisions before tip cap"],
      ["n_side","n_radial","n_axial","n_clear","n_sector","solid_axial"]),
      entry("cells","Estimated fluid blockMesh cells",(4*c.n_radial*c.n_side+12*c.n_side**2)*(c.n_axial+c.n_clear)+c.n_side**2*c.n_clear));
    if(geometryOK)entries.push(m("axial_spacing","Nominal fluid insertion spacing",L/c.n_axial),m("clearance_spacing","Nominal fluid clearance spacing",(height-L)/c.n_clear));
  }
  return result;
}
