import {mechanicalDiagnostic,reciprocatingDiagnostic,rotatingStallDiagnostic} from "./dynamicDiagnostics.ts";
import {aiv,transient,cavFlash,sbc} from "./localEiScreening.ts";
import {dfgFlow,type DfgProgress} from "./dfgFlow.ts";
import {branchedAcoustic} from "./branchedAcoustic.ts";
import {eiFip} from "./eiFip.ts";
import {eiTw} from "./eiTw.ts";
import {fit,fitSupport} from "./fit.ts";
import {acoustic} from "./acoustic.ts";
import {beam} from "./beam.ts";
import {flow} from "./flow.ts";
import {helmholtz} from "./helmholtz.ts";
import type {FieldValues,EngineeringResult} from "./values.ts";
export type Method="MECH"|"REC"|"RS"|"AIV"|"TRANS"|"CAV_FLASH"|"SBC"|"FIT_SUPPORT"|"FIT"|"FIP_EI"|"FIP"|"TW_EI"|"TW"|"FLOW2D"|"ACOUSTIC2D"|"DFG2D"|"BRANCH_ACOUSTIC";
export const methods:Method[]=["FIT","FIT_SUPPORT","FIP_EI","FIP","TW_EI","TW","FLOW2D","ACOUSTIC2D","DFG2D","BRANCH_ACOUSTIC","AIV","TRANS","CAV_FLASH","SBC","MECH","REC","RS"];
export function run(method:Method,v:FieldValues,onProgress?:DfgProgress):EngineeringResult {
  switch(method){case "MECH":return mechanicalDiagnostic(v);case "REC":return reciprocatingDiagnostic(v);case "RS":return rotatingStallDiagnostic(v);case "AIV":return aiv(v);case "TRANS":return transient(v);case "CAV_FLASH":return cavFlash(v);case "SBC":return sbc(v);case "FIT":return fit(v);case "FIT_SUPPORT":return fitSupport(v);case "FIP_EI":return eiFip(v);case "TW_EI":return eiTw(v);case "FIP":return acoustic(v);case "TW":return beam(v);case "FLOW2D":return flow(v);case "ACOUSTIC2D":return helmholtz(v);case "DFG2D":return dfgFlow(v,onProgress);case "BRANCH_ACOUSTIC":return branchedAcoustic(v);}
  throw Error("Unknown solver method");
}
