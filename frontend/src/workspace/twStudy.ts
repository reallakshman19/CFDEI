import type {FieldValues} from "../engineering/values.ts";
import {profileIssues} from "./twSection.ts";
import {fingerprint} from "./acousticVisual.ts";
export type TwMethod="TW"|"TW_EI";
export type TwAxis="length_m"|"added_mass_kg_m"|"velocity_m_s";
export function twStudyPlan(method:TwMethod,values:FieldValues,axis:TwAxis,raw:string){
 if(method==="TW_EI"&&axis==="added_mass_kg_m")throw Error("Historical EI correlation does not model declared added mass");
 const v=raw.split(",").map(x=>{const n=Number(x);if(!x.trim()||!Number.isFinite(n)||(axis==="length_m"?n<=0:n<0))throw Error("Declare valid finite SI candidate values");return n});
 if(v.length<2||v.length>12||new Set(v).size!==v.length)throw Error("Choose 2–12 distinct candidate values");
 const issues=profileIssues(method,values);if(issues.length)throw Error(issues.join("; "));
 if(!String(values[axis]??"").trim())throw Error("Declare parent case study field explicitly before comparing variants.");
 if(method==="TW"&&axis==="velocity_m_s"&&(!String(values.strouhal??"").trim()||Number(values.strouhal)<=0))throw Error("Explicit Strouhal required for FEM shedding frequency diagnostic");
 return {method,axis,baseKey:fingerprint(values),base:{...values},candidates:v.map(value=>{const input={...values,[axis]:value},issues=profileIssues(method,input);if(issues.length)throw Error("Candidate "+value+": "+issues.join("; "));return {value,input}})};
}
