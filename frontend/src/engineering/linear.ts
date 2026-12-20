export function zeros(n:number){return new Float64Array(n);}
export function dot(a:Float64Array,b:Float64Array){let v=0;for(let i=0;i<a.length;i++)v+=a[i]*b[i];return v;}
export function multiply(a:Float64Array[],x:Float64Array){return Float64Array.from(a,r=>dot(r,x));}
export function cholesky(a:Float64Array[]){
  const n=a.length,l=Array.from({length:n},()=>zeros(n));
  for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
    let s=a[i][j];for(let k=0;k<j;k++)s-=l[i][k]*l[j][k];
    if(i===j){if(!(s>0))throw Error("Non-positive stiffness matrix");l[i][j]=Math.sqrt(s);}
    else l[i][j]=s/l[j][j];
  }
  return (rhs:Float64Array)=>{
    const y=zeros(n),x=zeros(n);
    for(let i=0;i<n;i++){let s=rhs[i];for(let j=0;j<i;j++)s-=l[i][j]*y[j];y[i]=s/l[i][i];}
    for(let i=n-1;i>=0;i--){let s=y[i];for(let j=i+1;j<n;j++)s-=l[j][i]*x[j];x[i]=s/l[i][i];}
    return x;
  };
}
export function firstMode(k:Float64Array[],m:Float64Array[], tolerance:number, max:number){
  const solve=cholesky(k);let x=new Float64Array(k.length).fill(1),lam=0,residual=Infinity,iterations=0;
  for(;iterations<max;iterations++){
    x=solve(multiply(m,x));
    const scale=Math.sqrt(dot(x,multiply(m,x)));
    for(let i=0;i<x.length;i++)x[i]/=scale;
    const mx=multiply(m,x),kx=multiply(k,x);
    lam=dot(x,kx)/dot(x,mx);
    const r=Float64Array.from(kx,(a,i)=>a-lam*mx[i]);
    residual=Math.sqrt(dot(r,r))/Math.max(Math.sqrt(dot(kx,kx)),1e-30);
    if(residual<=tolerance)break;
  }
  return {x,lambda:lam,residual,iterations:Math.min(max,iterations+1),solve};
}
