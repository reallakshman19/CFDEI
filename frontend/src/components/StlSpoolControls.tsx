import { useState } from "react";
export type StlInfo = {filename:string;original_name:string;triangles:number;format:"ascii"|"binary";solids:string[];centroid:number[]};
type Vec = [number,number,number];
export type SpoolInput = {location_in_mesh:Vec;inlet_region:string;outlet_region:string;
  inlet_plane:{point:Vec;normal:Vec}|null;outlet_plane:{point:Vec;normal:Vec}|null;
  n_prism_layers:number;layer_grow_buffer:number;first_layer_thickness_m:number;expansion_ratio:number;
  cells_per_diameter:number;refinement_level:number;force_patch:string};
export function StlSpoolControls({info,onChange}:{info:StlInfo;onChange:(value:SpoolInput|null)=>void}){
  const [values,setValues]=useState({location:"",inlet:"inlet",outlet:"outlet",
    inletPoint:"",inletNormal:"",outletPoint:"",outletNormal:"",layers:5,grow:0,thickness:.0005,
    expansion:1.2,cells:12,level:1,wall:"wall_0"});
  const vec=(s:string):Vec|null=>{
    const parts=s.split(",").map(x=>x.trim());
    if(parts.length!==3||parts.some(x=>!x||!Number.isFinite(Number(x))))return null;
    return parts.map(Number) as Vec;
  };
  const update=(patch:Partial<typeof values>)=>{
    const v={...values,...patch};setValues(v);
    const loc=vec(v.location),ip=vec(v.inletPoint),inorm=vec(v.inletNormal),
      op=vec(v.outletPoint),onorm=vec(v.outletNormal);
    if(!loc||v.inlet===v.outlet||(info.format==="binary"&&(!ip||!inorm||!op||!onorm))||
      (info.format==="ascii"&&(!info.solids.includes(v.inlet)||!info.solids.includes(v.outlet)))){
      onChange(null);return;
    }
    onChange({location_in_mesh:loc,inlet_region:v.inlet,outlet_region:v.outlet,
      inlet_plane:ip&&inorm?{point:ip,normal:inorm}:null,outlet_plane:op&&onorm?{point:op,normal:onorm}:null,
      n_prism_layers:v.layers,layer_grow_buffer:v.grow,first_layer_thickness_m:v.thickness,expansion_ratio:v.expansion,
      cells_per_diameter:v.cells,refinement_level:v.level,force_patch:v.wall});
  };
  const walls=info.format==="binary"?["spool_wall"]:info.solids.filter(x=>x!==values.inlet&&x!==values.outlet).sort();
  return <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:8,marginTop:12}}>
    <label>Interior fluid point XYZ (m)<input value={values.location} placeholder={info.centroid.join(", ")} onChange={e=>update({location:e.target.value})}/></label>
    {info.format==="ascii"?<>
      <label>Inlet solid<select value={values.inlet} onChange={e=>update({inlet:e.target.value,wall:"wall_0"})}><option value="">Select inlet</option>{info.solids.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Outlet solid<select value={values.outlet} onChange={e=>update({outlet:e.target.value,wall:"wall_0"})}><option value="">Select outlet</option>{info.solids.map(s=><option key={s}>{s}</option>)}</select></label>
    </>:<>
      <label>Inlet plane point XYZ (m)<input value={values.inletPoint} onChange={e=>update({inletPoint:e.target.value})}/></label>
      <label>Inlet outward normal XYZ<input value={values.inletNormal} onChange={e=>update({inletNormal:e.target.value})}/></label>
      <label>Outlet plane point XYZ (m)<input value={values.outletPoint} onChange={e=>update({outletPoint:e.target.value})}/></label>
      <label>Outlet outward normal XYZ<input value={values.outletNormal} onChange={e=>update({outletNormal:e.target.value})}/></label>
    </>}
    <label>Force integration wall<select value={values.wall} onChange={e=>update({wall:e.target.value})}>{walls.map((s,i)=><option key={s} value={"wall_"+i}>{s}</option>)}</select></label>
    <label>Cells per diameter<input type="number" min={4} max={100} value={values.cells} onChange={e=>update({cells:+e.target.value})}/></label>
    <label>Surface refinement<input type="number" min={0} max={3} value={values.level} onChange={e=>update({level:+e.target.value})}/></label>
    <label>Prism layers<input type="number" min={0} max={15} value={values.layers} onChange={e=>update({layers:+e.target.value})}/></label>
    <label>Layer no-growth buffer<input type="number" min={0} max={5} value={values.grow} onChange={e=>update({grow:+e.target.value})}/></label>
    <label>First layer thickness (m)<input type="number" step=".0001" value={values.thickness} onChange={e=>update({thickness:+e.target.value})}/></label>
    <label>Layer expansion<input type="number" step=".05" value={values.expansion} onChange={e=>update({expansion:+e.target.value})}/></label>
    <p style={{fontSize:12}}>Use a closed fluid-volume surface in metres, not the pipe metal exterior. Cap names or planes must identify actual ports; the interior point must lie inside the volume.</p>
  </div>;
}
