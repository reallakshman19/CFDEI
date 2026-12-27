/** Direct/UI authoring boundary only. Do not change shared solver/worker authoring
 * serializers or imported-source normalization. The authoring validator already
 * allows 1e-6 mm above an exact host endpoint; resolve that floating-point input
 * to the actual endpoint before handing it to the strict neutral export. */
import {authoredExport,type AuthorDraft} from './pipingAuthoring.ts';
import {distance,rec,type RawRecord} from './model.ts';
import {writeEditedUxml} from './write.ts';
const endpointToleranceMm=1e-6;
export function canonicalAuthorSupportStation(d:AuthorDraft,hostId:string,stationMm:number){
 const c=d.components.find(c=>c.id===hostId),a=c&&d.nodes.find(n=>n.id===c.from),b=c&&d.nodes.find(n=>n.id===c.to);
 if(!c||!a||!b)throw Error('Choose a valid exact host pipe or rigid endpoint');
 const length=distance(a,b);
 if(!Number.isFinite(stationMm)||stationMm<0||stationMm>length+endpointToleranceMm)throw Error('Support station must be within the actual host pipe length');
 return Math.min(stationMm,length);
}
export function authoredExportWithEndpointCustody(d:AuthorDraft,geometryOnly=false){
 const receipts:{id:string;authoredStationMm:number;stationMm:number;reason:string}[]=[];
 const supports=d.supports.map(s=>{const stationMm=canonicalAuthorSupportStation(d,s.hostPipeId,s.stationMm);if(stationMm===s.stationMm)return s;receipts.push({id:s.id,authoredStationMm:s.stationMm,stationMm,reason:'EXACT_ENDPOINT_NUMERICAL_TOLERANCE'});return {...s,stationMm};});
 if(!receipts.length)return authoredExport(d,geometryOnly);
 const out=authoredExport({...d,supports},geometryOnly);
 for(const receipt of receipts){
  const support=out.geometry.graph.supports.find(r=>r.componentId===receipt.id);const host=Array.isArray(support?.hostCandidates)?rec(support!.hostCandidates[0]):null;
  if(!host)throw Error('Exact authored endpoint witness missing after normalization');
  Object.assign(host,{authoredStationMm:receipt.authoredStationMm,stationResolution:receipt.reason});
  const normalized=out.geometry.supports.find(s=>s.componentId===receipt.id);
  if(normalized){const raw=Array.isArray(normalized.raw.hostCandidates)?rec(normalized.raw.hostCandidates[0]):null;if(raw)Object.assign(raw,{authoredStationMm:receipt.authoredStationMm,stationResolution:receipt.reason});}
 }
 out.geometry.graph.adapter={...out.geometry.graph.adapter,authoringEndpointResolutions:receipts as unknown as RawRecord[]};
 return {...out,xml:writeEditedUxml(out.geometry)};
}
