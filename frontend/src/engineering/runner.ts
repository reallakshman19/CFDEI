import {dfgFlow} from "./dfgFlow.ts";
import {branchedAcoustic} from "./branchedAcoustic.ts";
import {eiFip} from "./eiFip.ts";
import {eiTw} from "./eiTw.ts";
import {fit} from "./fit.ts";
import {acoustic} from "./acoustic.ts";
import {beam} from "./beam.ts";
import {flow} from "./flow.ts";
import {helmholtz} from "./helmholtz.ts";
import type {FieldValues,EngineeringResult} from "./values.ts";
export type Method="FIT"|"FIP_EI"|"FIP"|"TW_EI"|"TW"|"FLOW2D"|"ACOUSTIC2D"|"DFG2D"|"BRANCH_ACOUSTIC";
export const methods:Method[]=["FIT","FIP_EI","FIP","TW_EI","TW","FLOW2D","ACOUSTIC2D","DFG2D","BRANCH_ACOUSTIC"];
export function run(method:Method,v:FieldValues):EngineeringResult {
  switch(method){case "FIT":return fit(v);case "FIP_EI":return eiFip(v);case "TW_EI":return eiTw(v);case "FIP":return acoustic(v);case "TW":return beam(v);case "FLOW2D":return flow(v);case "ACOUSTIC2D":return helmholtz(v);case "DFG2D":return dfgFlow(v);case "BRANCH_ACOUSTIC":return branchedAcoustic(v);}
  throw Error("Unknown solver method");
}
