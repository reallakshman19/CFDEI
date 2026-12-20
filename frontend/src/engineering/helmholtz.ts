import {number,integer,type FieldValues,type EngineeringResult} from "./values.ts";
import {firstMode,zeros} from "./linear.ts";
import {meshReceipt,meshStats} from "./mesh.ts";
// P1 conforming triangular FEM, Dirichlet pressure at x=0, natural rigid wall elsewhere.
export function helmholtz(v:FieldValues):EngineeringResult {
  const nx=integer(v,"nx",2,32),ny=integer(v,"ny",2,20),lx=number(v,"lx_m",0,true),ly=number(v,"ly_m",0,true);
  const c=number(v,"sound_m_s",0,true),tol=number(v,"tolerance",0,true),max=integer(v,"iterations",2,300);
  const dx=lx/nx,dy=ly/ny,n=nx*(ny+1);
  if(n>480)throw Error("Dense FEM limit is 480 free nodes; select a smaller mesh");
  const K=Array.from({length:n},()=>zeros(n)),M=Array.from({length:n},()=>zeros(n));
  const id=(i:number,j:number)=>i===0?-1:j*nx+i-1;
  const triangles=(i:number,j:number)=>[[[i,j],[i+1,j],[i+1,j+1]],[[i,j],[i+1,j+1],[i,j+1]]];
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)for(const triangle of triangles(i,j)){
    const pts=triangle.map(([a,b])=>[a*dx,b*dy]),A=dx*dy/2;
    const b=pts.map((_,k)=>pts[(k+1)%3][1]-pts[(k+2)%3][1]);
    const d=pts.map((_,k)=>pts[(k+2)%3][0]-pts[(k+1)%3][0]);
    for(let a=0;a<3;a++)for(let e=0;e<3;e++){
      const ia=id(...triangle[a] as [number,number]),ib=id(...triangle[e] as [number,number]);
      if(ia<0||ib<0)continue;K[ia][ib]+=(b[a]*b[e]+d[a]*d[e])/(4*A);M[ia][ib]+=A*(a===e?2:1)/12;
    }
  }
  const mode=firstMode(K,M,tol,max),f=c*Math.sqrt(mode.lambda)/(2*Math.PI);
  const field=zeros(nx*ny),norm=Math.max(...Array.from(mode.x,Math.abs));
  const pressure=(i:number,j:number)=>i===0?0:mode.x[id(i,j)]/norm;
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)field[j*nx+i]=(pressure(i,j)+pressure(i+1,j)+pressure(i,j+1)+pressure(i+1,j+1))/4;
  const m={nx,ny,lx,ly,dx,dy,active:new Uint8Array(nx*ny).fill(1)};
  const warnings=["2D acoustic eigenmode: pressure-release x=0; other walls rigid. No excitation amplitude or acoustic damping."];
  if(mode.residual>tol)warnings.push("Requested eigen residual not attained.");
  return {values:{...meshStats(m),triangles:2*nx*ny,free_nodes:n,fundamental_hz:f,eigen_residual:mode.residual,iterations:mode.iterations},warnings,mesh:meshReceipt(m,field)};
}
