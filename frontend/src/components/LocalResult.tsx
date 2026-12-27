import {useEffect,useRef} from "react";
import {engineeringResultValue,frequencyBasis} from "../engineering/workbenchPresentation";
import type {EngineeringResult} from "../engineering/values";
import {MeshProbe} from "./MeshProbe";
import type {Method} from "../engineering/runner";
import {methodBasis,primaryResult,resultLabel,evidenceCategory,methodLimit} from "../engineering/guidedCase";
const countKey=(key:string)=>/^(nodes|edges|cells|steps|modes|dofs|elements|iterations|sweeps|node_count|element_count|dof_count)$|_(dofs|elements|iterations|sweeps|modes)$/.test(key);
function shownResult(k:string,x:number|string|null|undefined){if(typeof x==="number")return countKey(k)&&Number.isInteger(x)?String(x):x.toPrecision(8);if(x===null||x===undefined||x==="UNASSESSED")return "Not assessed";return typeof x==="string"&&/^[A-Z_]+$/.test(x)&&x.includes("_")?x.split("_").map((part,i)=><span key={i}>{i>0&&<>_<wbr/></>}{part}</span>):x}
export function LocalResult({result,method,hideMesh=false}:{result:EngineeringResult;method:Method;hideMesh?:boolean}){
 const primary=primaryResult[method].filter(key=>result.values[key]!==undefined);
 const ordered=[...primary,...Object.keys(result.values).filter(key=>!primary.includes(key))];
 return <>
  <h3>Calculated result</h3>
  <p><strong>{evidenceCategory[method]} · {methodBasis[method]}</strong>. {methodLimit[method]}{method==="AIV"?" For pipe LOF and D/t review, use Open flare network editor above.":""}</p>
  <div className="local-results">{ordered.map(k=>[k,result.values[k]] as const).map(([k,x])=><div key={k} className={primary.includes(k)?"case-primary":undefined}><span>{frequencyBasis(method,k)?frequencyBasis(method,k)+" (Hz)":resultLabel(k)}</span>{engineeringResultValue(k,x)&&<strong className="engineering-result-value" data-engineering-result={k}>{engineeringResultValue(k,x)}</strong>}<strong data-result={k} className={engineeringResultValue(k,x)?"canonical-result-value":undefined}>{shownResult(k,x)}</strong></div>)}</div>
  {method==="AIV"&&typeof result.values.source_pwl_db==="number"&&Number.isFinite(10**((result.values.source_pwl_db-120)/10))&&<p>Derived acoustic power (reference 1 pW): <strong data-acoustic-power-w>{(10**((result.values.source_pwl_db-120)/10)).toPrecision(7)} W</strong> · display conversion only; not structural response.</p>}
  {result.mesh&&!hideMesh&&<MeshProbe mesh={result.mesh} method={method}/>}
  {result.mesh&&hideMesh&&<p>Current computed mesh and exact cell probe are in the visual input workspace above.</p>}
  {result.series?.map(s=><ResultPlot key={s.label} s={s}/>)}
  <ul className="local-warnings">{result.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>
 </>;
}

function ResultPlot({s}:{s:NonNullable<EngineeringResult["series"]>[number]}){
 const plot=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
   const ctx=plot.current?.getContext("2d");if(!ctx||!s||!s.x.length)return;
   const W=ctx.canvas.width,H=ctx.canvas.height;
   let lo=0,hi=0;for(const y of s.y){lo=Math.min(lo,y);hi=Math.max(hi,y);}
   ctx.clearRect(0,0,W,H);ctx.strokeStyle="#475569";ctx.beginPath();ctx.moveTo(30,8);ctx.lineTo(30,H-25);ctx.lineTo(W-8,H-25);ctx.stroke();
   ctx.strokeStyle="#38bdf8";ctx.lineWidth=2;ctx.beginPath();
   const discrete=/^(Branch network modes|Acoustic eigenfrequencies)/.test(s.label);
   s.x.forEach((x,i)=>{const a=discrete?30+(i+.5)/s.x.length*(W-42):30+(x-s.x[0])/Math.max(s.x[s.x.length-1]-s.x[0],1e-20)*(W-42), b=8+(hi-s.y[i])/Math.max(hi-lo,1e-20)*(H-33);if(discrete){ctx.moveTo(a,H-25);ctx.lineTo(a,b)}else if(i)ctx.lineTo(a,b);else ctx.moveTo(a,b);});ctx.stroke();
   ctx.font="12px system-ui";ctx.fillStyle="#e2e8f0";ctx.fillText(hi.toPrecision(4),35,16);ctx.fillText(lo.toPrecision(4),35,H-29);
 },[s]);
 return <div><h4>{s.label}</h4><canvas ref={plot} width={720} height={230} aria-label={s.label} style={{width:"100%"}}/></div>;
}
