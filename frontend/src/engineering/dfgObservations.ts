/** Surface pressure diagnostic from three contiguous fluid samples. No flow-state changes. */
export function quadraticAt(x:number,first:number,step:number,p:readonly number[]){
 if(p.length!==3||!Number.isFinite(step)||step===0||p.some(v=>!Number.isFinite(v)))throw Error("Invalid pressure interpolation samples");
 const t=(x-first)/step;
 return p[0]*(t-1)*(t-2)/2-p[1]*t*(t-2)+p[2]*t*(t-1)/2;
}
/** Last complete min-lift to min-lift cycle, no truncation or manufactured periodicity. */
export function lastLiftCycle(t:number[],lift:number[],drag:number[],pressure:number[]){
 const n=t.length;if(n<5||[lift,drag,pressure].some(x=>x.length!==n)||t.some((v,i)=>!Number.isFinite(v)||(i>0&&v<=t[i-1])))return null;
 const minima:number[]=[];
 for(let i=1;i<n-1;i++)if(lift[i]<lift[i-1]&&lift[i]<=lift[i+1])minima.push(i);
 if(minima.length<2)return null;
 const a=minima[minima.length-2],b=minima[minima.length-1];
 if(b-a<4)return null;
 const extrema=(v:number[])=>{const s=v.slice(a,b+1),min=Math.min(...s),max=Math.max(...s);return {min,max,midrange:(min+max)/2};};
 return {start:t[a],end:t[b],period:t[b]-t[a],samples:b-a+1,drag:extrema(drag),lift:extrema(lift),pressure:extrema(pressure)};
}

/** Published 2D-2 phase convention: two successive lift maxima, then half period.
 * Piecewise linear pressure interpolation at actual timestamps; no time-mean substitute.
 */
export function lastLiftPeakPhase(t:number[],lift:number[],pressure:number[]){
 if(t.length<5||lift.length!==t.length||pressure.length!==t.length||t.some((v,i)=>!Number.isFinite(v)||(i>0&&v<=t[i-1]))||lift.some(v=>!Number.isFinite(v))||pressure.some(v=>!Number.isFinite(v)))return null;
 const maxima:number[]=[];for(let i=1;i<t.length-1;i++)if(lift[i]>lift[i-1]&&lift[i]>=lift[i+1])maxima.push(i);
 if(maxima.length<2)return null;
 const a=maxima[maxima.length-2],b=maxima[maxima.length-1];if(b-a<4)return null;
 const target=(t[a]+t[b])/2;let j=a;while(j<b-1&&t[j+1]<target)j++;
 return {start:t[a],end:t[b],target,pressure:pressure[j]+(pressure[j+1]-pressure[j])*(target-t[j])/(t[j+1]-t[j]),samples:b-a+1};
}

/** Guarded quadratic estimate of a bracketed local extremum using actual time stamps.
 * No extrapolation outside the three samples, and no replacement of the raw record.
 */
function peakClock(t:number[],y:number[],i:number){
 const l=t[i-1]-t[i],r=t[i+1]-t[i],scale=Math.max(-l,r);if(!(l<0&&r>0&&scale>0))return null;
 const x=l/scale,z=r/scale,yl=y[i-1]-y[i],yr=y[i+1]-y[i];
 const a=(yr/z-yl/x)/(z-x),b=yl/x-a*x,v=-b/(2*a);
 if(!Number.isFinite(v)||a>=0||v<x||v>z)return null;
 return {time:t[i]+v*scale,value:y[i]+a*v*v+b*v,shift_s:v*scale};
}
function interpolate(t:number[],v:number[],target:number){let lo=0,hi=t.length-1;if(target<t[lo]||target>t[hi])return null;while(hi-lo>1){const m=(lo+hi)>>1;if(t[m]<=target)lo=m;else hi=m;}return v[lo]+(v[hi]-v[lo])*(target-t[lo])/(t[hi]-t[lo]);}
/** Two consecutive peak-start cycles; raw-clock sensitivity remains explicit. */
export function refinedLiftPeakCycles(t:number[],lift:number[],drag:number[],pressure:number[]){
 if(t.length<9||[lift,drag,pressure].some(a=>a.length!==t.length||a.some(v=>!Number.isFinite(v)))||t.some((v,i)=>!Number.isFinite(v)||(i>0&&v<=t[i-1])))return null;
 const maxima:number[]=[];for(let i=1;i<t.length-1;i++)if(lift[i]>lift[i-1]&&lift[i]>=lift[i+1])maxima.push(i);
 if(maxima.length<3)return null;const peaks=maxima.slice(-3);const clocks=peaks.map(i=>peakClock(t,lift,i));if(clocks.some(v=>v===null))return null;
 const cycles=[];
 for(let k=0;k<2;k++){
  const i=peaks[k],j=peaks[k+1],a=clocks[k]!,b=clocks[k+1]!;if(j-i<4||!(b.time>a.time))return null;
  const half=(a.time+b.time)/2,rawHalf=(t[i]+t[j])/2,p=interpolate(t,pressure,half),pr=interpolate(t,pressure,rawHalf);if(p===null||pr===null)return null;
  const inside=t.map((v,i)=>v>=a.time&&v<=b.time?i:-1).filter(i=>i>=0);let dmax=Math.max(...inside.map(i=>drag[i]));
  for(const i of inside)if(i>0&&i<t.length-1&&drag[i]>drag[i-1]&&drag[i]>=drag[i+1]){const q=peakClock(t,drag,i);if(q&&q.time>=a.time&&q.time<=b.time)dmax=Math.max(dmax,q.value);}
  cycles.push({start_s:a.time,end_s:b.time,period_s:b.time-a.time,raw_period_s:t[j]-t[i],pressure_half_pa:p,raw_pressure_half_pa:pr,half_time_s:half,lift_max:Math.max(a.value,b.value),drag_max:dmax,samples:j-i+1,peak_shift_s:[a.shift_s,b.shift_s]});
 }
 return cycles;
}
