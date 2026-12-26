// R23 bounded sparse ideal tree acoustic network. Explicit opt-in only.
// Complex peak pressure / volume flow exp(+iωt); no guessed fitting, source or fluid.
export type Complex=[number,number];
export type TreeEdge=[string,string,string,number,number,number,number];
export type TreeNode={id:string;kind:'junction'|'open'|'rigid'|'impedance'|'prescribed_pressure';impedance?:Complex;pressure?:Complex;QIn?:Complex};
export type TreeInput={mode:'forced_tree';phase:string;mean_flow_m_s:number;loss_model:string;property_basis:string;boundary_basis:string;geometry_reviewed:boolean;boundary_reviewed:boolean;frequency_hz:number;nodes:TreeNode[];edges:TreeEdge[]};
export const TREE_SCOPE='Bounded lossless single-phase gas plane-wave tree (2–10,000 explicitly reviewed nodes); no cyclic networks, mean flow, loss, fitting equivalence, transverse cutoff, field excitation, fatigue/LOF, EI/API, or plant qualification.';
export const TREE_NODE_CAP=10000;
type C=Complex;
const z=():C=>[0,0],abs=(a:C)=>Math.hypot(...a),add=(a:C,b:C):C=>[a[0]+b[0],a[1]+b[1]],sub=(a:C,b:C):C=>[a[0]-b[0],a[1]-b[1]],scale=(a:C,k:number):C=>[a[0]*k,a[1]*k],mul=(a:C,b:C):C=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]],div=(a:C,b:C):C=>{const n=abs(b);return scale(mul(a,[b[0]/n,-b[1]/n]),1/n);},realPower=(p:C,u:C)=>.5*(p[0]*u[0]+p[1]*u[1]);
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x),name=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=120;
type Status='INVALID_INPUT'|'INPUT_MISSING'|'DOMAIN_INVALID'|'NUMERICAL_INVALID';
class Refusal extends Error {status:Status;constructor(status:Status,reason:string){super(reason);this.status=status;}}
const fail=(status:Status,reason:string):never=>{throw new Refusal(status,reason);};
function pair(v:unknown,label:string):C{if(!Array.isArray(v)||v.length!==2||v.some(x=>x===undefined||x===null))return fail('INPUT_MISSING',label+' complex real/imaginary parts required');if(!v.every(finite))return fail('INVALID_INPUT',label+' must be finite');return v as C;}
const fixed=(n:TreeNode)=>n.kind==='open'||n.kind==='prescribed_pressure';
function calculate(i:TreeInput){
 if(!i||i.mode!=='forced_tree')fail('INVALID_INPUT','Explicit forced_tree mode required');
 if(i.geometry_reviewed!==true||i.boundary_reviewed!==true||!name(i.property_basis)||!name(i.boundary_basis))fail('INPUT_MISSING','Explicit geometry, property and boundary reviews/provenance required');
 if(i.phase!=='gas'||i.mean_flow_m_s!==0||i.loss_model!=='none'||!finite(i.frequency_hz)||i.frequency_hz<=0)fail('DOMAIN_INVALID','Only positive frequency lossless zero-mean-flow gas allowed');
 if(!Array.isArray(i.nodes)||!Array.isArray(i.edges)||i.nodes.length<2||i.nodes.length>TREE_NODE_CAP||i.edges.length!==i.nodes.length-1)fail('DOMAIN_INVALID','Tree requires 2–10,000 nodes and exactly N−1 edges');
 const N=i.nodes.length,ids=new Map<string,number>(),edgeIds=new Set<string>(),adj=Array.from({length:N},()=>[] as {node:number;edge:number}[]);
 i.nodes.forEach((n,j)=>{if(!n||!name(n.id)||ids.has(n.id))fail('INVALID_INPUT','Distinct named nodes required');ids.set(n.id,j);});
 const Zref=i.edges[0]?.[5]*i.edges[0]?.[6]/i.edges[0]?.[4];
 const reaches=i.edges.map((e,j)=>{if(!Array.isArray(e)||e.length!==7||!name(e[0])||edgeIds.has(e[0])||!ids.has(e[1])||!ids.has(e[2])||e[1]===e[2])fail('INVALID_INPUT','Distinct named reaches require distinct known endpoints');edgeIds.add(e[0]);
 for(let k=3;k<7;k++){if(e[k]===undefined||e[k]===null)fail('INPUT_MISSING','Reach L/A/rho/c required');if(!finite(e[k])||Number(e[k])<=0)fail('INVALID_INPUT','Reach L/A/rho/c must be positive finite');}
 const a=ids.get(e[1])!,b=ids.get(e[2])!,Z=e[5]*e[6]/e[4],r=Z/Zref,theta=2*Math.PI*i.frequency_hz*e[3]/e[6];if(!finite(Zref)||Zref<=0||!finite(r)||r<1e-10||r>1e10||!finite(theta)||theta>1e4)fail('DOMAIN_INVALID','Reach impedance contrast or frequency exceeds numerical scope');adj[a].push({node:b,edge:j});adj[b].push({node:a,edge:j});return{a,b,r,Z,ct:Math.cos(theta),st:Math.sin(theta),theta};});
 let nonzero=false;
 const loadY=i.nodes.map((n,j)=>{if(!['junction','open','rigid','impedance','prescribed_pressure'].includes(n.kind))fail('DOMAIN_INVALID','Unknown terminal/junction condition');if(n.kind!=='junction'&&adj[j].length!==1)fail('DOMAIN_INVALID','Explicit termination requires degree-one node');if(n.kind==='junction'&&adj[j].length<2)fail('DOMAIN_INVALID','Every leaf requires explicit termination');
 if(n.kind==='prescribed_pressure'){if(n.QIn!==undefined)fail('INVALID_INPUT','Conflicting pressure and volume source');nonzero=abs(pair(n.pressure,'Prescribed pressure'))>0||nonzero;}else if(n.pressure!==undefined)fail('INVALID_INPUT','Conflicting pressure boundary');
 if(n.QIn!==undefined){if(n.kind==='open')fail('DOMAIN_INVALID','Volume source conflicts with pressure release');nonzero=abs(pair(n.QIn,'Volume source'))>0||nonzero;}
 if(n.kind==='impedance'){const a=pair(n.impedance,'Impedance');if(a[0]<0||abs(a)===0)fail('DOMAIN_INVALID','Passive nonzero impedance required');return div([Zref,0],a);}if(n.impedance!==undefined)fail('INVALID_INPUT','Conflicting impedance boundary');return z();});
 if(!nonzero)fail('INPUT_MISSING','At least one explicitly declared nonzero complex source required');
 const rootFixed=i.nodes.findIndex(n=>n.kind==='prescribed_pressure'),rootOpen=i.nodes.findIndex(n=>n.kind==='open'),root=rootFixed>=0?rootFixed:rootOpen>=0?rootOpen:0;
 const parent=new Int32Array(N).fill(-2),parentEdge=new Int32Array(N).fill(-1),order=[root];parent[root]=-1;
 for(let k=0;k<order.length;k++){const j=order[k];for(const a of adj[j]){if(a.edge===parentEdge[j])continue;if(parent[a.node]!==-2)fail('DOMAIN_INVALID','Acoustic loops or parallel reaches outside tree scope');parent[a.node]=j;parentEdge[a.node]=a.edge;order.push(a.node);}}
 if(order.length!==N)fail('DOMAIN_INVALID','Disconnected acoustic tree');
 const Y=loadY.map(a=>a.slice() as C),S=i.nodes.map(n=>scale(n.QIn??z(),Zref)),branchY=Array.from({length:N},z),branchS=Array.from({length:N},z),sumY=loadY.map(abs);let minPivot=1;
 // Each child subtree yields affine q_parent=branchY*p_parent−branchS.
 // Backward transfer with q=Zref*U. Use normalized pivot test, refusing
 // local ideal lossless poles (even when a global reformulation might solve).
 for(let k=N-1;k>0;k--){const j=order[k],p=parent[j],w=reaches[parentEdge[j]],n=i.nodes[j];let den:C,num:C,source:C,basis:number;
 if(fixed(n)){den=[0,w.r*w.st];num=[w.ct,0];source=n.pressure??z();basis=Math.max(1,w.r);}
 else{const coupled=mul([0,w.r*w.st],Y[j]);den=add([w.ct,0],coupled);num=add(scale(Y[j],w.ct),[0,w.st/w.r]);source=S[j];basis=Math.max(1,Math.abs(w.ct),abs(coupled));}
 const pivot=abs(den)/basis;minPivot=Math.min(minPivot,pivot);if(!finite(pivot)||pivot<1e-10)fail('NUMERICAL_INVALID','Singular/near-resonant local subtree transfer: no result');
 branchY[j]=div(num,den);branchS[j]=div(source,den);if(!finite(abs(branchY[j]))||!finite(abs(branchS[j])))fail('NUMERICAL_INVALID','Nonfinite subtree equivalent');
 Y[p]=add(Y[p],branchY[j]);S[p]=add(S[p],branchS[j]);sumY[p]+=abs(branchY[j]);}
 const pressure=Array.from({length:N},z),out=Array.from({length:N},z),maxFlow=Array(N).fill(0) as number[];
 const rn=i.nodes[root];if(fixed(rn))pressure[root]=rn.pressure??z();else {const pivot=abs(Y[root])/Math.max(sumY[root],1e-30);minPivot=Math.min(minPivot,pivot);if(!finite(pivot)||pivot<1e-10)fail('NUMERICAL_INVALID','Singular/near-resonant root acoustic impedance');pressure[root]=div(S[root],Y[root]);}
 let edgeResidual=0;const edges:[string,{orientation:[string,string];length_m:number;characteristic_Z_pa_s_per_m3:number;U_from_m3_s:C;U_to_m3_s:C;real_power_into_from_W:number;real_power_leaving_to_W:number}][]=[];
 for(let k=1;k<N;k++){const j=order[k],p=parent[j],e=i.edges[parentEdge[j]],w=reaches[parentEdge[j]],pp=pressure[p],qp=sub(mul(branchY[j],pp),branchS[j]);const pj=sub(scale(pp,w.ct),mul([0,w.r*w.st],qp)),qj=add(mul([0,-w.st/w.r],pp),scale(qp,w.ct));pressure[j]=pj;
 const up=scale(qp,1/Zref),uj=scale(qj,1/Zref);if(!finite(abs(pj))||!finite(abs(up))||!finite(abs(uj)))fail('NUMERICAL_INVALID','Nonfinite propagated pressure/flow');
 out[p]=add(out[p],up);out[j]=sub(out[j],uj);maxFlow[p]+=abs(up);maxFlow[j]+=abs(uj);
 const forward=w.a===p,u=forward?up:scale(uj,-1),v=forward?uj:scale(up,-1),pa=forward?pp:pj,pb=forward?pj:pp,P=realPower(pa,u),Q=realPower(pb,v);
 const scaleW=.5*Math.max(abs(pa),abs(pb))*Math.max(abs(u),abs(v));const err=Math.abs(P-Q)/Math.max(scaleW,1e-30);edgeResidual=Math.max(edgeResidual,err);
 edges.push([e[0],{orientation:[e[1],e[2]],length_m:e[3],characteristic_Z_pa_s_per_m3:w.Z,U_from_m3_s:u,U_to_m3_s:v,real_power_into_from_W:P,real_power_leaving_to_W:Q}]);}
 let nodeResidual=0,boundaryResidual=0,sourcePower=0,loadPower=0,powerBasis=0;
 const pmax=pressure.reduce((m,p)=>Math.max(m,abs(p)),0);
 const nodes=i.nodes.map((n,j)=>{const p=pressure[j],load=n.kind==='impedance'?div(p,n.impedance!):z(),supply=fixed(n)?add(out[j],load):n.QIn??z(),r=sub(add(out[j],load),supply);
 const characteristic=adj[j].reduce((sum,a)=>sum+abs(p)/reaches[a.edge].Z,0);const flowBasis=Math.max(maxFlow[j],abs(load),abs(supply),characteristic,pmax/Zref*1e-6,1e-30),local=abs(r)/flowBasis;nodeResidual=Math.max(nodeResidual,local);
 if(fixed(n))boundaryResidual=Math.max(boundaryResidual,abs(sub(p,n.pressure??z()))/Math.max(pmax,1e-30));
 const P=realPower(p,supply),Q=realPower(p,load);sourcePower+=P;loadPower+=Q;powerBasis+=Math.abs(P)+Math.abs(Q);
 return[n.id,{kind:n.kind,pressure_pa:p,outward_pipe_flow_m3_s:out[j],load_flow_m3_s:load,injection_or_pressure_reaction_m3_s:supply,source_real_power_W:P,passive_load_real_power_W:Q,complex_balance_residual_m3_s:r}] as const;});
 const global=Math.abs(sourcePower-loadPower)/Math.max(powerBasis,.5*pmax*pmax/Zref,1e-30);
 if([nodeResidual,boundaryResidual,edgeResidual,global,minPivot,pmax].some(x=>!finite(x))||Math.max(nodeResidual,boundaryResidual,edgeResidual,global)>1e-7)fail('NUMERICAL_INVALID','Signed flow, prescribed pressure or real power conservation failed');
 return{scope:TREE_SCOPE,method:'O(N) rooted tree affine acoustic transfer elimination; conservative local/root pole refusal',nodes:Object.fromEntries(nodes),edges:Object.fromEntries(edges),node_count:N,reach_count:N-1,branch_count:adj.filter(a=>a.length>2).length,min_normalized_pivot:minPivot,max_normalized_junction_flow_residual:nodeResidual,max_normalized_prescribed_pressure_residual:boundaryResidual,max_normalized_edge_power_residual:edgeResidual,total_source_real_power_W:sourcePower,total_passive_load_real_power_W:loadPower,normalized_global_real_power_residual:global};
}
export function reviewedAcousticTree(i:TreeInput){try{return{status:'COMPUTED',engineering_result:calculate(i)} as const;}catch(e){return{status:e instanceof Refusal?e.status:'INVALID_INPUT',reason:e instanceof Error?e.message:String(e),engineering_result:null} as const;}}
