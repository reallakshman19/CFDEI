// EI 2008 T2.7 main-line fatigue screening for one welded connection, given the sound
// power level already determined at that connection. Pure arithmetic, no defaults: every
// geometric and material choice is an explicit input. Screening only.
export const T27_LIMITS={minPwlDb:155,maxPwlDb:220,maxOdMm:610,maxDOverT:96} as const;
export type FatigueInput={pwlDb:number;mainOdMm:number;mainWallMm:number;branchOdMm:number;weldolet:boolean;duplex:boolean};
export type FatigueChain={a:number;s:number;b:number;log10N:number;dOverD:number;flm1:number;flm2:number;flm3:number;finalLog10N:number;lf:number};
export type FatigueResult={dOverT:number;belowCutoff:boolean;lofAtCutoff:number|null;chain:FatigueChain|null;lof:number;band:"VERY_HIGH"|"HIGH"|"MEDIUM"|"LOW"};
const need=(ok:boolean,message:string)=>{if(!ok)throw Error(message);};
export const lofBand=(x:number):FatigueResult["band"]=>x>=1?"VERY_HIGH":x>=.5?"HIGH":x>=.3?"MEDIUM":"LOW";
/** Accepted support rule (not part of the EI flowchart): a welded support acts like a branch whose
 *  diameter is the smaller of its length along the pipe and its chord, OD x sin(angle / 2).
 *  Past 180 degrees the chord shrinks again and the rule stops describing the support. */
export function supportEquivalentMm(lengthMm:number,angleDeg:number,mainOdMm:number):number{
 need(Number.isFinite(lengthMm)&&lengthMm>0,"Support length requires a positive finite value");
 need(Number.isFinite(angleDeg)&&angleDeg>0&&angleDeg<=180,"Support angle must be above 0 and up to 180 degrees; full-encirclement supports are not covered");
 need(Number.isFinite(mainOdMm)&&mainOdMm>0,"Main OD requires a positive finite value");
 return Math.min(lengthMm,mainOdMm*Math.sin(angleDeg*Math.PI/360));
}
export function aivFatigueLof(i:FatigueInput):FatigueResult{
 for(const [k,v] of Object.entries({"Point PWL":i.pwlDb,"Main OD":i.mainOdMm,"Main wall":i.mainWallMm,"Branch OD":i.branchOdMm}))need(Number.isFinite(v)&&v>0,k+" requires a positive finite value");
 need(typeof i.weldolet==="boolean"&&typeof i.duplex==="boolean","Connection type and material must be declared");
 need(i.mainOdMm>2*i.mainWallMm,"Main wall leaves no bore");
 need(i.branchOdMm<=i.mainOdMm,"Branch OD exceeds main OD");
 const r=i.mainOdMm/i.mainWallMm;
 // The fitted curve is not extended past the pipe sizes it was tested on.
 need(i.mainOdMm<=T27_LIMITS.maxOdMm,"Main line above 24 in (OD "+T27_LIMITS.maxOdMm+" mm): outside the tested range, not assessed");
 need(r<T27_LIMITS.maxDOverT,"Main line D/T "+r.toFixed(1)+" is not below "+T27_LIMITS.maxDOverT+": outside the tested range, not assessed");
 need(i.pwlDb<=T27_LIMITS.maxPwlDb,"Point PWL above "+T27_LIMITS.maxPwlDb+" dB: check the source calculation, not assessed");
 // The cutoff is a step, not a taper: a weak connection can score far above 0.29 at 155 dB.
 // The method is applied as written; the value just across the step is reported beside it.
 if(i.pwlDb<T27_LIMITS.minPwlDb)return {dOverT:r,belowCutoff:true,lofAtCutoff:aivFatigueLof({...i,pwlDb:T27_LIMITS.minPwlDb}).lof,chain:null,lof:.29,band:lofBand(.29)};
 const a=3.28e-7*r**3-8.503e-5*r**2+7.063e-3*r+.816,s=91.9-r,b=a*(i.pwlDb-.112762*s-.001812*s**2+4.307277e-5*s**3);
 const log10N=470711.5155-63075.1242*Math.log10(b)+183685.4368/Math.sqrt(b)-575094.3273/b**.1;
 const x=i.mainOdMm/i.branchOdMm,knee=Math.tanh((i.pwlDb-172)/2.9);
 const flm1=x<10?-.07+.91*x+1.32/x-.48*x**1.5+.065*x**2:.5,flm2=i.weldolet?.29+.09*knee:1,flm3=i.duplex?.263+.087*knee:1;
 const finalLog10N=log10N+Math.log10(flm1*flm2*flm3),lf=Math.min(1,Math.max(0,-.1303*finalLog10N*Math.LN10+3.1)),lof=lf>=.5?lf:.29;
 need([a,b,log10N,flm1,finalLog10N,lf].every(Number.isFinite),"Fatigue arithmetic left its numeric domain");
 return {dOverT:r,belowCutoff:false,lofAtCutoff:null,chain:{a,s,b,log10N,dOverD:x,flm1,flm2,flm3,finalLog10N,lf},lof,band:lofBand(lof)};
}
