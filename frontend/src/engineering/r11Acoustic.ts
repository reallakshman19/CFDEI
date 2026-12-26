// Explicitly reviewed linear, lossless acoustic reach graph. No default-method changes.
// exp(+i omega t), peak pressure and volume flow; flows positive from edge start to end.
type C=[number,number];
type Edge=[string,string,string,number,number,number,number];
type Node={id:string;kind:string;impedance?:C;pressure?:C;QIn?:C};
export type AcousticInput={mode:'forced'|'modal';nodes:Node[];edges:Edge[];frequency_hz?:number;positive_modes?:number;phase:string;geometry_reviewed:boolean;boundary_reviewed:boolean;mean_flow_m_s:number;loss_model:string;property_basis:string;boundary_basis:string};
export const r11Scope='Reviewed zero-mean-flow, lossless linear plane-wave gas network; constant area and properties per reach; explicit ideal junctions and boundaries. No fitting equivalence, transverse cutoff validation, field excitation inference, fatigue, EI/API or plant qualification.';
export class AcousticRefusal extends Error {status:string;constructor(status:string,message:string){super(message);this.status=status;}}
function refuse(status:string,message:string):never{throw new AcousticRefusal(status,message);}
const invalid=(m:string)=>refuse('INVALID_INPUT',m),missing=(m:string)=>refuse('INPUT_MISSING',m),domain=(m:string)=>refuse('DOMAIN_INVALID',m),numeric=(m:string)=>refuse('NUMERICAL_INVALID',m);
const f=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const name=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=120;
const zero=():C=>[0,0],abs=(x:C)=>Math.hypot(...x),add=(a:C,b:C):C=>[a[0]+b[0],a[1]+b[1]],sub=(a:C,b:C):C=>[a[0]-b[0],a[1]-b[1]],mul=(a:C,b:C):C=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]],scale=(a:C,s:number):C=>[a[0]*s,a[1]*s],div=(a:C,b:C):C=>{const d=abs(b);return scale(mul(a,[b[0]/d,-b[1]/d]),1/d);},power=(p:C,q:C)=>0.5*(p[0]*q[0]+p[1]*q[1]);
function phasor(x:unknown,label:string):C {if(x===undefined||x===null||!Array.isArray(x)||x.length!==2||x.some(y=>y===null||y===undefined))return missing(label+' requires real and imaginary parts');if(!x.every(f))return invalid(label+' must be finite');return x as C;}
function validate(i:AcousticInput) {
 if(!i||!['forced','modal'].includes(i.mode))invalid('Select forced or modal');
 if(i.geometry_reviewed!==true||i.boundary_reviewed!==true||!name(i.property_basis)||!name(i.boundary_basis))missing('Reviewed geometry, properties and boundary provenance required');
 if(i.phase!=='gas'||i.mean_flow_m_s!==0||i.loss_model!=='none')domain('Only single-phase gas, zero mean flow and zero distributed loss are supported');
 if(!Array.isArray(i.nodes)||!Array.isArray(i.edges)||i.nodes.length<2||i.edges.length<1||i.nodes.length>40||i.edges.length>40)domain('Graph requires 2–40 nodes and 1–40 reviewed reaches');
 const ids=new Map<string,number>();i.nodes.forEach((n,j)=>{if(!n||!name(n.id)||ids.has(n.id))invalid('Distinct named nodes required');ids.set(n.id,j);});
 const seen=new Set<string>(),adj=i.nodes.map(()=>[] as number[]);
 i.edges.forEach(e=>{if(!Array.isArray(e)||e.length!==7||!name(e[0])||seen.has(e[0])||!ids.has(e[1])||!ids.has(e[2])||e[1]===e[2])invalid('Distinct named reaches must connect distinct known nodes');seen.add(e[0]);for(let j=3;j<=6;j++){if(e[j]===null||e[j]===undefined)missing('Reach L/A/rho/c are required');if(!f(e[j])||(e[j] as number)<=0)invalid('Positive finite L/A/rho/c required');}const a=ids.get(e[1])!,b=ids.get(e[2])!;adj[a].push(b);adj[b].push(a);});
 const visits=new Set([0]),todo=[0];while(todo.length){for(const v of adj[todo.pop()!])if(!visits.has(v)){visits.add(v);todo.push(v);}}if(visits.size!==i.nodes.length)domain('Disconnected acoustic graph');
 let source=false;
 i.nodes.forEach((n,j)=>{
 if(!['open','rigid','junction','impedance','prescribed_pressure'].includes(n.kind))domain('Unknown boundary');
 if(n.kind!=='junction'&&adj[j].length!==1)domain('Terminations require a degree-one node');
 if(n.kind==='junction'&&adj[j].length===1)domain('Unterminated leaf requires an explicit boundary');
 if(i.mode==='modal'&&!['open','rigid','junction'].includes(n.kind))domain('Conservative pressure modes only: open/rigid boundaries');
 if(n.kind==='impedance'){const z=phasor(n.impedance,'Impedance');if(z[0]<0||abs(z)===0)domain('Passive nonzero impedance required; use open for pressure release');}else if(n.impedance!==undefined)invalid('Conflicting impedance boundary');
 if(n.kind==='prescribed_pressure'){if(n.QIn!==undefined)invalid('Conflicting prescribed pressure and volume injection');source=abs(phasor(n.pressure,'Prescribed pressure'))>0||source;}else if(n.pressure!==undefined)invalid('Conflicting pressure boundary');
 if(n.QIn!==undefined){if(i.mode==='modal'||n.kind==='open')domain('Volume injection invalid for this boundary/mode');source=abs(phasor(n.QIn,'Volume source'))>0||source;}
 });
 if(i.mode==='forced'){if(!f(i.frequency_hz)||i.frequency_hz<=0)domain('Positive forced frequency required');if(!source)missing('At least one explicit nonzero phasor excitation is required');}
 else if(!Number.isInteger(i.positive_modes)||i.positive_modes!<1||i.positive_modes!>6)invalid('Request 1–6 positive modes');
 return ids;
}
function solve(A:C[][],B:C[]):{x:C[];pivotRatio:number}{
 const n=B.length;let max=0,min=Infinity;for(let j=0;j<n;j++){const norm=Math.max(...A[j].map(abs));if(!(norm>0))numeric('Empty equation');A[j]=A[j].map(v=>scale(v,1/norm));B[j]=scale(B[j],1/norm);}
 for(let k=0;k<n;k++){let p=k;for(let j=k+1;j<n;j++)if(abs(A[j][k])>abs(A[p][k]))p=j;const pivot=abs(A[p][k]);max=Math.max(max,pivot);min=Math.min(min,pivot);if(pivot<1e-10*Math.max(1,max))numeric('Singular or near-resonant lossless system; no forced result');[A[k],A[p]]=[A[p],A[k]];[B[k],B[p]]=[B[p],B[k]];for(let j=k+1;j<n;j++){const t=div(A[j][k],A[k][k]);for(let l=k+1;l<n;l++)A[j][l]=sub(A[j][l],mul(t,A[k][l]));B[j]=sub(B[j],mul(t,B[k]));}}
 const x=Array.from({length:n},zero);for(let k=n-1;k>=0;k--){let v=B[k];for(let j=k+1;j<n;j++)v=sub(v,mul(A[k][j],x[j]));x[k]=div(v,A[k][k]);if(!f(abs(x[k])))numeric('Nonfinite forced solution');}return{x,pivotRatio:min/max};
}
export function forced(i:AcousticInput){
 const ids=validate(i),N=i.nodes.length,E=i.edges.length,n=N+E*2;
 const A=Array.from({length:n},()=>Array.from({length:n},zero)),B=Array.from({length:n},zero),zref=i.edges[0][5]*i.edges[0][6]/i.edges[0][4];if(!f(zref)||zref<=0)numeric('Invalid characteristic impedance scaling');
 const stamp=(r:number,c:number,v:C)=>{A[r][c]=add(A[r][c],v);};
 i.nodes.forEach((node,j)=>{
 if(node.kind==='open'||node.kind==='prescribed_pressure'){stamp(j,j,[1,0]);B[j]=node.pressure??zero();}
 else {if(node.kind==='impedance')stamp(j,j,div([zref,0],node.impedance!));B[j]=scale(node.QIn??zero(),zref);}
 });
 const wave=i.edges.map((e,k)=>{const a=ids.get(e[1])!,b=ids.get(e[2])!,u=N+2*k,v=u+1,Z=e[5]*e[6]/e[4],ratio=Z/zref,theta=2*Math.PI*i.frequency_hz!*e[3]/e[6];if(!f(theta)||theta>1e4||!f(ratio)||ratio<1e-10||ratio>1e10)domain('Reach frequency or impedance contrast exceeds numerical scope');const ct=Math.cos(theta),st=Math.sin(theta);
 // Exact lossless transfer equations, no sin(kL) division.
 stamp(u,b,[1,0]);stamp(u,a,[-ct,0]);stamp(u,u,[0,ratio*st]);
 stamp(v,v,[1,0]);stamp(v,a,[0,st/ratio]);stamp(v,u,[-ct,0]);
 if(!['open','prescribed_pressure'].includes(i.nodes[a].kind))stamp(a,u,[1,0]);
 if(!['open','prescribed_pressure'].includes(i.nodes[b].kind))stamp(b,v,[-1,0]);
 return{a,b,u,v,Z,theta};});
 const {x,pivotRatio}=solve(A,B),out=i.nodes.map(zero);let maxEdge=0;
 const edges=Object.fromEntries(i.edges.map((e,k)=>{const w=wave[k],p=x[w.a],r=x[w.b],u=scale(x[w.u],1/zref),v=scale(x[w.v],1/zref);out[w.a]=add(out[w.a],u);out[w.b]=sub(out[w.b],v);const P=power(p,u),Q=power(r,v);maxEdge=Math.max(maxEdge,Math.abs(P-Q));return[e[0],{orientation:[e[1],e[2]],length_m:e[3],characteristic_Z_pa_s_per_m3:w.Z,p_from_pa:p,p_to_pa:r,U_from_m3_s:u,U_to_m3_s:v,real_power_into_from_W:P,real_power_leaving_to_W:Q,lossless_power_residual_W:P-Q,stations:[0,.25,.5,.75,1].map(t=>({station_m:t*e[3],pressure_pa:add(scale(p,Math.cos(w.theta*t)),mul([0,-w.Z*Math.sin(w.theta*t)],u)),volume_flow_m3_s:add(scale(u,Math.cos(w.theta*t)),mul([0,-Math.sin(w.theta*t)/w.Z],p))}))}];}));
 let Psource=0,Pload=0,maxNode=0;const nodes=Object.fromEntries(i.nodes.map((node,j)=>{const p=x[j],load=node.kind==='impedance'?div(p,node.impedance!):zero(),supply=['open','prescribed_pressure'].includes(node.kind)?add(out[j],load):node.QIn??zero(),r=sub(add(out[j],load),supply),P=power(p,supply),Q=power(p,load);Psource+=P;Pload+=Q;maxNode=Math.max(maxNode,abs(r));return[node.id,{kind:node.kind,pressure_pa:p,outward_pipe_flow_m3_s:out[j],load_flow_m3_s:load,injection_or_pressure_reaction_m3_s:supply,complex_balance_residual_m3_s:r,source_real_power_W:P,passive_load_real_power_W:Q}];}));
 const Pscale=Math.max(...x.slice(0,N).map(abs),...i.nodes.map(n=>abs(n.pressure??zero())),1e-30),Uscale=Math.max(...x.slice(N).map(q=>abs(q)/zref),...i.nodes.map(n=>abs(n.QIn??zero())),Pscale/zref),Wscale=.5*Pscale*Uscale;
 const normalized=[maxNode/Uscale,maxEdge/Wscale,Math.abs(Psource-Pload)/Wscale];if(normalized.some(v=>!f(v)||v>1e-6))numeric('Complex flow or real power balance not resolved');
 if(Object.values(edges).some(e=>e.stations.some(s=>!f(abs(s.pressure_pa))||!f(abs(s.volume_flow_m3_s)))))numeric('Nonfinite reach samples');
 return {scope:r11Scope,pivotRatio,nodes,edges,pressure_reference_pa:Pscale,volume_flow_reference_m3_s:Uscale,power_reference_W:Wscale,max_normalized_junction_flow_residual:normalized[0],max_normalized_edge_power_residual:normalized[1],total_source_real_power_W:Psource,total_passive_load_real_power_W:Pload,normalized_global_real_power_residual:normalized[2]};
}
function jacobi(M:Float64Array,n:number){
 const A=M.slice(),V=new Float64Array(n*n);for(let k=0;k<n;k++)V[k*n+k]=1;
 const largest=Math.max(...Array.from({length:n},(_,k)=>Math.abs(A[k*n+k])));if(!f(largest)||largest<=0)numeric('Invalid modal operator');
 let converged=false;
 for(let sweep=0;sweep<80;sweep++){let off=0;for(let p=0;p<n-1;p++)for(let q=p+1;q<n;q++){const g=A[p*n+q];off=Math.max(off,Math.abs(g));if(Math.abs(g)<=largest*1e-15)continue;
 const tau=(A[q*n+q]-A[p*n+p])/(2*g),t=(tau>=0?1:-1)/(Math.abs(tau)+Math.hypot(1,tau)),c=1/Math.hypot(1,t),s=t*c;
 A[p*n+p]-=t*g;A[q*n+q]+=t*g;A[p*n+q]=A[q*n+p]=0;
 for(let k=0;k<n;k++){if(k!==p&&k!==q){const ap=A[k*n+p],aq=A[k*n+q];A[k*n+p]=A[p*n+k]=c*ap-s*aq;A[k*n+q]=A[q*n+k]=s*ap+c*aq;}const vp=V[k*n+p],vq=V[k*n+q];V[k*n+p]=c*vp-s*vq;V[k*n+q]=s*vp+c*vq;}
 }if(off<=largest*1e-14){converged=true;break;}}
 if(!converged)numeric('Modal eigenvectors did not converge');
 return{values:Array.from({length:n},(_,j)=>({value:A[j*n+j],j})).sort((a,b)=>a.value-b.value),V,largest};
}
function meshModes(i:AcousticInput,ids:Map<string,number>,segments:number){
 let count=i.nodes.length;
 const paths=i.edges.map(e=>[ids.get(e[1])!,...Array.from({length:segments-1},()=>count++),ids.get(e[2])!]);
 const indices=Array.from({length:count},(_,j)=>j).filter(j=>j>=i.nodes.length||i.nodes[j].kind!=='open');
 const n=indices.length,free=new Map(indices.map((j,k)=>[j,k]));if(n>250||n<=i.positive_modes!)domain('Modal pressure DOF limit 250 or insufficient mesh');
 const K=new Float64Array(n*n),mass=new Float64Array(n);
 i.edges.forEach((e,j)=>{const h=e[3]/segments,ke=e[4]/(e[5]*h),me=e[4]*h/(2*e[5]*e[6]**2);for(let k=0;k<segments;k++){const a=free.get(paths[j][k]),b=free.get(paths[j][k+1]);if(a!==undefined){K[a*n+a]+=ke;mass[a]+=me;}if(b!==undefined){K[b*n+b]+=ke;mass[b]+=me;}if(a!==undefined&&b!==undefined){K[a*n+b]-=ke;K[b*n+a]-=ke;}}});
 if(Array.from(mass).some(v=>!f(v)||v<=0))numeric('Invalid modal mass');
 // P1 acoustic pressure FE with diagonal element-lumped mass, assembled across junctions.
 // Symmetric generalized operator D^-1/2 K D^-1/2.
 const D=mass.map(v=>1/Math.sqrt(v)),M=K.map((v,k)=>v*D[Math.floor(k/n)]*D[k%n]),{values,V,largest}=jacobi(M,n);
 const nulls=values.filter(v=>Math.abs(v.value)<=largest*1e-10);if(values.some(v=>v.value< -largest*1e-10)||nulls.length!==Number(i.nodes.every(n=>n.kind!=='open')))numeric('Unexpected modal nullspace or negative stiffness');
 const positive=values.filter(v=>v.value>largest*1e-10),modes=positive.slice(0,i.positive_modes);if(positive.length>modes.length&&Math.abs(positive[modes.length].value-modes[modes.length-1].value)/positive[modes.length].value<1e-5)domain("Requested mode count truncates a repeated eigenspace; increase count");const vectors=modes.map(m=>Array.from({length:n},(_,k)=>V[k*n+m.j]));if(modes.length!==i.positive_modes)numeric('Incomplete positive modes');
 const residuals=modes.map((m,j)=>{const v=vectors[j],Kv=v.map((_x,k)=>v.reduce((s,u,l)=>s+M[k*n+l]*u,0));return Math.hypot(...Kv.map((x,k)=>x-m.value*v[k]))/(Math.hypot(...Kv)+m.value*Math.hypot(...v));});
 let orth=0,diag=0;vectors.forEach((a,j)=>vectors.forEach((b,k)=>{const dot=a.reduce((s,v,l)=>s+v*b[l],0);if(j===k)diag=Math.max(diag,Math.abs(dot-1));else orth=Math.max(orth,Math.abs(dot));}));if(Math.max(...residuals,orth,diag)>1e-6)numeric('Modal residual or mass orthogonality outside tolerance');
 const shapes=vectors.map((v,j)=>{const pressure=v.map((x,k)=>x*D[k]),peak=Math.max(...pressure.map(Math.abs));return{positive_mode_index:j+1,edge_pressure_normalized_samples:Object.fromEntries(i.edges.map((e,k)=>[e[0],{station_m:[0,.25,.5,.75,1].map(t=>t*e[3]),pressure:[0,.25,.5,.75,1].map(t=>{const m=free.get(paths[k][Math.round(t*segments)]);return m===undefined?0:pressure[m]/peak;})}]))};});
 // Common physical stations (17 per reach) and acoustic mass quadrature for tracking.
 const tracking=vectors.map(v=>i.edges.flatMap((e,k)=>Array.from({length:17},(_,j)=>{const m=free.get(paths[k][j*segments/16]);const w=e[4]*e[3]/(16*e[5]*e[6]**2)*(j===0||j===16?.5:1);return m===undefined?0:v[m]*D[m]*Math.sqrt(w);})));
 return {segments_per_reach:segments,free_pressure_dofs:n,zero_mode_count:nulls.length,positive_frequencies_hz:modes.map(v=>Math.sqrt(v.value)/(2*Math.PI)),mode_scaled_residuals:residuals,max_mass_orthogonality_off_diagonal:orth,max_mass_normalization_error:diag,normalized_pressure_shape_samples:shapes,tracking};
}
function trackModes(coarse:ReturnType<typeof meshModes>,fine:ReturnType<typeof meshModes>){
 const dot=(a:number[],b:number[])=>a.reduce((sum,v,k)=>sum+v*b[k],0);
 function basis(vectors:number[][]){const q:number[][]=[];for(const original of vectors){let v=original.slice();for(const b of q){const d=dot(v,b);v=v.map((x,k)=>x-d*b[k]);}const norm=Math.hypot(...v);if(!f(norm)||norm<1e-10)numeric('Mode sample basis rank loss');q.push(v.map(x=>x/norm));}return q;}
 const a=coarse.positive_frequencies_hz,b=fine.positive_frequencies_hz,repeated=(x:number[],k:number)=>Math.abs(x[k+1]-x[k])/x[k+1]<1e-5;
 const groups:{indices:number[];min_subspace_mac_lower_bound:number}[]=[];
 for(let start=0;start<a.length;){let end=start+1;while(end<a.length){const m=repeated(a,end-1),n=repeated(b,end-1);if(m!==n)numeric('Repeated mode cluster changes across meshes');if(!m)break;end++;}
 const Q=basis(coarse.tracking.slice(start,end)),P=basis(fine.tracking.slice(start,end));
 // Projection residual Frobenius² bounds the largest eigenvalue of the
 // residual Gram matrix. Thus 1−residual² is a conservative lower bound
 // on the minimum squared canonical correlation (subspace MAC).
 let error=0;for(const q of Q){let r=q.slice();for(const p of P){const d=dot(q,p);r=r.map((x,k)=>x-d*p[k]);}error+=dot(r,r);}
 const mac=Math.max(0,1-error);if(!f(mac)||mac<.99)numeric('Pressure mode/subspace tracking below 0.99');
 groups.push({indices:Array.from({length:end-start},(_,k)=>start+k+1),min_subspace_mac_lower_bound:mac});start=end;}
 return groups;
}
export function modal(i:AcousticInput){
 const ids=validate(i);if(i.edges.length>3)domain('Modal diagnostic limited to three reaches and 250 pressure DOF');
 const raw=[32,64].map(n=>meshModes(i,ids,n)),a=raw[0].positive_frequencies_hz,b=raw[1].positive_frequencies_hz;
 const change=Math.max(...a.map((x,j)=>Math.abs(x-b[j])/b[j]));if(!f(change)||change>0.01)numeric('Modal refinement change exceeds 1%; no converged result');
 const tracking=trackModes(raw[0],raw[1]);
 const levels=raw.map(({tracking:_tracking,...level})=>level);
 return{scope:r11Scope,method:'P1 pressure finite elements, lumped acoustic mass; 32/64 elements per reach',last_mesh_frequency_change_relative:change,cross_mesh_pressure_mode_tracking:tracking,levels};
}
export function reviewedAcoustic(i:AcousticInput){try{return {status:'COMPUTED',engineering_result:i.mode==='forced'?forced(i):modal(i)} as const;}catch(e){return {status:e instanceof AcousticRefusal?e.status:'INVALID_INPUT',reason:e instanceof Error?e.message:String(e),engineering_result:null} as const;}}
