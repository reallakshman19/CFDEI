// Source-backed UI proposals only. No solver defaults, no extrapolation,
// no active adoption reconstructed on reopen. Manufacturer values are
// product-specific screening inputs, not material certification.
import type {FieldValues} from './values.ts';
import type {Method} from './runner.ts';
export type SourcePropertyKind='material'|'gamma'|'valve'|'main_lof';
export type SourcePropertyReview={schema:'CFDEI-source-property-review/1';kind:SourcePropertyKind;method:Method;source:{id:string;title:string;locator:string;url?:string;basis:string};manual:FieldValues;applied:FieldValues;inputs:Record<string,string|number>;limitations:string[]};
export const methaneSource='https://webbook.nist.gov/cgi/cbook.cgi?ID=C74828&Mask=821';
export const barSource='https://www.alleima.com/en/technical-center/material-datasheets/bar-and-hollow-bar/bar/sanmac-316316l/';
export const pipeSource='https://www.alleima.com/en/technical-center/material-datasheets/tube-and-pipe-seamless/alleima-3r60/';
const finite=(x:unknown)=>x!==undefined&&x!==null&&String(x).trim()!==''&&Number.isFinite(Number(x));
function requireFinite(x:unknown,label:string){if(!finite(x))throw Error('Enter '+label);return Number(x);}
export function methaneIdealGamma(T:number){
 if(!Number.isFinite(T)||T<298||T>1300)throw Error('Methane NIST Shomate 298–1300 K range only; no extrapolation.');
 const t=T/1000,R=8.31446261815324;
 const cp=-.703029+108.4773*t-42.52157*t*t+5.862788*t*t*t+.678565/(t*t),cv=cp-R;
 if(!(cp>R&&cv>0))throw Error('Invalid positive ideal-gas heat capacities');
 return {cp,cv,gamma:cp/cv,T,R};
}
export function materialData(method:'TW'|'TW_EI'|'SBC'|'FIT',temperatureC:number){
 if(temperatureC!==20)throw Error('Only the 20 °C source point is admitted; no interpolation or elevated-temperature density assumption.');
 const bar=method==='TW'||method==='TW_EI';
 return {young:200e9,density:8000,source:{id:bar?'ALLEIMA-SANMAC316L-BAR-20C':'ALLEIMA-3R60-PIPE-20C',title:bar?'Alleima Sanmac 316/316L solid round bar':'Alleima 3R60 seamless tube/pipe',locator:'Physical properties: density and elastic modulus at 20 °C (reviewed 2026-12-28)',url:bar?barSource:pipeSource,basis:'Product-specific nominal properties for explicit model input review; not a certified material test report.'}};
}
function receipt(kind:SourcePropertyKind,method:Method,source:SourcePropertyReview['source'],values:FieldValues,applied:FieldValues,inputs:SourcePropertyReview['inputs'],limitations:string[]):SourcePropertyReview{
 return {schema:'CFDEI-source-property-review/1',kind,method,source,manual:Object.fromEntries(Object.keys(applied).map(k=>[k,values[k]??''])),applied,inputs,limitations};
}
export function reviewMaterial(method:'TW'|'TW_EI'|'SBC',values:FieldValues,temperatureC:number):SourcePropertyReview{
 const d=materialData(method,temperatureC),densityKey=method==='SBC'?'density_kg_m3':'solid_density';
 return receipt('material',method,d.source,values,{young_pa:d.young,[densityKey]:d.density},{temperatureC},['Only the stated product and 20 °C condition are admitted. Confirm actual grade/product/condition, not generic 316L or carbon steel.','No yield/allowable/fatigue/weld qualification.']);
}
export function reviewGamma(values:FieldValues):SourcePropertyReview{
 const T=requireFinite(values.temperature_k,'declared gas temperature (K)'),M=requireFinite(values.molar_mass_kg_kmol,'declared gas molar mass');
 if(Math.abs(M-16.0425)>.0160425)throw Error('Declared molar mass must match pure methane within 0.1%; mixtures not admitted.');
 const g=methaneIdealGamma(T);
 return receipt('gamma','AIV',{id:'NIST-JANAF-CH4-298-1300',title:'NIST WebBook methane; Chase 1998 Shomate',locator:'Gas phase heat capacity, 298–1300 K coefficient set',url:methaneSource,basis:'Ideal-gas standard-state Cp; Cv=Cp−R; gamma=Cp/Cv.'},values,{gamma:g.gamma},{T_K:T,molar_mass_kg_kmol:M,Cp_J_molK:g.cp,Cv_J_molK:g.cv,R_J_molK:g.R},['Pure methane only, ideal gas approximation, not real-fluid Cp/Cv at operating pressure.','No mixture, EOS or acoustic/engineering qualification.']);
}
export function reviewValve(values:FieldValues,sourceText:string):SourcePropertyReview{
 const fl=requireFinite(values.valve_fl,'valve pressure recovery factor');
 if(fl<=0||fl>1)throw Error('Enter factor in (0,1].');
 const source=sourceText.trim();if(source.length<8||source.length>300||/[\u0000-\u001f\u007f]/.test(source))throw Error('Identify valve datasheet/model/trim and revision or locator (8–300 characters).');
 return receipt('valve','CAV_FLASH',{id:'USER-DECLARED-VALVE-FL',title:'User-declared valve factor witness',locator:source,basis:'Operator-reviewed source description, not independently verified by this app.'},values,{valve_fl:fl},{valveFl:fl},['Historical valve-specific candidate only; no inferred local minimum or physical clearance.']);
}
export type FitMainWitness={caseId:string;name?:string;lof:number;inputs:FieldValues;basis:string};
export function reviewMainLof(values:FieldValues,w:FitMainWitness):SourcePropertyReview{
 if(!w.caseId||!finite(w.lof)||w.lof<0)throw Error('No admissible current FIT result.');
 return receipt('main_lof','SBC',{id:'EXPLICIT-FIT-RESULT',title:'Reviewed FIT main-line score',locator:w.caseId,basis:w.basis},values,{main_lof:w.lof},{caseId:w.caseId,score:w.lof,sourceInputs:JSON.stringify(w.inputs)},['Engineer must confirm same main-line geometry, operating case, physical association and EI applicability.','Reference transfer only; no automatic cross-method structural/result coupling or engineering approval.']);
}
