import type {Segment} from "./acoustic.ts";
type C=[number,number];
const add=(a:C,b:C):C=>[a[0]+b[0],a[1]+b[1]];
const neg=(a:C):C=>[-a[0],-a[1]];
const sub=(a:C,b:C):C=>add(a,neg(b));
const mul=(a:C,b:C):C=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]];
const scale=(a:C,n:number):C=>[a[0]*n,a[1]*n];
const mag=(a:C)=>Math.hypot(...a);
const div=(a:C,b:C):C=>{const d=b[0]**2+b[1]**2;return [(a[0]*b[0]+a[1]*b[1])/d,(a[1]*b[0]-a[0]*b[1])/d];};
// Pressure/volume-flow transmission line, exp(+iωt), real characteristic Z,
// distributed positive attenuation and passive right termination.
export function forcedAcoustic(segments:Segment[],f:number,p0:number,alpha:number,termination:"open"|"rigid"|"impedance",zload:C=[0,0]){
 if(!(f>0&&p0>=0&&alpha>=0&&zload[0]>=0))throw Error("Invalid forcing, attenuation or nonpassive resistance");
 let A:C=[1,0],B:C=[0,0],C0:C=[0,0],D:C=[1,0];
 for(const s of segments){
  const z=s.density_kg_m3*s.sound_m_s/s.area_m2,x=alpha*s.length_m,y=2*Math.PI*f*s.length_m/s.sound_m_s;
  if(x>100)throw Error("Attenuation exceeds numerical transfer-matrix range");
  const ch:C=[Math.cosh(x)*Math.cos(y),Math.sinh(x)*Math.sin(y)];
  const sh:C=[Math.sinh(x)*Math.cos(y),Math.cosh(x)*Math.sin(y)];
  const b=scale(sh,-z),c=scale(sh,-1/z);
  [A,B,C0,D]=[add(mul(ch,A),mul(b,C0)),add(mul(ch,B),mul(b,D)),add(mul(c,A),mul(ch,C0)),add(mul(c,B),mul(ch,D))];
 }
 const z=termination==="open"?[0,0] as C:zload;
 const numerator=termination==="rigid"?C0:sub(A,mul(z,C0)),denominator=termination==="rigid"?D:sub(B,mul(z,D));
 const scaleDen=termination==="rigid"?Math.max(1,mag(D)):Math.max(1,mag(B),mag(mul(z,D)));
 if(mag(denominator)<1e-12*scaleDen)return {pole:true,inlet_volume_flow_m3_s:null,end_pressure_pa:null,end_volume_flow_m3_s:null,input_impedance_real:null,input_impedance_imag:null};
 const q0=div(scale(numerator,-p0),denominator),endP=add(scale(A,p0),mul(B,q0)),endQ=add(scale(C0,p0),mul(D,q0));
 const zin=mag(q0)>1e-30?div([p0,0],q0):null;
 return {pole:false,inlet_volume_flow_m3_s:mag(q0),end_pressure_pa:mag(endP),end_volume_flow_m3_s:mag(endQ),
   input_impedance_real:zin?.[0]??null,input_impedance_imag:zin?.[1]??null};
}
