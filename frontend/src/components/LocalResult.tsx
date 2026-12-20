import {useEffect,useRef} from "react";
import type {EngineeringResult} from "../engineering/values";
export function LocalResult({result}:{result:EngineeringResult}){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
   const ctx=canvas.current?.getContext("2d"),m=result.mesh;if(!ctx||!m)return;
   const W=ctx.canvas.width,H=ctx.canvas.height,scale=m.field.reduce((a,v)=>Math.max(a,Math.abs(v)),1e-20);
   ctx.clearRect(0,0,W,H);
   for(let j=0;j<m.ny;j++)for(let i=0;i<m.nx;i++){
     const k=j*m.nx+i,z=m.field[k]/scale;
     ctx.fillStyle=m.active[k]?`hsl(${210-160*Math.abs(z)} 72% ${38+26*Math.abs(z)}%)`:"#111827";
     ctx.fillRect(i*W/m.nx,(m.ny-j-1)*H/m.ny,Math.ceil(W/m.nx),Math.ceil(H/m.ny));
   }
 },[result]);
 return <>
  <h3>Calculated result</h3>
  <div className="local-results">{Object.entries(result.values).map(([k,x])=><div key={k}><span>{k.replace(/_/g," ")}</span><strong data-result={k}>{typeof x==="number"?x.toPrecision(8):x??"Not assessed"}</strong></div>)}</div>
  {result.mesh&&<div><h4>Computed cell field · {result.mesh.nx} × {result.mesh.ny}</h4><canvas ref={canvas} width={720} height={300} aria-label="Computed numerical mesh field" style={{width:"100%",maxHeight:300}}/><p>Dark cells are solid; color intensity represents field magnitude. Numerical values and sample coordinates are available in the mesh CSV.</p></div>}
  {result.series?.map(s=><ResultPlot key={s.label} s={s}/>)}
  <ul className="local-warnings">{result.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>
 </>;
}

function ResultPlot({s}:{s:NonNullable<EngineeringResult["series"]>[number]}){
 const plot=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
   const ctx=plot.current?.getContext("2d");if(!ctx||!s||!s.x.length)return;
   const W=ctx.canvas.width,H=ctx.canvas.height,lo=Math.min(...s.y,0),hi=Math.max(...s.y,0);
   ctx.clearRect(0,0,W,H);ctx.strokeStyle="#475569";ctx.beginPath();ctx.moveTo(30,8);ctx.lineTo(30,H-25);ctx.lineTo(W-8,H-25);ctx.stroke();
   ctx.strokeStyle="#38bdf8";ctx.lineWidth=2;ctx.beginPath();
   s.x.forEach((x,i)=>{const a=30+(x-s.x[0])/Math.max(s.x[s.x.length-1]-s.x[0],1e-20)*(W-42), b=8+(hi-s.y[i])/Math.max(hi-lo,1e-20)*(H-33);if(i)ctx.lineTo(a,b);else ctx.moveTo(a,b);});ctx.stroke();
   ctx.font="12px system-ui";ctx.fillStyle="#e2e8f0";ctx.fillText(hi.toPrecision(4),35,16);ctx.fillText(lo.toPrecision(4),35,H-29);
 },[s]);
 return <div><h4>{s.label}</h4><canvas ref={plot} width={720} height={230} aria-label={s.label} style={{width:"100%"}}/></div>;
}
