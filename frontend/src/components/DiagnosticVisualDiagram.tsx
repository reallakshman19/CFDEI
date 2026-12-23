import {useMemo,type ReactNode} from 'react';
import type {DiagnosticMethod,DiagnosticPlan} from '../workspace/diagnosticVisual';
import {diagnosticPlan} from '../workspace/diagnosticVisual';
import type {FieldValues} from '../engineering/values';
const names=['stiff','medium_stiff','medium','flexible'];
const fmt=(v:number)=>Number(v.toPrecision(6)).toString();
type Props={method:DiagnosticMethod;values:FieldValues;hot:(key:string,x:number,y:number,label:string)=>ReactNode;areaHot:(key:string,shape:ReactNode,label:string)=>ReactNode};
export function DiagnosticVisualDiagram({method,values,hot,areaHot}:Props){
 const p=useMemo(()=>diagnosticPlan(method,values),[method,values]);
 if(method==='FIT_SUPPORT'){
  return <g data-diagnostic-diagram={method}>
   <rect x="67" y="86" width="386" height="32" className="r15-pipe"/><path d="M80 118l-20 25h40ZM440 118l-20 25h40Z" className="r15-node"/><path d="M80 71V57H440V71M80 102H440" className="r15-centerline"/>
   {areaHot('span_m',<rect x="80" y="51" width="360" height="12" fill="transparent" stroke="transparent"/>,'Edit exact unsupported span from dimension line')}
   {areaHot('od_mm',<rect x="67" y="86" width="386" height="32" fill="transparent" stroke="transparent"/>,'Edit actual pipe OD from section')}
   {hot('span_m',170,53,'Unsupported span')}{hot('od_mm',171,148,'Actual pipe OD')}
   <text x="260" y="27" textAnchor="middle" className="r15-axis">EI span criterion · no restraint engagement inferred</text>
   {p.kind==='support'&&(()=>{const max=Math.max(p.span,p.limits[2]*1.15),scale=(v:number)=>30+460*v/max;return <g>
    {[0,...p.limits].map((v,i)=><rect key={i} x={scale(v)} y="174" width={scale(i<3?p.limits[i]:max)-scale(v)} height="23" className={'r153-band r153-band-'+i}/>)}
    <text x="260" y="216" textAnchor="middle" className="r15-axis">Stiff · Medium stiff · Medium · Flexible</text>
    <path d={'M'+scale(p.span)+' 166V201'} className="r15-boundary-fixed"/><text x="260" y="239" textAnchor="middle" className="r15-axis">Entered span: {fmt(p.span)} m · {p.classification.replace('_',' ')}</text>
   </g>;})()}
   {p.kind!=='support'&&<text x="260" y="205" textAnchor="middle" className="r15-axis">Enter in-range OD and positive span to preview criterion</text>}
  </g>;
 }
 const d=p.kind==='domain'?p:null,x=66,y=63,w=392,h=111;
 const sx=(v:number)=>x+w*v/(d?.lx??1),sy=(v:number)=>y+h-h*v/(d?.ly??1);
 const nx=d?Math.min(12,d.nx):0,ny=d?Math.min(8,d.ny):0;
 return <g data-diagnostic-diagram={method}>
  <text x="260" y="26" className="r15-axis" textAnchor="middle">{method==='FLOW2D'?'Periodic x · no-slip y':method==='DFG2D'?'Fixed DFG ratios · velocity inlet / density outlet':'Pressure release x=0 · other walls rigid'}</text>
  <rect x={x} y={y} width={w} height={h} className="r15-pipe"/>
  {d&&Array.from({length:nx-1},(_,i)=><path key={'x'+i} d={'M'+(x+w*(i+1)/nx)+' '+y+'v'+h} className="r15-centerline"/>)}
  {d&&Array.from({length:ny-1},(_,j)=><path key={'y'+j} d={'M'+x+' '+(y+h*(j+1)/ny)+'h'+w} className="r15-centerline"/>)}
  {d&&method==='ACOUSTIC2D'&&Array.from({length:nx*ny},(_,k)=>{const i=k%nx,j=Math.floor(k/nx);return <path key={k} d={'M'+(x+w*i/nx)+' '+(y+h*(j+1)/ny)+'l'+w/nx+' '+(-h/ny)} className="r15-centerline"/>;})}
  <path d={'M'+x+' '+y+'h'+w+'M'+x+' '+(y+h)+'h'+w} className="r15-boundary-fixed"/>
  <path d={'M'+x+' '+y+'v'+h} className={method==='ACOUSTIC2D'?'r15-boundary-open':method==='FLOW2D'?'r15-boundary-unknown':'r15-flow'}/>
  <path d={'M'+(x+w)+' '+y+'v'+h} className={method==='ACOUSTIC2D'?'r15-boundary-fixed':method==='FLOW2D'?'r15-boundary-unknown':'r15-flow'}/>
  {d?.obstacle&&<ellipse cx={sx(d.obstacle.x)} cy={sy(d.obstacle.y)} rx={w*d.obstacle.r/d.lx} ry={h*d.obstacle.r/d.ly} className="r15-parent"><title>{method==='DFG2D'?'Fixed cylinder at (2D, 2D); not editable location':'Explicit entered cylinder; grid is schematic'}</title></ellipse>}
  {/* Dimension arrows are input affordances, separate from immutable physical boundary edges. */}
  {method!=='DFG2D'&&<>
   {areaHot('lx_m',<><rect x={x} y={y-11} width={w} height="12" fill="transparent" stroke="transparent"/><path d={`M${x} ${y-5}H${x+w}`} stroke="#78b4d5" strokeWidth="2" strokeDasharray="4 3" pointerEvents="none"/></>,'Edit exact domain width from dimension line')}
   {areaHot('ly_m',<><rect x={x+w+3} y={y} width="14" height={h} fill="transparent" stroke="transparent"/><path d={`M${x+w+10} ${y}V${y+h}`} stroke="#78b4d5" strokeWidth="2" strokeDasharray="4 3" pointerEvents="none"/></>,'Edit exact domain height from dimension line')}
  </>}
  {d?.obstacle&&areaHot(method==='DFG2D'?'diameter_m':'radius_m',<ellipse cx={sx(d.obstacle.x)} cy={sy(d.obstacle.y)} rx={Math.max(4,w*d.obstacle.r/d.lx)} ry={Math.max(4,h*d.obstacle.r/d.ly)} fill="transparent" stroke="#78b4d5" strokeWidth="2"/>,method==='DFG2D'?'Edit cylinder diameter (location fixed)':'Edit cylinder radius')}
  {d?.obstacle&&method==='FLOW2D'&&<>
   {areaHot('center_x_m',<circle cx={sx(d.obstacle.x)-10} cy={sy(d.obstacle.y)} r="4" fill="#fbbf24"/>,'Edit exact cylinder centre X')}
   {areaHot('center_y_m',<circle cx={sx(d.obstacle.x)} cy={sy(d.obstacle.y)-10} r="4" fill="#fbbf24"/>,'Edit exact cylinder centre Y')}
  </>}
  {method==='DFG2D'?<>{hot('diameter_m',75,51,'Cylinder diameter')}{hot('cells_per_diameter',267,51,'Cells / diameter')}{hot('reynolds',69,198,'Reynolds')}{hot('duration_s',267,198,'End time')}</>:<>{hot('lx_m',70,51,'Domain width')}{hot('ly_m',270,51,'Domain height')}{hot('nx',70,198,'X cells')}{hot('ny',270,198,'Y cells')}</>}
  {method==='FLOW2D'&&hot('geometry',71,229,'Geometry')}{method==='ACOUSTIC2D'&&hot('sound_m_s',71,229,'Sound speed')}{method==='DFG2D'&&hot('lattice_mean_velocity',71,229,'Lattice speed')}
  <text x="460" y="239" textAnchor="end" className="r15-axis">{d?'Grid illustrative · not exact cells':'Geometry / inputs incomplete'}</text>
 </g>;
}
export function DiagnosticPreview({method,values}:{method:DiagnosticMethod;values:FieldValues}){
 const p:DiagnosticPlan=useMemo(()=>diagnosticPlan(method,values),[method,values]);
 return <section className="r153-preview" aria-label="Model input preview" data-diagnostic-plan={p.kind} data-gate={p.kind==='invalid'||p.kind==='domain'&&p.error?'review':'ready'}>
  <h4>{method==='FIT_SUPPORT'?'Support criterion preview':'Configured model · preflight preview'}</h4>
  {p.kind==='invalid'?<p className="case-risk">{p.error}</p>:p.kind==='support'?<><p>Existing EI criterion preview: <strong>{p.classification.replace('_',' ')}</strong>. Not a calculated result or physical restraint review.</p>{p.od>219.1&&p.od<273&&['medium','flexible'].includes(p.classification)&&<p className="case-risk" role="status">Support classification is available, but EI FIT medium/flexible LOF is unassessed for OD &gt;219.1 and &lt;273 mm. Do not interpolate this correlation gap.</p>}<dl>{p.limits.map((v,i)=><div key={i}><dt>{names[i].replace('_',' ')} upper span (approx. m)</dt><dd>{fmt(v)}</dd></div>)}</dl></>:<>
  <p>{p.nx} × {p.ny} · domain {fmt(p.lx)} × {fmt(p.ly)} m · spacing {fmt(p.dx)} × {fmt(p.dy)} m</p>
  <dl>{p.metrics.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{String(value)}</dd></div>)}</dl>{p.error&&<p className="case-risk">{p.error}</p>}{method==='FLOW2D'&&<p>Viscous gate only; convection and convergence are checked during the actual run. Signed pressure gradient retained.</p>}{method==='DFG2D'&&<p>Domain is fixed by diameter/resolution; grid-rounded height shown. Explicit preview/reference controls remain below; workload is not wall time.</p>}{method==='ACOUSTIC2D'&&<p>Fixed boundary conditions. Mode shape is normalized, not acoustic pressure amplitude.</p>}
  </>}
  <p>Input preview only. Worker validation and calculated results remain authoritative.</p>
 </section>;
}
