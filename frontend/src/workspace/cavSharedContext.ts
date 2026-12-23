import {readCav,cavKey,type Draft} from './cavitationNetwork.ts';
import {writeSharedCavBasis,type SharedCavBasis} from './cavContextBasis.ts';
export type SharedCavPreview={key:string;ids:string[];context:SharedCavBasis;next:Draft};
export function previewSharedCav(d:Draft,ids:string[],context:SharedCavBasis):SharedCavPreview{
 readCav(d);if(!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!d.nodes.some(n=>n.id===id&&['valve','restriction'].includes(n.role))))throw Error('Select distinct existing pressure-reducing devices');
 const chosen=new Set(ids);const nodes=d.nodes.map(n=>chosen.has(n.id)?writeSharedCavBasis(n,context):n);
 return {key:cavKey(d),ids:[...ids],context:{...context},next:readCav({...d,revision:d.revision+1,nodes})};
}
export function applySharedCav(d:Draft,p:SharedCavPreview){
 if(p.key!==cavKey(d))throw Error('Shared operating context preview stale; review again');
 const next=previewSharedCav(d,p.ids,p.context).next;if(cavKey(next)!==cavKey(p.next))throw Error('Shared operating context preview mismatch');return next;
}
