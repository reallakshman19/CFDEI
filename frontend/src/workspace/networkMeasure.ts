import type {NetworkDocument} from "./networkDocument.ts";
export type PathMeasure={status:"MEASURED"|"UNRESOLVED"|"NO_PATH"|"AMBIGUOUS",lengthM:number|null,edges:string[],detail:string};
export function measureUniqueRoute(d:NetworkDocument,from:string,to:string):PathMeasure{
 const out=(status:PathMeasure["status"],lengthM:number|null,edges:string[],detail:string):PathMeasure=>({status,lengthM,edges,detail});
 if(!d.nodes.some(n=>n.id===from)||!d.nodes.some(n=>n.id===to))return out("UNRESOLVED",null,[],"Select two existing nodes.");
 if(from===to)return out("MEASURED",0,[],"Identical node.");
 const adj=new Map<string,{id:string;other:string;length:number|null}[]>();
 for(const e of d.edges){adj.set(e.from,[...(adj.get(e.from)??[]),{id:e.id,other:e.to,length:e.lengthM}]);adj.set(e.to,[...(adj.get(e.to)??[]),{id:e.id,other:e.from,length:e.lengthM}]);}
 // BFS gives one witness route. Removing each edge in that witness and
 // checking reachability detects another simple path in polynomial time.
 const find=(excluded?:string)=>{const q=[from],seen=new Set(q),prev=new Map<string,{node:string;id:string;length:number|null}>();while(q.length){const n=q.shift()!;if(n===to)break;for(const e of adj.get(n)??[]){if(e.id===excluded||seen.has(e.other))continue;seen.add(e.other);prev.set(e.other,{node:n,id:e.id,length:e.length});q.push(e.other);}}if(!seen.has(to))return null;const route:{id:string;length:number|null}[]=[];let at=to;while(at!==from){const e=prev.get(at)!;route.unshift({id:e.id,length:e.length});at=e.node;}return route;};
 const route=find();if(!route)return out("NO_PATH",null,[],"Nodes are disconnected.");
 if(route.some(e=>find(e.id)!==null))return out("AMBIGUOUS",null,route.map(e=>e.id),"Multiple graph routes; select an unambiguous physical path instead.");
 if(route.some(e=>e.length===null))return out("UNRESOLVED",null,route.map(e=>e.id),"At least one physical edge length is not entered.");
 return out("MEASURED",route.reduce((sum,e)=>sum+e.length!,0),route.map(e=>e.id),"Sum of declared physical centreline edge lengths, not screen distance.");
}
