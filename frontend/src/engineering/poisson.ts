import {dot,zeros} from "./linear.ts";
export type LinearOperator=(x:Float64Array)=>Float64Array;
export function cg(apply:LinearOperator,b:Float64Array,tolerance:number,max:number,project?:(x:Float64Array)=>void){
  const x=zeros(b.length),r=Float64Array.from(b);project?.(r);const p=Float64Array.from(r);
  let rr=dot(r,r),scale=Math.sqrt(rr),iterations=0;
  for(;iterations<max&&Math.sqrt(rr)>tolerance*Math.max(scale,1e-30);iterations++){
    const ap=apply(p);project?.(ap);const denom=dot(p,ap);
    if(!(denom>0))break;
    const a=rr/denom;
    for(let k=0;k<x.length;k++){x[k]+=a*p[k];r[k]-=a*ap[k];}
    project?.(r);const next=dot(r,r),beta=next/rr;rr=next;
    for(let k=0;k<p.length;k++)p[k]=r[k]+beta*p[k];
  }
  project?.(x);
  return {x,relative_residual:Math.sqrt(rr)/Math.max(scale,1e-30),iterations};
}
