// One wording for every thermowell result. The browser and the connected server use
// different methods, so equal inputs can legitimately give different answers.
// Presentation only: nothing here enters a calculation, digest or receipt schema.
import {methodBasis} from "./guidedCase.ts";
export const PTC_LABEL="ASME PTC 19.3 TW-2016 frequency check (server)";
export const TW_METHOD_NOTE="Browser thermowell results use the EI 2008 T4 screen or a beam FEM; connected-server results use the ASME PTC 19.3 TW-2016 frequency check. The same thermowell can give different answers. Compare like with like.";
export function thermowellLabel(method:string|null|undefined):string|null{
 return method==="TW_EI"||method==="TW"?methodBasis[method]:null;
}
// Older saved batches may carry no revision; never assume which method produced them.
export function serverThermowellLabel(revision:string|null|undefined):string{
 return revision?.includes("PTC2016")?PTC_LABEL:"Thermowell method not recorded (older server result)";
}
