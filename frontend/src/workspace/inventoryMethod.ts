import {evidenceCategory} from "../engineering/guidedCase.ts";
import type {Method} from "../engineering/runner.ts";
export function inventoryMethodClass(method:string,scope=""){
 if(Object.prototype.hasOwnProperty.call(evidenceCategory,method))return evidenceCategory[method as Method];
 if(method==="FIT_MODAL"||method==="FIT_NETWORK_MODAL")return "FEA · Euler–Bernoulli beam FEM";
 if(method==="AIV_A_SOURCE")return "Empirical EI source correlation";
 if(method==="AIV_B_POINT")return "Analytical attenuation and logarithmic sum";
 if(method==="AIV_C_FATIGUE")return "Empirical EI T2.7 fatigue correlation";
 if(method==="SBC_manual")return "Supplied empirical-score arithmetic (not EI assessment)";
 if(method==="SBC_beam")return "Analytical · nominal Rayleigh cantilever";
 if(method.startsWith("TRANS_"))return method==="TRANS_candidate"||method==="TRANS_SOURCE_REFERENCE"?"Empirical EI T2.8 source arithmetic":"Analytical · signed Joukowsky / lossless reflected wave";
 if(method.startsWith("CAV_"))return "Empirical EI T2.9 candidate / pressure diagnostic";
 if(method.startsWith("SLUG_"))return "Analytical · declared slug momentum / force history";
 if(/FEM|FEA/i.test(scope))return "FEA · declared numerical method";
 return "Method class not recorded";
}
export type ReferenceEvidence={benchmarkId:string;status:string;inputSha256:string|null;receiptStatus:"CURRENT"|"HISTORICAL"|"NONE";methodClass:string;comparisons:unknown;source:unknown};
export function referenceEvidence(record:unknown,methodClass:string,inputSha256:string|null,receiptStatus:ReferenceEvidence["receiptStatus"]):ReferenceEvidence|null{
 if(!record||typeof record!=="object")return null;const r=record as Record<string,any>,id=r.benchmark_id??r.reference?.id;
 if(typeof id!=="string"||typeof r.status!=="string")return null;
 const digest=r.input_sha256??r.fatigue_input_sha256??r.receipt?.inputSha256??null;
 if(digest&&digest!==inputSha256)return null; // stale or cross-method validation cannot be relabelled
 if(!digest&&receiptStatus!=="NONE")return null;
 return {benchmarkId:id,status:r.status,inputSha256:digest,receiptStatus:digest?receiptStatus:"NONE",methodClass,comparisons:r.comparisons??r.comparison??r.reference?.comparisons??[],source:r.source??r.source_reference??r.reference?.source??null};
}
