// Screen-space picking index. It never changes or combines source geometry.
export type SpatialHitPoint={id:string;x:number;y:number};
const CELL_PX=28, MAX_BUCKET_SCAN=64;
export function buildSpatialHitGrid(points:SpatialHitPoint[],invScale:number){
 const unit=Number.isFinite(invScale)&&invScale>0?invScale:1;
 const cells=new Map<string,SpatialHitPoint[]>(),byId=new Map<string,SpatialHitPoint>();
 const cell=(p:SpatialHitPoint)=>({x:Math.floor(p.x/unit/CELL_PX),y:Math.floor(p.y/unit/CELL_PX)});
 const key=(x:number,y:number)=>`${x},${y}`;
 for(const p of points){const c=cell(p),k=key(c.x,c.y),bucket=cells.get(k)??[];bucket.push(p);cells.set(k,bucket);byId.set(p.id,p)}
 function nearbyBuckets(p:SpatialHitPoint){const c=cell(p),buckets:SpatialHitPoint[][]=[];for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){const b=cells.get(key(c.x+x,c.y+y));if(b)buckets.push(b)}return buckets}
 function distancePx(a:SpatialHitPoint,b:SpatialHitPoint){return Math.hypot(a.x-b.x,a.y-b.y)/unit}
 function hitRadiusPx(id:string){
  const p=byId.get(id);if(!p)return 14;
  const buckets=nearbyBuckets(p);
  // Dense cells use a conservative target; identity is resolved by the chooser.
  if(buckets.some(b=>b.length>MAX_BUCKET_SCAN))return 4;
  let d=28;for(const bucket of buckets)for(const q of bucket)if(q.id!==id)d=Math.min(d,distancePx(p,q));
  return d<28?Math.max(4,d*.44):14;
 }
 function nearby(id:string,radiusPx=12){
  const p=byId.get(id);if(!p)return [];
  return nearbyBuckets(p).flatMap(b=>b.filter(q=>distancePx(p,q)<=radiusPx)).sort((a,b)=>a.id.localeCompare(b.id));
 }
 return {hitRadiusPx,nearby};
}
