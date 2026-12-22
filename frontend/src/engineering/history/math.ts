// R8 numerical transcription of the existing Python signal_history contract.
// No hidden rate uplift, extrapolation, or inference of missing history.
export type Rows=number[][];
export type Processed={mean:number[];fluct:Float64Array[];nativeFs:number};
export const LIMITS={rows:250000,target:250000,values:2000000,bytes:32*1024**2,segments:120,fft:32768};
const fail=(m:string):never=>{throw Error(m);};
const finite=(v:number)=>Number.isFinite(v);
export function validateRows(data:Rows,width?:number):Rows{
 if(data.length<2||data.length>LIMITS.rows||!data[0]||data[0].length<2||data[0].length>10)fail('Missing or oversized history');
 const n=width??data[0].length;
 for(let i=0;i<data.length;i++)if(data[i].length!==n||!data[i].every(finite)||i>0&&data[i][0]<=data[i-1][0])fail('Non-finite, inconsistent or non-increasing timestamps');
 return data;
}
export function mergeRestarts(segments:{start:number;rows:Rows}[]){
 if(!segments.length||segments.length>LIMITS.segments)fail('Missing or oversized restart history');
 let rows:Rows=[];const sorted=[...segments].sort((a,b)=>a.start-b.start);
 for(let i=0;i<sorted.length;i++){const s=sorted[i];if(!finite(s.start)||i&&s.start===sorted[i-1].start)fail('Invalid or duplicate restart start');validateRows(s.rows,rows.length?rows[0].length:undefined);while(rows.length&&rows[rows.length-1][0]>=s.rows[0][0])rows.pop();if(rows.length+s.rows.length>LIMITS.rows)fail('Merged history exceeds row limit');for(const r of s.rows)rows.push(r);}
 return validateRows(rows);
}
export const mean=(a:ArrayLike<number>)=>{let sum=0;for(let i=0;i<a.length;i++)sum+=a[i];return sum/a.length;};
export const rms=(a:ArrayLike<number>)=>{let sum=0;for(let i=0;i<a.length;i++)sum+=a[i]*a[i];return Math.sqrt(sum/a.length);};
function range(t0:number,dt:number,count:number){return Float64Array.from({length:count},(_,i)=>t0+i*dt);}
function interp(x:ArrayLike<number>,y:ArrayLike<number>,target:ArrayLike<number>){
 let k=0;const result=new Float64Array(target.length);
 for(let i=0;i<target.length;i++){const t=target[i];while(k+1<x.length&&x[k+1]<t)k++;if(t<=x[0])result[i]=y[0];else if(t>=x[x.length-1])result[i]=y[x.length-1];else{const dx=x[k+1]-x[k];result[i]=y[k]+(y[k+1]-y[k])/dx*(t-x[k]);}}
 return result;
}
const col=(rows:Rows,k:number)=>Float64Array.from(rows,r=>r[k]);
function window(rows:Rows,start:number,end:number){
 if(!(rows[0][0]<=start&&start<end&&end<=rows[rows.length-1][0]+1e-10))fail('Native RMS window outside recorded history');
 end=Math.min(end,rows[rows.length-1][0]);const time=Float64Array.from([start,...rows.filter(r=>r[0]>start&&r[0]<end).map(r=>r[0]),end]);
 const x=col(rows,0),values=Array.from({length:rows[0].length-1},(_,i)=>interp(x,col(rows,i+1),time));return {time,values,duration:end-start};
}
const integralMean=(v:ArrayLike<number>,t:ArrayLike<number>,duration:number)=>{let sum=0;for(let i=1;i<t.length;i++)sum+=(t[i]-t[i-1])*(v[i]+v[i-1])/2;return sum/duration;};
export function nativeMean(rows:Rows,start:number,end:number){const w=window(rows,start,end);return w.values.map(v=>integralMean(v,w.time,w.duration));}
export function rotate(v:number[],R:number[][]){return R.map(row=>row[0]*v[0]+row[1]*v[1]+row[2]*v[2]);}
export function rotation(rx:number,ry:number,rz:number){
 if(![rx,ry,rz].every(finite))fail('Non-finite rotation');const [x,y,z]=[rx,ry,rz].map(v=>v*Math.PI/180),[cx,sx,cy,sy,cz,sz]=[Math.cos(x),Math.sin(x),Math.cos(y),Math.sin(y),Math.cos(z),Math.sin(z)];
 return [[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]];
}
export function rotateColumns(c:Float64Array[],R:number[][]){if(c.length!==3)fail('Three vector axes required');return R.map(row=>Float64Array.from(c[0],(v,i)=>row[0]*v+row[1]*c[1][i]+row[2]*c[2][i]));}
export function nativeRms(rows:Rows,start:number,end:number,R?:number[][]){
 const w=window(rows,start,end);let values=w.values.map(v=>Float64Array.from(v,x=>x-v[0]));if(R)values=rotateColumns(values,R);
 return values.map(v=>{const mu=integralMean(v,w.time,w.duration);let sum=0;for(let i=1;i<v.length;i++){const a=v[i-1]-mu,b=v[i]-mu;sum+=(w.time[i]-w.time[i-1])*(a*a+a*b+b*b)/3;}return Math.sqrt(Math.max(0,sum/w.duration));});
}
type Sos=[number,number,number,number,number];
export function butter4(cutoff:number,fs:number):Sos[]{
 if(!(0<cutoff&&cutoff<fs/2))fail('Invalid Butterworth cutoff');
 const k=Math.tan(Math.PI*cutoff/fs),qs=[1/(2*Math.cos(Math.PI/8)),1/(2*Math.cos(3*Math.PI/8))];
 const sections=qs.map(q=>{const den=1+k/q+k*k,b=k*k/den;return [b,2*b,b,2*(k*k-1)/den,(1-k/q+k*k)/den] as Sos;});
 // scipy.signal.butter SOS uses the total gain in the first section.
 const g=sections[0][0]*sections[1][0];sections[0][0]=g;sections[0][1]=2*g;sections[0][2]=g;sections[1][0]=1;sections[1][1]=2;sections[1][2]=1;
 return sections;
}
function filter(sos:Sos[],input:Float64Array){
 let v=input,scale=input[0];
 for(const [b0,b1,b2,a1,a2] of sos){const dc=(b0+b1+b2)/(1+a1+a2);let z0=(dc-b0)*scale,z1=(b2-a2*dc)*scale;const out=new Float64Array(v.length);
  for(let i=0;i<v.length;i++){const x=v[i],y=b0*x+z0;z0=b1*x-a1*y+z1;z1=b2*x-a2*y;out[i]=y;}v=out;scale*=dc;
 }return v;
}
export function zeroPhaseButterworth(signal:Float64Array,cutoff:number,fs:number){
 const pad=Math.min(15,signal.length-1);if(signal.length<16)fail('Insufficient native rate or record for filtering');const ext=new Float64Array(signal.length+2*pad);
 for(let i=0;i<pad;i++){ext[i]=2*signal[0]-signal[pad-i];ext[pad+signal.length+i]=2*signal[signal.length-1]-signal[signal.length-2-i];}ext.set(signal,pad);
 const sos=butter4(cutoff,fs),forward=filter(sos,ext);forward.reverse();const backwards=filter(sos,forward);backwards.reverse();const out=backwards.slice(pad,pad+signal.length);if(out.some(v=>!finite(v)))fail('Nonfinite filtering result');return out;
}
export function resampleHistories(histories:Rows[],burn:number,fs:number,cutoff:number){
 if(![burn,fs,cutoff].every(finite)||burn<0||!(0<cutoff&&cutoff<fs/2))fail('Cutoff must be strictly below target Nyquist');
 if(!histories.length||histories.length>64||histories.reduce((n,d)=>n+d.length,0)>LIMITS.rows)fail('Raw history row quota exceeded');
 const trimmed=histories.map(d=>validateRows(d).filter(r=>r[0]>=burn));if(trimmed.some(d=>d.length<16))fail('Insufficient history after burn-in');
 const t0=Math.max(...trimmed.map(d=>d[0][0])),t1=Math.min(...trimmed.map(d=>d[d.length-1][0]));
 const count=Math.floor((t1-t0)*fs+1e-9)+1;if(count<16)fail('Insufficient common history after burn-in');const width=trimmed.reduce((n,d)=>n+d[0].length-1,0);
 if(count>LIMITS.target||count*width>LIMITS.values)fail('Target history size exceeds browser quota');const target=range(t0,1/fs,count);
 const result:Processed[]=[];
 for(const d of trimmed){let maxGap=0;for(let i=1;i<d.length;i++)maxGap=Math.max(maxGap,d[i][0]-d[i-1][0]);const nativeFs=1/maxGap;
  if(nativeFs<fs*(1-1e-6))fail('Requested target rate exceeds supported raw rate');
  const end=d[d.length-1][0],rawCount=Math.floor((end-d[0][0])*nativeFs+1e-9)+1,actualFs=(rawCount-1)/(end-d[0][0]);if(actualFs<=2*cutoff||rawCount<16)fail('Insufficient native rate or record for filtering');
  if(rawCount>LIMITS.target||rawCount*(d[0].length-1)>LIMITS.values)fail('Uniform native grid exceeds browser quota');
  const uniform=range(d[0][0],(end-d[0][0])/(rawCount-1),rawCount);uniform[rawCount-1]=end;
  const rawX=col(d,0),fluct:Float64Array[]=[];for(let k=1;k<d[0].length;k++){const native=col(d,k);if(native.every(x=>x===native[0])){fluct.push(new Float64Array(count));continue;}const y=interp(rawX,native,uniform);const filtered=zeroPhaseButterworth(y,cutoff,actualFs),v=interp(uniform,filtered,target),mu=mean(v);for(let i=0;i<v.length;i++)v[i]-=mu;fluct.push(v);}
  result.push({mean:nativeMean(d,target[0],target[target.length-1]),fluct,nativeFs});
 }return {target,result};
}
function radixFFT(re:Float64Array,im:Float64Array,inverse=false){
 const n=re.length;for(let i=1,j=0;i<n;i++){let k=n>>1;for(;j&k;k>>=1)j^=k;j^=k;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
 for(let len=2;len<=n;len*=2){const angle=(inverse?2:-2)*Math.PI/len,wr0=Math.cos(angle),wi0=Math.sin(angle);for(let start=0;start<n;start+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const a=start+j,b=a+len/2,vr=re[b]*wr-im[b]*wi,vi=re[b]*wi+im[b]*wr;re[b]=re[a]-vr;im[b]=im[a]-vi;re[a]+=vr;im[a]+=vi;const w=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=w;}}}
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}
function fft(x:Float64Array){
 const n=x.length;if(n<2||n>LIMITS.fft)fail('FFT size limit');if((n&(n-1))===0){const re=x.slice(),im=new Float64Array(n);radixFFT(re,im);return {re,im};}
 let m=1;while(m<2*n-1)m*=2;const ar=new Float64Array(m),ai=new Float64Array(m),br=new Float64Array(m),bi=new Float64Array(m);
 for(let i=0;i<n;i++){const theta=Math.PI*((i*i)%(2*n))/n,c=Math.cos(theta),s=Math.sin(theta);ar[i]=x[i]*c;ai[i]=-x[i]*s;br[i]=c;bi[i]=s;if(i){br[m-i]=c;bi[m-i]=s;}}
 radixFFT(ar,ai);radixFFT(br,bi);for(let i=0;i<m;i++){const a=ar[i]*br[i]-ai[i]*bi[i],b=ar[i]*bi[i]+ai[i]*br[i];ar[i]=a;ai[i]=b;}radixFFT(ar,ai,true);
 const re=new Float64Array(n),im=new Float64Array(n);for(let i=0;i<n;i++){const theta=Math.PI*((i*i)%(2*n))/n,c=Math.cos(theta),s=Math.sin(theta);re[i]=ar[i]*c+ai[i]*s;im[i]=ai[i]*c-ar[i]*s;}return {re,im};
}
function welch(x:Float64Array,fs:number,n:number,y?:Float64Array){
 if(n<2||n>x.length||n>LIMITS.fft||y&&y.length!==x.length)fail('Invalid Welch record');const w=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n)),scale=1/(fs*w.reduce((s,v)=>s+v*v,0)),bins=Math.floor(n/2)+1,step=n-Math.floor(n/2),p=new Float64Array(bins),q=new Float64Array(bins),cr=new Float64Array(bins),ci=new Float64Array(bins);let segments=0;
 function window(v:Float64Array,at:number){const a=v.slice(at,at+n),mu=mean(a);for(let i=0;i<n;i++)a[i]=(a[i]-mu)*w[i];return fft(a);}
 for(let at=0;at+n<=x.length;at+=step){const a=window(x,at),b=y?window(y,at):null;segments++;for(let k=0;k<bins;k++){const s=scale*(k===0||n%2===0&&k===n/2?1:2);p[k]+=s*(a.re[k]**2+a.im[k]**2);if(b){q[k]+=s*(b.re[k]**2+b.im[k]**2);cr[k]+=s*(a.re[k]*b.re[k]+a.im[k]*b.im[k]);ci[k]+=s*(a.re[k]*b.im[k]-a.im[k]*b.re[k]);}}}
 for(let k=0;k<bins;k++){p[k]/=segments;q[k]/=segments;cr[k]/=segments;ci[k]/=segments;}return {freq:range(0,fs/n,bins),p,q,cr,ci,segments};
}
export function spectrum(y:Float64Array,fs:number){
 const n=Math.min(1024,y.length),w=welch(y,fs,n),df=fs/n,r=rms(y);let peak=1,total=0;for(let i=0;i<w.p.length;i++){total+=w.p[i];if(i>0&&w.p[i]>w.p[peak])peak=i;}
 return {freq_hz:Array.from(w.freq),psd:Array.from(w.p),peak_freq_hz:r>1e-14?w.freq[peak]:null,resolution_hz:df,rms:r,integrated_psd:total*df};
}
export function coherenceSpectrum(x:Float64Array,y:Float64Array,fs:number,n:number){
 const w=welch(x,fs,n,y);return {frequency:w.freq,coherence:Float64Array.from(w.p,(p,i)=>p>0&&w.q[i]>0?(w.cr[i]**2+w.ci[i]**2)/(p*w.q[i]):NaN),phase:Float64Array.from(w.cr,(v,i)=>Math.atan2(w.ci[i],v)*180/Math.PI),segments:w.segments};
}
