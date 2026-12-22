// Bounded local fluid-volume checks equivalent to the connected surface contract.
// Exact shared vertices, no guessed weld, no mesh/quality certificate.
type Vec=[number,number,number];type Tri={region:string;v:[Vec,Vec,Vec];n:Vec};
const sub=(a:Vec,b:Vec):Vec=>a.map((x,i)=>x-b[i]) as Vec;
const add=(a:Vec,b:Vec):Vec=>a.map((x,i)=>x+b[i]) as Vec;
const mul=(a:Vec,s:number):Vec=>a.map(x=>x*s) as Vec;
const dot=(a:Vec,b:Vec)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:Vec)=>Math.hypot(...a);
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const vec=(x:unknown):x is Vec=>Array.isArray(x)&&x.length===3&&x.every(finite);
const fail=(m:string):never=>{throw Error('Local STL: '+m);};
const maxBytes=20*1024**2,maxTri=50000;
export type LocalStl={format:'ascii'|'binary';triangles:number;solids:string[];centroid:Vec;bbox_min:Vec;bbox_max:Vec;faces:Tri[];scale:number;volume_m3:number};
export function inspectLocalStl(buffer:ArrayBuffer):LocalStl{
 const b=new Uint8Array(buffer);if(!b.length||b.length>maxBytes)fail('20 MiB limit');
 const v=new DataView(buffer),n=b.length>=84?v.getUint32(80,true):0,format=n>0&&84+50*n===b.length?'binary':'ascii';
 const lo:Vec=[Infinity,Infinity,Infinity],hi:Vec=[-Infinity,-Infinity,-Infinity],faces:Tri[]=[],solids:string[]=[];
 function triangle(region:string,p:Vec[]){
  if(faces.length>=maxTri)fail('50,000-triangle browser limit');if(p.length!==3||p.some(x=>!vec(x)))fail('nonfinite coordinates');
  const normal=cross(sub(p[1],p[0]),sub(p[2],p[0]));if(!normal.every(finite)||norm(normal)===0)fail('degenerate triangle');
  for(const point of p)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],point[i]);hi[i]=Math.max(hi[i],point[i]);}faces.push({region,v:p as Tri['v'],n:normal});
 }
 if(format==='binary'){if(n>maxTri)fail('50,000-triangle browser limit');solids.push('spool_wall');for(let i=0;i<n;i++){const p=84+i*50,vals=Array.from({length:12},(_,j)=>v.getFloat32(p+4*j,true));if(!vals.every(finite))fail('nonfinite STL field');triangle('spool_wall',[vals.slice(3,6),vals.slice(6,9),vals.slice(9,12)] as Vec[]);}}
 else{
  if(b.some(x=>x>127||x===0))fail('invalid ASCII grammar');
  const lines=new TextDecoder().decode(b).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);let i=0;
  const number=(s:string)=>{if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)||!Number.isFinite(Number(s)))fail('invalid numeric field');return Number(s);};
  while(i<lines.length){
   const line=lines[i++],m=/^solid(?:\s+(.*))?$/.exec(line);if(!m)fail('expected named solid');const name=m![1]??'',region=name||'spool_wall';if(solids.includes(region)||name.length>100)fail('duplicate or long solid name');solids.push(region);let end=false;
   while(i<lines.length){const l=lines[i++];const ending=/^endsolid(?:\s+(.*))?$/.exec(l);if(ending){if(ending[1]!==undefined&&ending[1]!==name)fail('mismatched solid name');end=true;break;}
    const normal=l.split(/\s+/);if(normal.length!==5||normal[0]!=='facet'||normal[1]!=='normal')fail('facet grammar');normal.slice(2).forEach(number);
    if(lines[i++]?.replace(/\s+/g,' ')!=='outer loop')fail('outer loop');const p:Vec[]=[];
    for(let j=0;j<3;j++){const a=lines[i++]?.split(/\s+/);if(!a||a.length!==4||a[0]!=='vertex')fail('vertex grammar');p.push(a!.slice(1).map(number) as Vec);}
    if(lines[i++]!=='endloop'||lines[i++]!=='endfacet')fail('facet ending');triangle(region,p);
   }if(!end)fail('unterminated solid');
  }
 }
 if(!faces.length)fail('no triangles');const ext=sub(hi,lo),scale=Math.max(...ext),centroid=add(mul(lo,.5),mul(hi,.5));if(!ext.every(x=>finite(x)&&x>0))fail('three-dimensional fluid volume required');
 const edges=new Map<string,number>(),adj=faces.map(()=>[] as number[]);const key=(a:Vec,b:Vec)=>a.join(',')+';'+b.join(',');
 let volume=0;
 faces.forEach((f,i)=>{const [a,b,c]=f.v;for(const [x,y] of [[a,b],[b,c],[c,a]]){const k=key(x,y);if(edges.has(k))fail('not a consistently oriented two-manifold');edges.set(k,i);}volume+=dot(sub(a,centroid),cross(sub(b,centroid),sub(c,centroid)))/6;});
 for(const [k,i] of edges){const [a,b]=k.split(';'),other=edges.get(b+';'+a);if(other===undefined)fail('open/nonmanifold surface');adj[i].push(other!);}
 const seen=new Set([0]),stack=[0];while(stack.length){for(const j of adj[stack.pop()!])if(!seen.has(j)){seen.add(j);stack.push(j);}}if(seen.size!==faces.length)fail('disconnected surface');if(!finite(volume)||volume<=1e-12*scale**3)fail('positive outward fluid volume required');
 return {format,triangles:faces.length,solids,centroid,bbox_min:lo,bbox_max:hi,faces,scale,volume_m3:volume};
}
export function validateLocalPorts(stl:LocalStl,cfg:Record<string,unknown>,pipeId:number,patches:string[]){
 const loc=cfg.location_in_mesh;if(!vec(loc))fail('explicit interior point required');const scale=stl.scale;
 let omega=0;for(const f of stl.faces){const [a,b,c]=f.v.map(p=>sub(p,loc as Vec)),na=norm(a),nb=norm(b),nc=norm(c);if(Math.min(na,nb,nc)<1e-9*scale)fail('point on surface');omega+=Math.atan2(dot(a,cross(b,c)),na*nb*nc+dot(a,b)*nc+dot(a,c)*nb+dot(b,c)*na);}
 const winding=omega/(2*Math.PI);if(Math.abs(winding-1)>1e-5)fail('interior point outside closed fluid volume');
 function mask(name:'inlet'|'outlet'){
  if(stl.format==='ascii')return stl.faces.map(f=>f.region===cfg[name+'_region']);
  const p=cfg[name+'_plane'] as {point:Vec;normal:Vec}|null;if(!p||!vec(p.point)||!vec(p.normal)||norm(p.normal)<=0)fail('binary STL requires explicit physical port planes');
  const direction=mul(p!.normal,1/norm(p!.normal));return stl.faces.map(f=>dot(f.n,direction)>0&&f.v.every(x=>Math.abs(dot(sub(x,p!.point),direction))<=scale*1e-6));
 }
 const a=mask('inlet'),b=mask('outlet');if(!a.some(Boolean)||!b.some(Boolean)||a.some((x,i)=>x&&b[i]))fail('distinct nonempty cap regions required');
 function port(mask:boolean[]){const faces=stl.faces.filter((_,i)=>mask[i]),sum=faces.reduce((s,f)=>add(s,f.n),[0,0,0] as Vec),d=mul(sum,1/norm(sum));if(!d.every(finite)||faces.some(f=>dot(f.n,d)/norm(f.n)<.999))fail('port must be a consistently oriented planar cap');const p=faces[0].v[0];let min=Infinity,max=-Infinity;for(const f of faces)for(const x of f.v){const h=dot(sub(x,p),d);min=Math.min(min,h);max=Math.max(max,h);}if(max-min>scale*1e-6)fail('port spans multiple planes');return {outward_normal:d,area_m2:norm(sum)/2};}
 const walls=Array.from(new Set(stl.faces.filter((_,i)=>!a[i]&&!b[i]).map(f=>f.region))).sort();if(!walls.length)fail('wall surface required');const mapping=Object.fromEntries(walls.map((r,i)=>[r,'wall_'+i]));if(!patches.length||patches.some(p=>!Object.values(mapping).includes(p)))fail('force selections must map to actual wall regions');
 const cpd=Number(cfg.cells_per_diameter),level=Number(cfg.refinement_level),counts=sub(stl.bbox_max,stl.bbox_min).map(x=>Math.max(4,Math.ceil((x+.5*pipeId)*cpd/pipeId)));
 if(counts.reduce((s,x)=>s*x,1)*8**level>6000000)fail('background/refinement estimate exceeds mesh budget');
 return {closed_oriented:true,volume_m3:stl.volume_m3,interior_winding:winding,ports:{inlet:port(a),outlet:port(b)},wall_region_mapping:mapping,background_counts:counts,triangles:stl.triangles,format:stl.format,limitations:'Browser surface/port check only; exact mesher seed and native checkMesh are external and unverified.'};
}
