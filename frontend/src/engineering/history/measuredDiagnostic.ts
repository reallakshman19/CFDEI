// Bounded uniformly sampled calibrated scalar channel diagnostics. No native authority.
export type Channel={id:string;unit:"m/s^2"|"m/s"|"m"|"Pa"|"N"|"MPa";axis:string;reference:string;calibration:string};
export type MeasuredInput={kind:"synthetic"|"measured";source:string;timeUnit:"s";timeBase:string;antiAliasBasis:string;antiAliasHz:number;channels:Channel[];rows:number[][];blockSamples:number;phaseFrequencyHz:number|null;singleHarmonicHz:number|null;harmonicBasis:string};
const fail=(message:string):never=>{throw Error(message)};
const text=(s:unknown)=>typeof s==="string"&&s.trim().length>0&&s.length<=500;
const validNum=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const knownUnits=["m/s^2","m/s","m","Pa","N","MPa"];
const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/a.length;
const df=(a:number[],k:number)=>{let re=0,im=0;for(let j=0;j<a.length;j++){const angle=2*Math.PI*k*j/a.length;re+=a[j]*Math.cos(angle);im-=a[j]*Math.sin(angle);}return {re,im}};
const power=(z:{re:number;im:number})=>z.re*z.re+z.im*z.im;
export function analyzeMeasured(input:MeasuredInput){
 if(!input||!["synthetic","measured"].includes(input.kind)||!text(input.source)||input.timeUnit!=="s"||!text(input.timeBase)||!text(input.antiAliasBasis))fail("Explicit source, time base in seconds and anti-alias evidence required");
 if(!Array.isArray(input.channels)||input.channels.length<1||input.channels.length>2||input.channels.some(c=>!c||!text(c.id)||!knownUnits.includes(c.unit)||!text(c.axis)||!text(c.reference)||!text(c.calibration))||new Set(input.channels.map(c=>c.id)).size!==input.channels.length)fail("One or two distinct calibrated scalar channels, units, axis and reference required");
 const rows=input.rows;
 if(!Array.isArray(rows)||rows.length<16||rows.length>4096||rows.some(r=>!Array.isArray(r)||r.length!==1+input.channels.length||r.some(v=>!validNum(v))))fail("16–4096 finite, synchronized rows with time and each channel required");
 const n=rows.length,dt=(rows[n-1][0]-rows[0][0])/(n-1);
 if(!(dt>0)||rows.some((r,i)=>i>0&&(!(r[0]>rows[i-1][0])||Math.abs((r[0]-rows[i-1][0])-dt)>dt*1e-7)))fail("Strictly increasing uniform timestamps required; no resampling");
 const fs=1/dt,nyquist=fs/2,band=input.antiAliasHz;
 if(!validNum(band)||band<=0||band>=nyquist)fail("Declared acquisition anti-alias bandwidth must be below Nyquist");
 const b=input.blockSamples;
 if(!Number.isInteger(b)||b<8||b>n/2||n%b!==0)fail("Equal block size dividing record, at least two complete blocks required");
 const blocks=n/b,dfHz=fs/b,bin=(f:number,label:string)=>{if(!validNum(f)||f<=0||f>band)fail(label+" outside declared acquisition band");const k=Math.round(f/dfHz);if(k<1||Math.abs(k*dfHz-f)>1e-8*Math.max(1,f))fail(label+" must be on a coherent block frequency bin");return k;};
 const all=input.channels.map((channel,i)=>{
  const signal=rows.map(r=>r[i+1]);const mu=mean(signal),z=signal.map(x=>x-mu),rms=Math.sqrt(mean(z.map(x=>x*x)));
  if(!validNum(rms)||!validNum(mu))fail("History exceeds numerical domain");
  const spectra=Array.from({length:blocks},(_,j)=>{const v=z.slice(j*b,(j+1)*b);return Array.from({length:Math.floor(b/2)+1},(_,k)=>df(v,k));});
  // One-sided rectangular-block PSD, DC retained after overall mean removal; Parseval exact.
  const spectrum=spectra[0].map((_,k)=>{const factor=k===0||b%2===0&&k===b/2?1:2;return {hz:k*dfHz,psd:factor*mean(spectra.map(v=>power(v[k])))/(fs*b)}});
  const integratedPsd=spectrum.reduce((s,x)=>s+x.psd*dfHz,0);
  if(![integratedPsd,...spectrum.map(x=>x.psd)].every(validNum))fail("PSD outside numerical domain");
  const beyondBand=spectrum.filter(x=>x.hz>band+1e-8).reduce((s,x)=>s+x.psd*dfHz,0);
  if(beyondBand>Math.max(integratedPsd*1e-4,1e-20))fail("Material spectral energy beyond declared acquisition band; alias/band review required");
  return {channel,mean:mu,fluctuatingRms:rms,totalRms:Math.sqrt(mu*mu+rms*rms),integratedPsd,spectrum,spectra};
 });
 let cross:null|{hz:number;phaseYRelativeToXDeg:number;coherence:number;channels:string[];blocks:number}=null;
 if(input.phaseFrequencyHz!==null){
  if(all.length!==2)fail("Signed cross phase requires two synchronized channels");
  const k=bin(input.phaseFrequencyHz,"Phase frequency"),x=all[0].spectra.map(a=>a[k]),y=all[1].spectra.map(a=>a[k]),px=mean(x.map(power)),py=mean(y.map(power)),re=mean(x.map((v,j)=>v.re*y[j].re+v.im*y[j].im)),im=mean(x.map((v,j)=>v.re*y[j].im-v.im*y[j].re));
  if(!(px>all[0].integratedPsd*b*b*1e-12&&py>all[1].integratedPsd*b*b*1e-12)||!(Math.hypot(re,im)>Math.sqrt(px*py)*1e-12))fail("Cross phase unidentifiable with absent or incoherent signal");
  cross={hz:k*dfHz,phaseYRelativeToXDeg:Math.atan2(im,re)*180/Math.PI,coherence:Math.min(1,(re*re+im*im)/(px*py)),channels:all.map(x=>x.channel.id),blocks};
 }
 let harmonic:null|{hz:number;accelerationRms:number;velocityRms:number;displacementRms:number;channel:string}=null;
 if(input.singleHarmonicHz!==null){
  const k=bin(input.singleHarmonicHz,"Harmonic frequency"),a=all[0];
  if(a.channel.unit!=="m/s^2"||!text(input.harmonicBasis)||!(a.integratedPsd>0))fail("Explicit acceleration channel and single-harmonic evidence required");
  const target=a.spectrum[k].psd*dfHz,remaining=Math.max(0,a.integratedPsd-target);
  if(remaining>a.integratedPsd*1e-6)fail("Broadband or noncoherent content: single-frequency conversion refused");
  const w=2*Math.PI*input.singleHarmonicHz;
  harmonic={hz:input.singleHarmonicHz,accelerationRms:a.fluctuatingRms,velocityRms:a.fluctuatingRms/w,displacementRms:a.fluctuatingRms/(w*w),channel:a.channel.id};
 }
 return {engineeringQualified:false as const,authority:"CALIBRATED_DECLARATION_DIAGNOSTIC_ONLY",sampleCount:n,fsHz:fs,nyquistHz:nyquist,blockSamples:b,blocks,resolutionHz:dfHz,channels:all.map(({spectra,...a})=>a),cross,harmonic,holds:["No broadband scalar conversion, native CFD/VIV authenticity, structural response or plant qualification. Acquisition and calibration evidence are declarations, not independently verified."]};
}
export function historyBenchmark():MeasuredInput{return {kind:"synthetic",source:"B-HIST-01 independent analytic synthetic acceleration and signed phase control",timeUnit:"s",timeBase:"uniform 100 Hz shared synthetic clock",antiAliasBasis:"synthetic spectrum: 10 Hz tone only; declared acquisition bandwidth 40 Hz",antiAliasHz:40,channels:[{id:"X",unit:"m/s^2",axis:"+global X",reference:"synthetic measured point",calibration:"exact analytic acceleration SI"},{id:"Y",unit:"m/s^2",axis:"+global Y",reference:"same point",calibration:"exact analytic acceleration SI"}],rows:Array.from({length:400},(_,i)=>{const t=i/100,w=2*Math.PI*10*t;return [t,2*Math.sin(w),2*Math.sin(w-Math.PI/4)]}),blockSamples:100,phaseFrequencyHz:10,singleHarmonicHz:10,harmonicBasis:"exact synthetic single coherent 10 Hz sinusoid"}}
export async function historyDiagnosticReceipt(raw:string){
 if(raw.length>2_000_000)fail("History JSON exceeds bounded size");
 const input=JSON.parse(raw) as MeasuredInput,result=analyzeMeasured(input),hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));
 return {schema:"CFDEI-R21-measured-history/1",inputSha256:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join(""),canonicalInput:raw,input,result};
}
