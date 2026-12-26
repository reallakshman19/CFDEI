// R23 opt-in bounded planar EB tree diagnostic, no legacy solver/default changes.
// Tree block elimination gives linear storage and factor/solve complexity; no arbitrary loops/3D.
import {bindingSha256,canonicalBinding} from '../../workspace/sourceBindingDigest.ts';
export const TREE_TIERS=[1000,5000,10000] as const;
export const TREE_FIXTURE=Object.freeze({schema:'CFDEI-R23-planar-tree-fixture/1',odM:.1683,wallM:.00711,youngPa:200e9,metalDensity:7850,fluidDensity:998,groundSpringN_M:1e8});
type Triple=[number,number,number];
type MemberProperties={E:number;A:number;I:number;mu:number};
type Node={x:number;y:number;fixed:[boolean,boolean,boolean];parent:number;springX:number;springY?:number;springR?:number;member?:MemberProperties;load?:Triple;id?:string};
const springAt=(n:Node,j:number)=>j===0?n.springX:j===1?(n.springY??0):(n.springR??0);
export type TreeInput={freeDof:number;fixture:'R23-planar-branched-tree';reviewed:boolean};
type FrameModel={nodes:Node[];A:number;I:number;E:number;mu:number};
const fail=(s:string):never=>{throw Error(s)},positive=(x:number)=>Number.isFinite(x)&&x>0;
export const treeDigest=(input:TreeInput)=>bindingSha256(canonicalBinding({input,fixture:TREE_FIXTURE,method:'planar EB consistent mass + exact tree block Schur + inverse iteration/1'}));
export function buildSparseTreeFixture(input:TreeInput):FrameModel{
 if(input.fixture!=='R23-planar-branched-tree'||input.reviewed!==true)fail('Review the fixed synthetic planar tree fixture first');
 if(!TREE_TIERS.includes(input.freeDof as typeof TREE_TIERS[number]))fail('Only exact 1,000 / 5,000 / 10,000 free DOF fixtures; no truncation');
 const n=input.freeDof,nodes:Node[]=[{x:0,y:0,fixed:[true,true,true],parent:-1,springX:0}];
 let free=0,a=0,modules=0;
 const add=(x:number,y:number,parent:number,fixed:Node['fixed'],springX=0)=>{const id=nodes.length;nodes.push({x,y,parent,fixed,springX});free+=fixed.filter(v=>!v).length;return id};
 const freeNode=(x:number,y:number,parent:number)=>{const count=Math.min(3,n-free);return add(x,y,parent,[count<1,count<2,count<3])};
 while(free<n){
  const x=2*modules,j=freeNode(x+1,0,a);
  a=free<n?add(x+2,0,j,[false,true,true],TREE_FIXTURE.groundSpringN_M):add(x+2,0,j,[true,true,true]);
  if(free<n)freeNode(x+1,modules===0?8:1.15+(modules%7)*.04,j);
  if(free<n)freeNode(x+1.4,modules===0?-5:-1.05-(modules%5)*.05,j);
  modules++;
 }
 const b=TREE_FIXTURE.odM-2*TREE_FIXTURE.wallM,A=Math.PI*TREE_FIXTURE.wallM*(TREE_FIXTURE.odM-TREE_FIXTURE.wallM),I=Math.PI/64*(TREE_FIXTURE.odM**2-b**2)*(TREE_FIXTURE.odM**2+b**2),mu=A*TREE_FIXTURE.metalDensity+Math.PI*b*b/4*TREE_FIXTURE.fluidDensity;
 return {nodes,A,I,E:TREE_FIXTURE.youngPa,mu};
}
type Buffer=Float64Array;
const dot=(a:Buffer,b:Buffer)=>{let v=0;for(let i=0;i<a.length;i++)v+=a[i]*b[i];return v};
// A numerical report must never serialize NaN/Infinity as JSON null, nor
// turn an overflowing denominator into an apparently zero normalized residual.
const finite=(x:number,label:string)=>{if(!Number.isFinite(x))fail('Non-finite '+label+'; numerical domain exceeded');return x};
const finiteVector=(a:Buffer,label:string)=>{if(!a.every(Number.isFinite))fail('Non-finite '+label+'; numerical domain exceeded')};
const norm=(a:Buffer)=>finite(Math.sqrt(dot(a,a)),'vector norm');
const normalized=(numerator:number,denominator:number,floor:number)=>finite(numerator/Math.max(finite(denominator,'residual scale'),floor),'normalized residual');
function componentNorm(a:Buffer,j:number){let sum=0;for(let i=j;i<a.length;i+=3)sum+=a[i]*a[i];return finite(Math.sqrt(sum),'component norm')}
const maxAbs=(a:Buffer)=>{let m=0;for(let i=0;i<a.length;i++)m=Math.max(m,Math.abs(a[i]));return m};
type Blocks={diag:Buffer;off:Buffer};
function matvec(m:Blocks,nodes:Node[],x:Buffer,y:Buffer){
 y.fill(0);
 for(let i=0;i<nodes.length;i++){let o=9*i,v=3*i;for(let a=0;a<3;a++)for(let b=0;b<3;b++)y[v+a]+=m.diag[o+a*3+b]*x[v+b];
  if(i===0)continue;const p=3*nodes[i].parent;for(let a=0;a<3;a++)for(let b=0;b<3;b++){const z=m.off[o+a*3+b];y[v+a]+=z*x[p+b];y[p+b]+=z*x[v+a]}
 }
}
function mask(nodes:Node[],a:Buffer){for(let i=0;i<nodes.length;i++)for(let j=0;j<3;j++)if(nodes[i].fixed[j])a[3*i+j]=0}
function inv3(a:Buffer,o:number,b:Buffer){
 // Cholesky of symmetric positive definite pivot; no silent diagonal regularization.
 const scale=Math.max(Math.abs(a[o]),Math.abs(a[o+4]),Math.abs(a[o+8]));
 const p=a[o];if(!positive(p)||p<=scale*1e-14)fail('Unrestrained/ill-conditioned tree frame pivot');
 const l0=Math.sqrt(p),l10=a[o+3]/l0,l20=a[o+6]/l0,d1=a[o+4]-l10*l10;
 if(!positive(d1)||d1<=scale*1e-14)fail('Unrestrained/ill-conditioned tree frame pivot');
 const l1=Math.sqrt(d1),l21=(a[o+7]-l20*l10)/l1,d2=a[o+8]-l20*l20-l21*l21;
 if(!positive(d2)||d2<=scale*1e-14)fail('Unrestrained/ill-conditioned tree frame pivot');
 const l2=Math.sqrt(d2);
 for(let j=0;j<3;j++){const y0=(j===0?1:0)/l0,y1=((j===1?1:0)-l10*y0)/l1,y2=((j===2?1:0)-l20*y0-l21*y1)/l2;
  const x2=y2/l2,x1=(y1-l21*x2)/l1,x0=(y0-l10*x1-l20*x2)/l0;b[o+j]=x0;b[o+3+j]=x1;b[o+6+j]=x2}
}
function assembly(model:FrameModel,alloc:(n:number)=>Buffer,maxNodes=5000){
 const {nodes,A,I,E,mu}=model;if(nodes.length<2||nodes.length>maxNodes||![A,I,E,mu].every(positive))fail('Bounded positive planar tree properties required');
 const K={diag:alloc(nodes.length*9),off:alloc(nodes.length*9)},M={diag:alloc(nodes.length*9),off:alloc(nodes.length*9)};
 const k=alloc(36),m=alloc(36),T=alloc(36),tmp=alloc(36);
 let lengthM=0,totalMassKg=0,springs=0,free=0;
 const place=(target:Buffer,idx:number[],v:number[],scale:number)=>{for(let a=0;a<idx.length;a++)for(let b=0;b<idx.length;b++)target[idx[a]*6+idx[b]]=v[a*idx.length+b]*scale};
 const transform=(local:Buffer,blocks:Blocks,p:number,i:number)=>{
  // T^T local T, where T maps global nodal DOFs into local frame axes.
  tmp.fill(0);for(let a=0;a<6;a++)for(let b=0;b<6;b++)for(let c=0;c<6;c++)tmp[a*6+b]+=local[a*6+c]*T[c*6+b];
  for(let a=0;a<6;a++)for(let b=0;b<6;b++){let v=0;for(let c=0;c<6;c++)v+=T[c*6+a]*tmp[c*6+b];if(a<3&&b<3)blocks.diag[9*p+a*3+b]+=v;else if(a>=3&&b>=3)blocks.diag[9*i+(a-3)*3+b-3]+=v;else if(a>=3)blocks.off[9*i+(a-3)*3+b]+=v;}
 };
 for(let i=0;i<nodes.length;i++){
  const node=nodes[i];if(![node.x,node.y,node.springX,node.springY??0,node.springR??0].every(Number.isFinite)||[node.springX,node.springY??0,node.springR??0].some(k=>k<0)||node.fixed.length!==3||node.fixed.some(x=>typeof x!=='boolean'))fail('Invalid explicit node/support');
  free+=node.fixed.filter(v=>!v).length;if([0,1,2].some(j=>springAt(node,j)>0))springs++;
  if(i===0){if(node.parent!==-1)fail('Tree requires one root');continue}const p=node.parent;if(!Number.isInteger(p)||p<0||p>=i)fail('Tree topology must be connected, acyclic, parent before child; no general loop solver');
  const props=node.member??{E,A,I,mu};if(![props.E,props.A,props.I,props.mu].every(positive))fail('Explicit positive per-member properties required');const dx=node.x-nodes[p].x,dy=node.y-nodes[p].y,L=Math.hypot(dx,dy);if(!positive(L)||L<.001||L>1000)fail('Member length outside bound');lengthM+=L;totalMassKg+=L*props.mu;
  const c=dx/L,s=dy/L;T.fill(0);for(const j of [0,3]){T[j*6+j]=c;T[j*6+j+1]=s;T[(j+1)*6+j]=-s;T[(j+1)*6+j+1]=c;T[(j+2)*6+j+2]=1}
  k.fill(0);m.fill(0);
  place(k,[0,3],[1,-1,-1,1],props.E*props.A/L);
  place(k,[1,2,4,5],[12,6*L,-12,6*L,6*L,4*L*L,-6*L,2*L*L,-12,-6*L,12,-6*L,6*L,2*L*L,-6*L,4*L*L],props.E*props.I/L**3);
  place(m,[0,3],[2,1,1,2],props.mu*L/6);
  place(m,[1,2,4,5],[156,22*L,54,-13*L,22*L,4*L*L,13*L,-3*L*L,54,13*L,156,-22*L,-13*L,-3*L*L,-22*L,4*L*L],props.mu*L/420);
  transform(k,K,p,i);transform(m,M,p,i);
 }
 finite(lengthM,'total member length');finite(totalMassKg,'total mass');
 for(const [b,label] of [[K,'stiffness'],[M,'mass']] as const){finiteVector(b.diag,label+' diagonal');finiteVector(b.off,label+' coupling')}
 return {K,M,lengthM,totalMassKg,springs,free};
}
function factor(K:Blocks,nodes:Node[],alloc:(n:number)=>Buffer){
 const diag=alloc(K.diag.length),off=alloc(K.off.length),inv=alloc(K.diag.length),w=alloc(9);diag.set(K.diag);off.set(K.off);
 for(let i=0;i<nodes.length;i++){const node=nodes[i];for(let j=0;j<3;j++)diag[i*9+j*3+j]+=springAt(node,j);
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){
   if(node.fixed[a]||node.fixed[b])diag[i*9+a*3+b]=a===b&&node.fixed[a]?1:0;
   if(i&&(node.fixed[a]||nodes[node.parent].fixed[b]))off[i*9+a*3+b]=0;
  }
 }
 // Check that the reduced stiffness graph is genuinely connected before factorization.
 const adjacent=Array.from({length:nodes.length*3},()=>[] as number[]);
 const link=(a:number,b:number,v:number)=>{if(a!==b&&v!==0){adjacent[a].push(b);adjacent[b].push(a)}};
 for(let i=0;i<nodes.length;i++)for(let a=0;a<3;a++)for(let b=0;b<3;b++){link(i*3+a,i*3+b,diag[i*9+a*3+b]);if(i)link(i*3+a,nodes[i].parent*3+b,off[i*9+a*3+b])}
 const freeIds=nodes.flatMap((p,i)=>p.fixed.flatMap((f,j)=>f?[]:[i*3+j]));if(!freeIds.length)fail('No free frame DOF');
 const seen=new Set<number>(),todo=[freeIds[0]];while(todo.length){const i=todo.pop()!;if(seen.has(i))continue;seen.add(i);for(const j of adjacent[i])if(!seen.has(j))todo.push(j)}
 const freeConnected=freeIds.every(x=>seen.has(x));
 if(!freeConnected)fail('Reduced free-DOF stiffness graph disconnected; no independent-model scaling permitted');
 for(let i=nodes.length-1;i>=0;i--){const o=i*9;inv3(diag,o,inv);if(!i)continue;const p=nodes[i].parent*9;
  w.fill(0);for(let a=0;a<3;a++)for(let b=0;b<3;b++)for(let c=0;c<3;c++)w[a*3+b]+=inv[o+a*3+c]*off[o+c*3+b];
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){let v=0;for(let c=0;c<3;c++)v+=off[o+c*3+a]*w[c*3+b];diag[p+a*3+b]-=v}
 }
 const solve=(rhs:Buffer,x:Buffer)=>{
  x.set(rhs);for(let i=nodes.length-1;i>0;i--){const o=i*9,v=i*3,p=nodes[i].parent*3;
   const a=inv[o]*x[v]+inv[o+1]*x[v+1]+inv[o+2]*x[v+2],b=inv[o+3]*x[v]+inv[o+4]*x[v+1]+inv[o+5]*x[v+2],c=inv[o+6]*x[v]+inv[o+7]*x[v+1]+inv[o+8]*x[v+2];
   for(let j=0;j<3;j++)x[p+j]-=off[o+j]*a+off[o+3+j]*b+off[o+6+j]*c;
  }
  for(let i=0;i<nodes.length;i++){const o=i*9,v=i*3,p=nodes[i].parent*3;
   let a=x[v],b=x[v+1],c=x[v+2];if(i){a-=off[o]*x[p]+off[o+1]*x[p+1]+off[o+2]*x[p+2];b-=off[o+3]*x[p]+off[o+4]*x[p+1]+off[o+5]*x[p+2];c-=off[o+6]*x[p]+off[o+7]*x[p+1]+off[o+8]*x[p+2]}
   x[v]=inv[o]*a+inv[o+1]*b+inv[o+2]*c;x[v+1]=inv[o+3]*a+inv[o+4]*b+inv[o+5]*c;x[v+2]=inv[o+6]*a+inv[o+7]*b+inv[o+8]*c;
  }
 };
 return {solve,freeIds,freeConnected};
}
function sums(nodes:Node[],v:Buffer){
 let Fx=0,Fy=0,Mz=0,absFx=0,absFy=0,absMz=0;
 for(let i=0;i<nodes.length;i++){const x=v[3*i],y=v[3*i+1],m=v[3*i+2],p=nodes[i];Fx+=x;Fy+=y;Mz+=m+p.x*y-p.y*x;absFx+=Math.abs(x);absFy+=Math.abs(y);absMz+=Math.abs(m)+Math.abs(p.x*y)+Math.abs(p.y*x)}
 return {signed:[Fx,Fy,Mz],abs:[absFx,absFy,absMz]};
}
function solveFrameCore(model:FrameModel,options:{freeDof:number;maxNodes:number;maxIteration:number;maxWallMs:number;staticTolerance:number;equilibriumTolerance:number;modalStop:number;crossProbe:boolean;modeCount?:0|3}){
 const started=performance.now(),{nodes}=model,dim=nodes.length*3;
 let allocatedBytes=0;const alloc=(n:number)=>{const a=new Float64Array(n);allocatedBytes+=a.byteLength;return a};
 const {K,M,lengthM,totalMassKg,springs,free}=assembly(model,alloc,options.maxNodes),{solve,freeIds,freeConnected}=factor(K,nodes,alloc);
 if(free!==options.freeDof)fail('Exact tier DOF count mismatch');
 const f=alloc(dim),u=alloc(dim),ku=alloc(dim),reaction=alloc(dim),res=alloc(dim);
 for(let i=0;i<nodes.length;i++){const vals=nodes[i].load??[(i%7-3)*100,-(i%5+1)*200,(i%3-1)*25];for(let j=0;j<3;j++)if(!nodes[i].fixed[j])f[3*i+j]=vals[j]}
 const applyK=(x:Buffer,y:Buffer,masked=true)=>{matvec(K,nodes,x,y);for(let i=0;i<nodes.length;i++)for(let j=0;j<3;j++)y[3*i+j]+=springAt(nodes[i],j)*x[3*i+j];if(masked)mask(nodes,y)};
 const applyM=(x:Buffer,y:Buffer)=>{matvec(M,nodes,x,y);mask(nodes,y)};
 solve(f,u);finiteVector(u,'static displacement');applyK(u,ku,false);finiteVector(ku,'static internal forces');
 for(let i=0;i<dim;i++){res[i]=nodes[Math.floor(i/3)].fixed[i%3]?0:ku[i]-f[i];reaction[i]=nodes[Math.floor(i/3)].fixed[i%3]?ku[i]-f[i]:-springAt(nodes[Math.floor(i/3)],i%3)*u[i]}
 finiteVector(reaction,'static reactions');finiteVector(res,'static residual vector');
 const staticResidual=normalized(norm(res),norm(f),1e-30),staticResidualByComponent=[0,1,2].map(j=>normalized(componentNorm(res,j),componentNorm(f,j),1e-30)),F=sums(nodes,f),R=sums(nodes,reaction),globalEquilibrium=F.signed.map((v,j)=>normalized(Math.abs(v+R.signed[j]),F.abs[j]+R.abs[j],1));
 const staticCompliance=finite(dot(f,u),'static compliance');
 if(staticCompliance<0)fail('Negative static compliance');
 if(staticResidual>options.staticTolerance||staticResidualByComponent.some(v=>v>options.staticTolerance)||globalEquilibrium.some(v=>v>options.equilibriumTolerance))fail('Static residual or signed global equilibrium gate failed');
 const staticProbes=[...new Set([0,1,2,3,4,5,Math.floor(freeIds.length/2),freeIds.length-1].map(i=>freeIds[i]).filter(i=>i!==undefined))].sort((a,b)=>a-b).map(globalDof=>({globalDof,displacement:u[globalDof]}));
 const x=alloc(dim),y=alloc(dim),mx=alloc(dim),kx=alloc(dim),my=alloc(dim);
 // Supplemental actual coupled response control: unit +X at first trunk junction,
 // read next junction's +X displacement after the same global tree solve.
 // Not a frozen frequency-reference gate; proves nonzero cross-module transfer.
 let crossModuleProbe={sourceGlobalDof:3,targetGlobalDof:15,sourceDisplacementM:0,targetDisplacementM:0,ratio:0};
 if(options.crossProbe){x.fill(0);x[3]=1;solve(x,y);
 crossModuleProbe={sourceGlobalDof:3,targetGlobalDof:15,sourceDisplacementM:y[3],targetDisplacementM:y[15],ratio:y[15]/y[3]};
 if(!positive(crossModuleProbe.sourceDisplacementM)||!positive(crossModuleProbe.targetDisplacementM)||!positive(crossModuleProbe.ratio)||crossModuleProbe.ratio<1e-3)fail('Connected frame failed adjacent module influence control');}
 let vectors:Buffer[]=[],massVectors:Buffer[]=[],modes:{mode:number;frequencyHz:number;eigenvalue:number;normalizedKMRResidual:number;normalizedKMRResidualByComponent:number[];iterations:number;modalMass:number}[]=[];
 if(options.modeCount===3&&!options.crossProbe){
  // Block inverse-subspace iteration with explicit Rayleigh–Ritz of the tiny
  // projected matrix avoids sequential deflation error on close/clustered modes.
  const width=Math.min(8,free),V=Array.from({length:width},()=>alloc(dim)),MV=Array.from({length:width},()=>alloc(dim)),W=Array.from({length:width},()=>alloc(dim)),MW=Array.from({length:width},()=>alloc(dim)),H=alloc(width*width),Q=alloc(width*width);
  const orth=(v:Buffer[],mv:Buffer[])=>{
   for(let k=0;k<width;k++){
    applyM(v[k],mv[k]);
    for(let pass=0;pass<2;pass++)for(let j=0;j<k;j++){const c=dot(v[k],mv[j]);for(let i=0;i<dim;i++){v[k][i]-=c*v[j][i];mv[k][i]-=c*mv[j][i]}}
    const mass=dot(v[k],mv[k]);if(!positive(mass))fail('Subspace mass lost positivity');const a=1/Math.sqrt(mass);for(let i=0;i<dim;i++){v[k][i]*=a;mv[k][i]*=a}
   }
  };
  for(let k=0;k<width;k++)for(const i of freeIds)V[k][i]=Math.sin((i+1)*(.731+k*.287))+Math.cos((i+1)*(.413+k*.199));
  orth(V,MV);
  const ritz=()=>{
   Q.fill(0);for(let i=0;i<width;i++)Q[i*width+i]=1;
   for(let count=0;count<width*width*50;count++){
    let a=0,b=1,largest=0,scale=0;
    for(let i=0;i<width;i++){scale=Math.max(scale,Math.abs(H[i*width+i]));for(let j=i+1;j<width;j++){const z=Math.abs(H[i*width+j]);if(z>largest){largest=z;a=i;b=j}}}
    if(largest<=Math.max(scale,1)*1e-14)break;
    const aa=H[a*width+a],bb=H[b*width+b],ab=H[a*width+b],theta=.5*Math.atan2(2*ab,bb-aa),c=Math.cos(theta),s=Math.sin(theta);
    for(let j=0;j<width;j++)if(j!==a&&j!==b){const x=H[a*width+j],y=H[b*width+j];H[a*width+j]=H[j*width+a]=c*x-s*y;H[b*width+j]=H[j*width+b]=s*x+c*y}
    H[a*width+a]=c*c*aa-2*c*s*ab+s*s*bb;H[b*width+b]=s*s*aa+2*c*s*ab+c*c*bb;H[a*width+b]=H[b*width+a]=0;
    for(let j=0;j<width;j++){const x=Q[j*width+a],y=Q[j*width+b];Q[j*width+a]=c*x-s*y;Q[j*width+b]=s*x+c*y}
   }
   return Array.from({length:width},(_,i)=>i).sort((a,b)=>H[a*width+a]-H[b*width+b]);
  };
  let converged=false;
  for(let its=1;its<=options.maxIteration;its++){
   if(performance.now()-started>options.maxWallMs)fail('Predeclared sparse diagnostic wall-time gate exceeded during subspace iteration');
   for(let k=0;k<width;k++)solve(MV[k],W[k]);orth(W,MW);
   for(let k=0;k<width;k++){applyK(W[k],kx);for(let j=0;j<=k;j++)H[k*width+j]=H[j*width+k]=dot(W[j],kx)}
   const order=ritz();
   for(let k=0;k<width;k++){V[k].fill(0);MV[k].fill(0);for(let j=0;j<width;j++){const c=Q[j*width+order[k]];for(let i=0;i<dim;i++){V[k][i]+=c*W[j][i];MV[k][i]+=c*MW[j][i]}}}
   modes=[];converged=true;
   for(let k=0;k<3;k++){const v=V[k],mv=MV[k];applyK(v,kx);const modalMass=dot(v,mv),lambda=dot(v,kx)/modalMass;if(!positive(lambda))fail('Nonpositive Ritz eigenvalue');
    for(let i=0;i<dim;i++)res[i]=kx[i]-lambda*mv[i];
    const residual=normalized(norm(res),norm(kx)+lambda*norm(mv),1e-30),parts=[0,1,2].map(j=>normalized(componentNorm(res,j),componentNorm(kx,j)+lambda*componentNorm(mv,j),1e-30));
    modes.push({mode:k+1,frequencyHz:Math.sqrt(lambda)/(2*Math.PI),eigenvalue:lambda,normalizedKMRResidual:residual,normalizedKMRResidualByComponent:parts,iterations:its,modalMass});
    if(residual>=options.modalStop||parts.some(x=>x>1e-7))converged=false;
   }
   if(converged)break;
  }
  if(!converged)fail('Block inverse subspace did not meet frozen modal residual gates: '+JSON.stringify(modes.map(m=>({mode:m.mode,combined:m.normalizedKMRResidual,parts:m.normalizedKMRResidualByComponent,iterations:m.iterations}))));
  vectors=V.slice(0,3);massVectors=MV.slice(0,3);
 }else{

 for(let k=0;k<(options.modeCount??3);k++){
  x.fill(0);for(const i of freeIds)x[i]=Math.sin((i+1)*(.731+k*.287))+Math.cos((i+1)*(.413+k*.199));
  let lambda=0,residual=Infinity,its=0;
  for(its=1;its<=options.maxIteration;its++){
   applyM(x,mx);solve(mx,y);
   for(let pass=0;pass<2;pass++)for(let j=0;j<vectors.length;j++){const c=dot(y,massVectors[j]);for(let i=0;i<dim;i++)y[i]-=c*vectors[j][i]}
   applyM(y,my);const mass=dot(y,my);if(!positive(mass))fail('Modal mass lost positivity');
   const scale=1/Math.sqrt(mass);for(let i=0;i<dim;i++){x[i]=y[i]*scale;mx[i]=my[i]*scale}
   applyK(x,kx);lambda=dot(x,kx);if(!positive(lambda))fail('Nonpositive modal eigenvalue');
   for(let i=0;i<dim;i++)res[i]=kx[i]-lambda*mx[i];
   residual=normalized(norm(res),norm(kx)+lambda*norm(mx),1e-30);
   if(residual<options.modalStop&&[0,1,2].every(j=>normalized(componentNorm(res,j),componentNorm(kx,j)+lambda*componentNorm(mx,j),1e-30)<=1e-7))break;
  }
  if(its>options.maxIteration||residual>1e-7)fail('Sparse inverse iteration did not meet modal residual gate for mode '+(k+1)+' residual '+residual+' after '+(its-1)+' iterations');
  const v=alloc(dim),mv=alloc(dim);v.set(x);mv.set(mx);vectors.push(v);massVectors.push(mv);
  const residualByComponent=[0,1,2].map(j=>normalized(componentNorm(res,j),componentNorm(kx,j)+lambda*componentNorm(mx,j),1e-30));
  if(residualByComponent.some(v=>v>1e-7))fail('Componentwise modal residual gate failed');
  modes.push({mode:k+1,frequencyHz:Math.sqrt(lambda)/(2*Math.PI),eigenvalue:lambda,normalizedKMRResidual:residual,normalizedKMRResidualByComponent:residualByComponent,iterations:its,modalMass:dot(v,mv)});
 }

 }
 let orthogonality=0;for(let i=0;i<vectors.length;i++)for(let j=0;j<i;j++)orthogonality=Math.max(orthogonality,Math.abs(dot(vectors[i],massVectors[j])));
 if(!Number.isFinite(orthogonality)||orthogonality>1e-7||modes.some(m=>!Number.isFinite(m.modalMass)||Math.abs(m.modalMass-1)>1e-7))fail('Modal mass orthogonality gate failed');
 const elapsedMs=performance.now()-started;if(allocatedBytes>32*1024*1024||elapsedMs>options.maxWallMs)fail('Predeclared sparse diagnostic resource envelope exceeded');
 return {physicalNodes:nodes.length,elements:nodes.length-1,connectedGroups:1,freeDofStiffnessGraphConnected:freeConnected,freeDof:free,fixedDof:dim-free,groundSpringCount:springs,lengthM,totalMassKg,signedApplied:F.signed,signedReactions:R.signed,globalEquilibrium,staticResidual,staticResidualByComponent,maxAbsDisplacement:maxAbs(u),staticCompliance,staticProbes,crossModuleProbe,modes,orthogonality,allocatedBytes,elapsedMs,displacements:u,modeVectors:vectors};
}
export function solveSparseTreeFrame(input:TreeInput){
 const model=buildSparseTreeFixture(input),{displacements,modeVectors,...r}=solveFrameCore(model,{freeDof:input.freeDof,maxNodes:5000,maxIteration:120,maxWallMs:10000,staticTolerance:1e-9,equilibriumTolerance:1e-9,modalStop:2e-9,crossProbe:true});
 return {schema:'CFDEI-R23-planar-tree-frame/1',status:'REVIEW_ONLY' as const,sourceDigest:treeDigest(input),fixture:TREE_FIXTURE,input,...r,axialGroundSpringCount:r.groundSpringCount,section:{A:model.A,I:model.I,mu:model.mu},limitations:['Actual connected planar synthetic frame tree; axial and Euler–Bernoulli bending, three DOFs/node, consistent translational/bending mass, explicit fixed support DOFs and bilateral axial ground springs. Free stiffness graph is connected; no independent duplicate submodel solves.','Block Schur elimination supports tree topology only. No general loops, 3D, curved flexibility, contact, friction, pressure, prestress, damping, shear, fatigue, or plant qualification.','Synthetic generated structural model is not an authored/imported CAD model, so authoring limits are unchanged. Fixed fixture only; opt-in review diagnostic, not solver default.','Reported typed-array allocations are cumulative explicit numeric buffers; JS object/graph overhead not included.']};
}
export type SparseTreeReceipt=ReturnType<typeof solveSparseTreeFrame>;

