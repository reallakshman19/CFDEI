import {currentFlareReceipt,relationships,type FlareDocument,type FlareReceipt} from "./flareNetwork.ts";
import {newPointPlan,revisePointPlan} from "./aivPointCandidate.ts";
export function quickSinglePoint(d:FlareDocument,r:FlareReceipt,gaugeBasis="",gaugeRevision=""){
 if(!currentFlareReceipt(d,r.caseId,r))throw Error("Current source receipt required");
 const p=newPointPlan(d,r);if(p.modifiers.length!==1||p.assessments.length!==1||p.paths.length!==1)throw Error("Requires exactly one active source and one declared point");
 if(r.sources.some(s=>s.status==="unknown"||s.status==="unassessed")||r.sources.filter(s=>s.status==="assessed").length!==1)throw Error("Source inventory unresolved");
 const rel=relationships(d,r.caseId).find(x=>x.sourceId===p.modifiers[0].sourceId&&x.pointId===p.assessments[0].pointId);
 if(!rel||rel.path.status!=="resolved"||!rel.path.edgeIds.length)throw Error("One resolved metric directed route required");
 const props=rel.path.edgeIds.map(id=>d.edgeReviews.find(e=>e.edgeId===id));if(props.some(e=>!e?.odM||!e.wallM||!e.basis.trim()||!e.directionReviewed))throw Error("Review exact OD/wall and direction for every source-to-point reach");
 const bores=props.map(e=>(Number(e!.odM)-2*Number(e!.wallM))*1000),x=bores[0];if(!Number.isFinite(x)||x<=0||bores.some(y=>Math.abs(y-x)>1e-8))throw Error("Single uniform bore not established; review individual point/path declarations");
 const basis="Explicitly reviewed uniform route; "+props.map(e=>e!.edgeId+": "+e!.basis).join("; ");
 if(basis.length>500)throw Error("Route basis exceeds bounded review field");
 const rev="graph "+d.graph.engineeringRevision;const needsGauge=r.sources.some(s=>s.status==="assessed"&&s.inputs.pressure_basis==="gauge");if(needsGauge&&(!gaugeBasis.trim()||!gaugeRevision.trim()))throw Error("Declare and review independent gauge pressure reference basis and revision.");
 return revisePointPlan(p,{group:"Single declared active source",acknowledged:true,modifiers:p.modifiers.map(x=>({...x,trimMode:"none",basis:"User-confirmed no trim reduction; "+r.sources.find(s=>s.sourceId===x.sourceId)!.declaration.basis,revision:rev,gaugeReferenceBasis:needsGauge?gaugeBasis:"",gaugeReferenceRevision:needsGauge?gaugeRevision:"",reviewed:true})),assessments:p.assessments.map(z=>({...z,mainInsideDiameterMm:String(Number(x.toFixed(8))),basis,revision:rev,reviewed:true})),paths:p.paths.map(z=>({...z,applicability:"applicable",distanceBasis:basis,distanceRevision:rev,uniformMainIdReviewed:true,reviewed:true}))});
}
