// R23 opt-in bounded planar EB tree diagnostic, no legacy solver/default changes.
// Tree block elimination gives linear storage and factor/solve complexity; no arbitrary loops/3D.
import {bindingSha256,canonicalBinding} from '../../workspace/sourceBindingDigest.ts';
export const TREE_TIERS=[1000,5000,10000] as const;
export const TREE_FIXTURE=Object.freeze({schema:'CFDEI-R23-planar-tree-fixture/1',odM:.1683,wallM:.00711,youngPa:200e9,metalDensity:7850,fluidDensity:998,groundSpringN_M:1e8});
type Node={x:number;y:number;fixed:[boolean,boolean,boolean];parent:number;springX:number};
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
const norm=(a:Buffer)=>Math.sqrt(dot(a,a));
function componentNorm(a:Buffer,j:number){let sum=0;for(let i=j;i<a.length;i+=3)sum+=a[i]*a[i];return Math.sqrt(sum)}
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
function assembly(model:FrameModel,alloc:(n:number)=>Buffer){
 const {nodes,A,I,E,mu}=model;if(nodes.length<2||nodes.length>5000||![A,I,E,mu].every(positive))fail('Bounded positive planar tree properties required');
 const K={diag:alloc(nodes.length*9),off:alloc(nodes.length*9)},M={diag:alloc(nodes.length*9),off:alloc(nodes.length*9)};
 const k=alloc(36),m=alloc(36),T=alloc(36),tmp=alloc(36);
 let lengthM=0,springs=0,free=0;
 const place=(target:Buffer,idx:number[],v:number[],scale:number)=>{for(let a=0;a<idx.length;a++)for(let b=0;b<idx.length;b++)target[idx[a]*6+idx[b]]=v[a*idx.length+b]*scale};
 const transform=(local:Buffer,blocks:Blocks,p:number,i:number)=>{
  // T^T local T, where T maps global nodal DOFs into local frame axes.
  tmp.fill(0);for(let a=0;a<6;a++)for(let b=0;b<6;b++)for(let c=0;c<6;c++)tmp[a*6+b]+=local[a*6+c]*T[c*6+b];
  for(let a=0;a<6;a++)for(let b=0;b<6;b++){let v=0;for(let c=0;c<6;c++)v+=T[c*6+a]*tmp[c*6+b];if(a<3&&b<3)blocks.diag[9*p+a*3+b]+=v;else if(a>=3&&b>=3)blocks.diag[9*i+(a-3)*3+b-3]+=v;else if(a>=3)blocks.off[9*i+(a-3)*3+b]+=v;}
 };
 for(let i=0;i<nodes.length;i++){
  const node=nodes[i];if(![node.x,node.y,node.springX].every(Number.isFinite)||node.springX<0||node.fixed.length!==3||node.fixed.some(x=>typeof x!=='boolean'))fail('Invalid explicit node/support');
  free+=node.fixed.filter(v=>!v).length;if(node.springX>0)springs++;
  if(i===0){if(node.parent!==-1)fail('Tree requires one root');continue}const p=node.parent;if(!Number.isInteger(p)||p<0||p>=i)fail('Tree topology must be connected, acyclic, parent before child; no general loop solver');
  const dx=node.x-nodes[p].x,dy=node.y-nodes[p].y,L=Math.hypot(dx,dy);if(!positive(L)||L<.001||L>1000)fail('Member length outside bound');lengthM+=L;
  const c=dx/L,s=dy/L;T.fill(0);for(const j of [0,3]){T[j*6+j]=c;T[j*6+j+1]=s;T[(j+1)*6+j]=-s;T[(j+1)*6+j+1]=c;T[(j+2)*6+j+2]=1}
  k.fill(0);m.fill(0);
  place(k,[0,3],[1,-1,-1,1],E*A/L);
  place(k,[1,2,4,5],[12,6*L,-12,6*L,6*L,4*L*L,-6*L,2*L*L,-12,-6*L,12,-6*L,6*L,2*L*L,-6*L,4*L*L],E*I/L**3);
  place(m,[0,3],[2,1,1,2],mu*L/6);
  place(m,[1,2,4,5],[156,22*L,54,-13*L,22*L,4*L*L,13*L,-3*L*L,54,13*L,156,-22*L,-13*L,-3*L*L,-22*L,4*L*L],mu*L/420);
  transform(k,K,p,i);transform(m,M,p,i);
 }
 return {K,M,lengthM,springs,free};
}
function factor(K:Blocks,nodes:Node[],alloc:(n:number)=>Buffer){
 const diag=alloc(K.diag.length),off=alloc(K.off.length),inv=alloc(K.diag.length),w=alloc(9);diag.set(K.diag);off.set(K.off);
 for(let i=0;i<nodes.length;i++){const node=nodes[i];diag[i*9]+=node.springX;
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
export function solveSparseTreeFrame(input:TreeInput){
 const started=performance.now(),model=buildSparseTreeFixture(input),{nodes}=model,dim=nodes.length*3;
 let allocatedBytes=0;const alloc=(n:number)=>{const a=new Float64Array(n);allocatedBytes+=a.byteLength;return a};
 const {K,M,lengthM,springs,free}=assembly(model,alloc),{solve,freeIds,freeConnected}=factor(K,nodes,alloc);
 if(free!==input.freeDof)fail('Exact tier DOF count mismatch');
 const f=alloc(dim),u=alloc(dim),ku=alloc(dim),reaction=alloc(dim),res=alloc(dim);
 for(let i=0;i<nodes.length;i++){const vals=[(i%7-3)*100,-(i%5+1)*200,(i%3-1)*25];for(let j=0;j<3;j++)if(!nodes[i].fixed[j])f[3*i+j]=vals[j]}
 const applyK=(x:Buffer,y:Buffer,masked=true)=>{matvec(K,nodes,x,y);for(let i=0;i<nodes.length;i++)y[3*i]+=nodes[i].springX*x[3*i];if(masked)mask(nodes,y)};
 const applyM=(x:Buffer,y:Buffer)=>{matvec(M,nodes,x,y);mask(nodes,y)};
 solve(f,u);applyK(u,ku,false);
 for(let i=0;i<dim;i++){res[i]=nodes[Math.floor(i/3)].fixed[i%3]?0:ku[i]-f[i];reaction[i]=nodes[Math.floor(i/3)].fixed[i%3]?ku[i]-f[i]:i%3===0?-nodes[Math.floor(i/3)].springX*u[i]:0}
 const staticResidual=norm(res)/Math.max(norm(f),1e-30),staticResidualByComponent=[0,1,2].map(j=>componentNorm(res,j)/Math.max(componentNorm(f,j),1e-30)),F=sums(nodes,f),R=sums(nodes,reaction),globalEquilibrium=F.signed.map((v,j)=>Math.abs(v+R.signed[j])/Math.max(F.abs[j]+R.abs[j],1));
 if(staticResidual>1e-9||staticResidualByComponent.some(v=>v>1e-9)||globalEquilibrium.some(v=>v>1e-9))fail('Static residual or signed global equilibrium gate failed');
 const staticProbes=[...new Set([0,1,2,3,4,5,Math.floor(freeIds.length/2),freeIds.length-1].map(i=>freeIds[i]))].sort((a,b)=>a-b).map(globalDof=>({globalDof,displacement:u[globalDof]}));
 const x=alloc(dim),y=alloc(dim),mx=alloc(dim),kx=alloc(dim),my=alloc(dim);
 // Supplemental actual coupled response control: unit +X at first trunk junction,
 // read next junction's +X displacement after the same global tree solve.
 // Not a frozen frequency-reference gate; proves nonzero cross-module transfer.
 x.fill(0);x[3]=1;solve(x,y);
 const crossModuleProbe={sourceGlobalDof:3,targetGlobalDof:15,sourceDisplacementM:y[3],targetDisplacementM:y[15],ratio:y[15]/y[3]};
 if(!positive(crossModuleProbe.sourceDisplacementM)||!positive(crossModuleProbe.targetDisplacementM)||crossModuleProbe.ratio<1e-3)fail('Connected frame failed adjacent module influence control');
 const vectors:Buffer[]=[],massVectors:Buffer[]=[],modes=[];
 for(let k=0;k<3;k++){
  x.fill(0);for(const i of freeIds)x[i]=Math.sin((i+1)*(.731+k*.287))+Math.cos((i+1)*(.413+k*.199));
  let lambda=0,residual=Infinity,its=0;
  for(its=1;its<=120;its++){
   applyM(x,mx);solve(mx,y);
   for(let pass=0;pass<2;pass++)for(let j=0;j<vectors.length;j++){const c=dot(y,massVectors[j]);for(let i=0;i<dim;i++)y[i]-=c*vectors[j][i]}
   applyM(y,my);const mass=dot(y,my);if(!positive(mass))fail('Modal mass lost positivity');
   const scale=1/Math.sqrt(mass);for(let i=0;i<dim;i++){x[i]=y[i]*scale;mx[i]=my[i]*scale}
   applyK(x,kx);lambda=dot(x,kx);if(!positive(lambda))fail('Nonpositive modal eigenvalue');
   for(let i=0;i<dim;i++)res[i]=kx[i]-lambda*mx[i];
   residual=norm(res)/Math.max(norm(kx)+lambda*norm(mx),1e-30);
   if(residual<2e-9&&[0,1,2].every(j=>componentNorm(res,j)/Math.max(componentNorm(kx,j)+lambda*componentNorm(mx,j),1e-30)<=1e-7))break;
  }
  if(its>120||residual>1e-7)fail('Sparse inverse iteration did not meet modal residual gate');
  const v=alloc(dim),mv=alloc(dim);v.set(x);mv.set(mx);vectors.push(v);massVectors.push(mv);
  const residualByComponent=[0,1,2].map(j=>componentNorm(res,j)/Math.max(componentNorm(kx,j)+lambda*componentNorm(mx,j),1e-30));
  if(residualByComponent.some(v=>v>1e-7))fail('Componentwise modal residual gate failed');
  modes.push({mode:k+1,frequencyHz:Math.sqrt(lambda)/(2*Math.PI),eigenvalue:lambda,normalizedKMRResidual:residual,normalizedKMRResidualByComponent:residualByComponent,iterations:its,modalMass:dot(v,mv)});
 }
 let orthogonality=0;for(let i=0;i<vectors.length;i++)for(let j=0;j<i;j++)orthogonality=Math.max(orthogonality,Math.abs(dot(vectors[i],massVectors[j])));
 if(orthogonality>1e-7||modes.some(m=>Math.abs(m.modalMass-1)>1e-7))fail('Modal mass orthogonality gate failed');
 const elapsedMs=performance.now()-started;if(allocatedBytes>32*1024*1024||elapsedMs>10000)fail('Predeclared sparse diagnostic resource envelope exceeded');
 return {schema:'CFDEI-R23-planar-tree-frame/1',status:'REVIEW_ONLY' as const,sourceDigest:treeDigest(input),fixture:TREE_FIXTURE,input,physicalNodes:nodes.length,elements:nodes.length-1,connectedGroups:1,freeDofStiffnessGraphConnected:freeConnected,freeDof:free,fixedDof:dim-free,axialGroundSpringCount:springs,section:{A:model.A,I:model.I,mu:model.mu},lengthM,totalMassKg:lengthM*model.mu,signedApplied:F.signed,signedReactions:R.signed,globalEquilibrium,staticResidual,staticResidualByComponent,maxAbsDisplacement:maxAbs(u),staticCompliance:dot(f,u),staticProbes,crossModuleProbe,modes,orthogonality,allocatedBytes,elapsedMs,limitations:['Actual connected planar synthetic frame tree; axial and Euler–Bernoulli bending, three DOFs/node, consistent translational/bending mass, explicit fixed support DOFs and bilateral axial ground springs. Free stiffness graph is connected; no independent duplicate submodel solves.','Block Schur elimination supports tree topology only. No general loops, 3D, curved flexibility, contact, friction, pressure, prestress, damping, shear, fatigue, or plant qualification.','Synthetic generated structural model is not an authored/imported CAD model, so authoring limits are unchanged. Fixed fixture only; opt-in review diagnostic, not solver default.','Reported typed-array allocations are cumulative explicit numeric buffers; JS object/graph overhead not included.']};
}
export type SparseTreeReceipt=ReturnType<typeof solveSparseTreeFrame>;
