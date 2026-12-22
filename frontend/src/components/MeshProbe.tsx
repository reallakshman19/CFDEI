import {useEffect,useMemo,useRef,useState,type KeyboardEvent} from 'react';
import type {Method} from '../engineering/runner';
import {fieldRange,meshProbe,rasterIndex,type ResultMesh} from '../workspace/diagnosticVisual';
export function MeshProbe({mesh,method}:{mesh:ResultMesh;method:Method}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [position,setPosition]=useState({i:0,j:0});
 const i=Math.min(position.i,mesh.nx-1),j=Math.min(position.j,mesh.ny-1);
 const cell=meshProbe(mesh,i,j),range=useMemo(()=>fieldRange(mesh),[mesh]);
 const label=method==='ACOUSTIC2D'?'Normalized cell-averaged pressure mode (dimensionless; sign arbitrary)':'Speed magnitude (m/s)';
 const bound=useMemo(()=>Math.max(Math.abs(range.min??0),Math.abs(range.max??0),1e-20),[range]);
 useEffect(()=>{
  const ctx=canvas.current?.getContext('2d');if(!ctx)return;
  const w=ctx.canvas.width,h=ctx.canvas.height,bitmap=ctx.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const {i,j}=rasterIndex(mesh,x+.5,y+.5,w,h),k=j*mesh.nx+i,p=4*(y*w+x),v=mesh.field[k]/bound;
   const a=Math.min(1,Math.abs(v)),valid=mesh.active[k]&&Number.isFinite(v);
   // Distinct sign for normalized acoustic modes; for speed, darker-to-brighter.
   const rgb=!valid?[36,39,46]:method==='ACOUSTIC2D'?(v<0?[Math.round(243-162*a),Math.round(243-116*a),245]:[245,Math.round(243-146*a),Math.round(243-178*a)]):[Math.round(38+205*a),Math.round(86+110*a),Math.round(150-65*a)];
   bitmap.data[p]=rgb[0];bitmap.data[p+1]=rgb[1];bitmap.data[p+2]=rgb[2];bitmap.data[p+3]=255;
  }ctx.putImageData(bitmap,0,0);
 },[mesh,bound,method]);
 const choose=(a:number,b:number)=>setPosition({i:Math.max(0,Math.min(mesh.nx-1,a)),j:Math.max(0,Math.min(mesh.ny-1,b))});
 const keyboard=(e:KeyboardEvent<HTMLCanvasElement>)=>{const direction:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,-1],ArrowUp:[0,1]};if(direction[e.key]){e.preventDefault();choose(i+direction[e.key][0],j+direction[e.key][1]);}else if(e.key==='Home'||e.key==='End'){e.preventDefault();choose(e.key==='Home'?0:mesh.nx-1,e.key==='Home'?0:mesh.ny-1);}};
 return <section className="r153-mesh" aria-label="Current computed mesh probe" data-mesh-probe={method}>
  <h4>Current computed cell field · {mesh.nx} × {mesh.ny}</h4><p>{label}. Bounded raster, stretched to fit (not interpolated or to physical scale); exact values in probe and mesh CSV.</p>
  <div className="r153-raster"><canvas ref={canvas} width={512} height={192} tabIndex={0} aria-label="Computed numerical mesh field; use arrow keys to probe cells" onKeyDown={keyboard} onClick={e=>{const b=e.currentTarget.getBoundingClientRect(),p=rasterIndex(mesh,e.clientX-b.left,e.clientY-b.top,b.width,b.height);choose(p.i,p.j);e.currentTarget.focus();}}/><span aria-hidden="true" className="r153-crosshair" style={{left:(i+.5)/mesh.nx*100+'%',top:(mesh.ny-j-.5)/mesh.ny*100+'%'}}/></div>
  <p>Field range (active): {String(range.min??'not assessed')} to {String(range.max??'not assessed')}. Dark grey = solid or missing. {method==='ACOUSTIC2D'?'Blue negative / red positive.':'Blue low / gold high.'}</p>
  <div className="r153-probe-fields"><label>Cell i (zero based)<input type="number" aria-label="Probe cell i" min={0} max={mesh.nx-1} step={1} value={i} onChange={e=>{if(e.target.value!==''&&Number.isInteger(Number(e.target.value)))choose(Number(e.target.value),j);}}/></label><label>Cell j (zero based)<input type="number" aria-label="Probe cell j" min={0} max={mesh.ny-1} step={1} value={j} onChange={e=>{if(e.target.value!==''&&Number.isInteger(Number(e.target.value)))choose(i,Number(e.target.value));}}/></label></div>
  <output className="engineering-receipt" aria-live="polite" data-probe-i={i} data-probe-j={j} data-probe-active={cell.active} data-probe-x={cell.x_m} data-probe-y={cell.y_m} data-probe-value={cell.active?cell.field:undefined}>
  Cell ({i}, {j}) · x = {String(cell.x_m)} m · y = {String(cell.y_m)} m · {cell.active?'Active · '+label+': '+String(cell.field):'Solid · no physical field value (raw CSV retains stored value '+String(cell.field)+')'}
  </output>
 </section>;
}
