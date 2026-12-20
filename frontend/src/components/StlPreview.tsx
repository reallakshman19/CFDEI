import {useEffect,useRef,useState} from "react";
import type {StlInfo} from "./StlSpoolControls";
type Vec=[number,number,number];
type Tri=[Vec,Vec,Vec];
export function StlPreview({file,info}:{file:File;info:StlInfo}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [tri,setTri]=useState<Tri[]>([]);
  const [error,setError]=useState("");
  const [yaw,setYaw]=useState(.7),[pitch,setPitch]=useState(.35);
  useEffect(()=>{
    let active=true;setTri([]);setError("");
    void file.arrayBuffer().then(buf=>{
      const result:Tri[]=[];const stride=Math.max(1,Math.ceil(info.triangles/4000));
      if(info.format==="binary"){
        const view=new DataView(buf),n=view.getUint32(80,true);
        if(buf.byteLength!==84+50*n||n!==info.triangles)throw Error("STL preview count mismatch");
        for(let i=0;i<n;i+=stride){
          const points=[0,1,2].map(j=>[0,1,2].map(k=>view.getFloat32(84+i*50+12+12*j+4*k,true)) as Vec);
          result.push(points as Tri);
        }
      }else{
        const content=new TextDecoder("ascii").decode(buf);
        const pattern=/^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)\s*$/gm;
        let points:Vec[]=[],i=0;
        for(const match of content.matchAll(pattern)){
          points.push([Number(match[1]),Number(match[2]),Number(match[3])]);
          if(points.length===3){if(i%stride===0)result.push(points as Tri);points=[];i++;}
        }
        if(i!==info.triangles||points.length)throw Error("STL preview count mismatch");
      }
      if(!result.length||result.some(t=>t.some(p=>p.some(x=>!Number.isFinite(x)))))throw Error("Invalid STL preview geometry");
      if(active)setTri(result);
    }).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;};
  },[file,info]);
  useEffect(()=>{
    const el=canvas.current,ctx=el?.getContext("2d");if(!el||!ctx||!tri.length)return;
    const pts=tri.flat(),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const p of pts)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);}
    const center=lo.map((x,i)=>(x+hi[i])/2);
    const scale=.76*Math.min(el.width,el.height)/Math.max(...hi.map((x,i)=>x-lo[i]));
    function project(p:Vec){const [x,y,z]=p.map((a,i)=>a-center[i]);
      const rx=x*Math.cos(yaw)-y*Math.sin(yaw),ry=x*Math.sin(yaw)+y*Math.cos(yaw);
      return [el!.width/2+rx*scale,el!.height/2-(z*Math.cos(pitch)-ry*Math.sin(pitch))*scale];}
    ctx.fillStyle="#0f172a";ctx.fillRect(0,0,el.width,el.height);
    ctx.strokeStyle="#67e8f9";ctx.lineWidth=.7;ctx.beginPath();
    for(const t of tri){const a=project(t[0]);ctx.moveTo(a[0],a[1]);for(const p of t.slice(1)){const v=project(p);ctx.lineTo(v[0],v[1]);}ctx.closePath();}
    ctx.stroke();
  },[tri,yaw,pitch]);
  return <div style={{marginTop:12}}>{error?<p role="alert">{error}</p>:<>
    <canvas ref={canvas} width={620} height={280} aria-label="Uploaded STL wireframe" style={{width:"100%",height:"auto"}}/>
    <p>Actual uploaded STL geometry · {tri.length} displayed / {info.triangles} source triangles · not mesh QA</p>
    <label>STL yaw<input type="range" min={-3.14} max={3.14} step=".1" value={yaw} onChange={e=>setYaw(+e.target.value)}/></label>
    <label>STL pitch<input type="range" min={-1.5} max={1.5} step=".1" value={pitch} onChange={e=>setPitch(+e.target.value)}/></label>
  </>}</div>;
}