export type ReviewedTreeNode={id:string;xM:number;yM:number;fixed:[boolean,boolean,boolean];springs:Triple;loads:Triple;supportBasis:string;loadBasis:string;sourceRows:string[]};
export type ReviewedTreeMember={id:string;from:string;to:string;E:number;A:number;I:number;mu:number;sourceComponentId:string;sourceSegmentId:string;basis:string;kind:'PIPE_AXIS'|'TEE_LEG'};
export type ReviewedPlanarTree={schema:'CFDEI-reviewed-source-planar-tree/1';caseId:string;sourceSha256:string;sourceRevision:number;topologySha256:string;reviewed:boolean;basis:string;authoredJoints:number;modeCount:0|3;nodes:ReviewedTreeNode[];members:ReviewedTreeMember[]};
const text=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=1000;
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const reviewedTreeDigest=(r:ReviewedPlanarTree)=>bindingSha256(canonicalBinding(r));
/** Generic tree assembly over explicit source-bound planar nodes/members. Source
 * adapter validates the geometry/review identity; no fitting/support inference here. */
export function solveReviewedPlanarTree(review:ReviewedPlanarTree,includeModeShapes=false){
 if(review.schema!=='CFDEI-reviewed-source-planar-tree/1'||review.reviewed!==true||!hash(review.sourceSha256)||!hash(review.topologySha256)||!Number.isSafeInteger(review.sourceRevision)||review.sourceRevision<0||!text(review.caseId)||!text(review.basis)||![0,3].includes(review.modeCount))fail('A separately reviewed complete source planar tree and explicit source digests required');
 const {nodes,members}=review;if(!Array.isArray(nodes)||nodes.length<2||nodes.length>12000||!Array.isArray(members)||members.length!==nodes.length-1||!Number.isSafeInteger(review.authoredJoints)||review.authoredJoints<2||review.authoredJoints>nodes.length)fail('Bounded complete planar tree requires one fewer member than working nodes; no silent subset');
 const by=new Map<string,ReviewedTreeNode>(),adj=new Map<string,{to:string;member:ReviewedTreeMember}[]>(),ids=new Set<string>();
 let freeDof=0;
 for(const n of nodes){
  if(!text(n.id)||by.has(n.id)||![n.xM,n.yM].every(Number.isFinite)||Math.abs(n.xM)>1e5||Math.abs(n.yM)>1e5||!Array.isArray(n.fixed)||n.fixed.length!==3||n.fixed.some(x=>typeof x!=='boolean')||!Array.isArray(n.springs)||n.springs.length!==3||n.springs.some(x=>!Number.isFinite(x)||x<0)||!Array.isArray(n.loads)||n.loads.length!==3||n.loads.some(x=>!Number.isFinite(x))||!text(n.supportBasis)||!text(n.loadBasis)||!Array.isArray(n.sourceRows)||n.sourceRows.some(x=>!text(x))||new Set(n.sourceRows).size!==n.sourceRows.length)fail('Explicit reviewed node, load and bilateral restraint properties required');
  if(n.fixed.some((v,i)=>v&&(n.springs[i]!==0||n.loads[i]!==0)))fail('Fixed DOF cannot also contain a spring or applied load in this bounded diagnostic');
  by.set(n.id,n);adj.set(n.id,[]);freeDof+=n.fixed.filter(x=>!x).length;
 }
 if(freeDof<3||freeDof>36000)fail('Free structural DOF outside reviewed sparse envelope');
 for(const m of members){
  if(!text(m.id)||ids.has(m.id)||!by.has(m.from)||!by.has(m.to)||m.from===m.to||![m.E,m.A,m.I,m.mu].every(positive)||!text(m.basis)||!text(m.sourceComponentId)||!text(m.sourceSegmentId)||!['PIPE_AXIS','TEE_LEG'].includes(m.kind))fail('Explicit unique member, section stiffness, line mass and source evidence required');
  ids.add(m.id);adj.get(m.from)!.push({to:m.to,member:m});adj.get(m.to)!.push({to:m.from,member:m});
 }
 const root=nodes.find(n=>n.fixed.every(Boolean))??nodes[0],ordered:Node[]=[],seen=new Map<string,number>(),queue:{id:string;parent:number;member?:MemberProperties}[]=[{id:root.id,parent:-1}];seen.set(root.id,0);
 for(let k=0;k<queue.length;k++){
  const q=queue[k],n=by.get(q.id)!;ordered.push({id:n.id,x:n.xM,y:n.yM,parent:q.parent,fixed:n.fixed,springX:n.springs[0],springY:n.springs[1],springR:n.springs[2],member:q.member,load:n.loads});
  for(const e of adj.get(q.id)!){if(seen.has(e.to)){if(seen.get(e.to)!==q.parent)fail('Cyclic/parallel source member tree refused');continue}seen.set(e.to,queue.length);queue.push({id:e.to,parent:k,member:e.member});}
 }
 if(ordered.length!==nodes.length)fail('Disconnected source frame refused');
 const model={nodes:ordered,A:members[0].A,I:members[0].I,E:members[0].E,mu:members[0].mu};
 const {displacements,crossModuleProbe,modeVectors,...r}=solveFrameCore(model,{freeDof,maxNodes:12000,maxIteration:240,maxWallMs:60000,staticTolerance:1e-8,equilibriumTolerance:1e-8,modalStop:5e-8,crossProbe:false,modeCount:review.modeCount});
 const reviewSha256=reviewedTreeDigest(review);
 const modeShapeEvidence=includeModeShapes&&modeVectors.length?{schema:'CFDEI-modal-vector-evidence/1' as const,normalization:'MASS_NORMALIZED' as const,dofs:['ux','uy','rz'] as const,sourceSha256:review.sourceSha256,reviewSha256,nodeIds:ordered.map(n=>n.id!),vectors:modeVectors.map(v=>Array.from(v)),signConvention:'Native solver sign; eigenvector sign is arbitrary. Mass metric MAC and repeated-mode subspace comparisons require an independent assembly.'}:null;
 return {schema:'CFDEI-reviewed-source-planar-tree-receipt/1',status:'REVIEW_ONLY' as const,caseId:review.caseId,basis:review.basis,sourceSha256:review.sourceSha256,sourceRevision:review.sourceRevision,topologySha256:review.topologySha256,reviewSha256,authoredJoints:review.authoredJoints,modeCount:review.modeCount,...r,...(includeModeShapes?{modeShapeEvidence}:{}),displacements:ordered.map((n,i)=>({nodeId:n.id!,xM:n.x,yM:n.y,uxM:displacements[3*i],uyM:displacements[3*i+1],rzRad:displacements[3*i+2]})),limitations:['Explicitly reviewed source-linked synthetic planar tree only; no cyclic, curved or 3D model, no unilateral contact or friction.','Every section, fitting equivalent stiffness/mass, bilateral support and force/moment was explicitly supplied; no assumed engineering or plant qualification.','Resource bytes are cumulative typed-array numeric allocations, not whole-process/browser memory.']};
}
