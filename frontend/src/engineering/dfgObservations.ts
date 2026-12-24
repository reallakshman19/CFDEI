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
