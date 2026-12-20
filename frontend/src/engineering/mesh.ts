import {integer,number,selection,optional,type FieldValues} from "./values.ts";
export type Mesh={nx:number;ny:number;lx:number;ly:number;dx:number;dy:number;active:Uint8Array};
export function mesh(v:FieldValues):Mesh {
  const nx=integer(v,"nx",4,160),ny=integer(v,"ny",4,160),lx=number(v,"lx_m",0,true),ly=number(v,"ly_m",0,true);
  const dx=lx/nx,dy=ly/ny,active=new Uint8Array(nx*ny).fill(1);
  const geometry=selection(v,"geometry",["rectangle","cylinder"] as const);
  if(geometry==="cylinder"){
    const r=number(v,"radius_m",0,true),cx=number(v,"center_x_m"),cy=number(v,"center_y_m");
    if(cx-r<=0||cx+r>=lx||cy-r<=0||cy+r>=ly)throw Error("Obstacle must lie inside domain");
    if(r<Math.max(dx,dy))throw Error("Obstacle not resolved by mesh; refine mesh");
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(((i+.5)*dx-cx)**2+((j+.5)*dy-cy)**2<=r*r)active[j*nx+i]=0;
  }
  return {nx,ny,lx,ly,dx,dy,active};
}
export function meshReceipt(m:Mesh,field:Float64Array){
  return {nx:m.nx,ny:m.ny,lx:m.lx,ly:m.ly,active:Array.from(m.active),field:Array.from(field)};
}
export function meshStats(m:Mesh){
  const cells=m.active.reduce((a,b)=>a+b,0);
  return {active_cells:cells,solid_cells:m.nx*m.ny-cells,dx_m:m.dx,dy_m:m.dy,fluid_area_m2:cells*m.dx*m.dy,
    aspect_ratio:Math.max(m.dx/m.dy,m.dy/m.dx)};
}
export function optionalObstacle(v:FieldValues){return optional(v,"radius_m",0,true);}
