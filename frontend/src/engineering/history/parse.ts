import {validateRows,mergeRestarts,LIMITS,type Rows} from './math.ts';
const decoder=new TextDecoder('utf-8',{fatal:true});
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const fail=(s:string):never=>{throw Error(s);};
const number=(s:string)=>{if(!decimal.test(s)||!Number.isFinite(Number(s)))fail('Invalid numeric history field');return Number(s);};
function lines(bytes:Uint8Array){if(bytes.byteLength>LIMITS.bytes)fail('History byte quota exceeded');return decoder.decode(bytes).split(/\r?\n/);}
const legacy1='(pressure viscous porous)',legacy2='forces(pressure viscous porous) moment(pressure viscous porous)';
const flat=['total','pressure','viscous'].flatMap(a=>['x','y','z'].map(b=>a+'_'+b)),porous=['porous_x','porous_y','porous_z'];
export type ForceData={rows:Rows;moments:Rows|null};
export function parseForce(bytes:Uint8Array):ForceData{
 let header='',legacy=true;const rows:Rows=[],moments:Rows=[];
 for(const raw of lines(bytes)){const line=raw.trim();if(!line)continue;if(line.startsWith('#')){if(/^#\s*Time\b/i.test(line))header=line.toLowerCase().replace(/^#\s*time\s*/,'').trim().replace(/\s+/g,' ');continue;}
  if(rows.length>=LIMITS.rows)fail('Raw history row quota exceeded');const timeText=line.split(/\s+/)[0],time=number(timeText),rest=line.slice(timeText.length).trim();const vectors=[...rest.matchAll(/\(([^()]*)\)/g)];
  let data:number[][],groups:number;
  if(vectors.length){
   if(rest.replace(/\([^()]*\)/g,'').trim())fail('Malformed parenthesized force record');
   data=vectors.map(m=>m[1].trim().split(/\s+/).map(number));
   if(header===legacy1||header===legacy2){if(data.length!==6||data.some(v=>v.length!==3))fail('Invalid legacy force/moment vectors');rows.push([time,...[0,1,2].map(k=>data[0][k]+data[1][k]+data[2][k])]);moments.push([time,...[0,1,2].map(k=>data[3][k]+data[4][k]+data[5][k])]);continue;}
   if(!['total_x total_y total_z','total pressure viscous','total pressure viscous porous'].includes(header))fail('Unsupported parenthesized force header');
   groups=header==='total_x total_y total_z'?1:header.split(' ').length;
  }else{
   const cols=header.split(' ');if(header!==flat.join(' ')&&header!==[...flat,...porous].join(' '))fail('Unsupported flat force header');
   const values=rest.split(/\s+/).map(number);groups=cols.length/3;if(values.length!==cols.length)fail('Wrong number of flat force columns');data=Array.from({length:groups},(_,i)=>values.slice(i*3,i*3+3));
  }
  if(data.length!==groups||data.some(v=>v.length!==3))fail('Invalid force vectors');
  if(groups>1)for(let k=0;k<3;k++){const vs=data.slice(1).map(v=>v[k]);if(Math.abs(data[0][k]-vs.reduce((a,b)=>a+b,0))>2e-5*vs.reduce((a,b)=>a+Math.abs(b),0)+1e-10)fail('Total force does not equal components');}
  legacy=false;rows.push([time,...data[0]]);
 }
 return {rows:validateRows(rows,4),moments:legacy?validateRows(moments,4):null};
}
export function parseProbe(bytes:Uint8Array):Rows{
 const rows:Rows=[];let probeCount:number|undefined;
 for(const raw of lines(bytes)){const s=raw.trim();if(!s)continue;if(s.startsWith('#')){const header=/^#\s*Time\s+(.+)$/i.exec(s);if(header){const indices=header[1].trim().split(/\s+/);if(indices.every((x,i)=>x===String(i))&&indices.length<=9)probeCount=indices.length;else if(indices.length>1)fail('Ambiguous multi-probe pressure header');}continue;}
  if(rows.length>=LIMITS.rows)fail('Raw history row quota exceeded');const v=s.split(/\s+/);if(v.length<2||v.length>10||v.length>2&&probeCount!==v.length-1||probeCount!==undefined&&probeCount!==v.length-1)fail('Expected one scalar pressure probe or explicit sequential multi-probe header in Pa');rows.push(v.map(number));}
 return validateRows(rows);
}
export function parseDisplacement(bytes:Uint8Array){const data=lines(bytes).filter(l=>l.trim());const header=data.shift()?.trim().split(',');if(!header||!['time_s,ux_m,uy_m','time_s,ux_m,uy_m,uz_m'].includes(header.join(',')))fail('Expected normalized CalculiX tip CSV: time_s,ux_m,uy_m[,uz_m]');const rows:Rows=[];for(const line of data){if(rows.length>=LIMITS.rows)fail('Raw history row quota exceeded');const v=line.split(',').map(s=>number(s.trim()));rows.push(v);}return {rows:validateRows(rows,header!.length),axes:header!.slice(1)};}
export type Segment={path:string;kind:'force'|'moment'|'pressure'|'tip';region?:string|null;start:number;source:string};
export function forceGroup(files:Map<string,Uint8Array>,segments:Segment[],region:string){
 const f=segments.filter(s=>s.kind==='force'&&s.region===region).map(s=>({start:s.start,...parseForce(files.get(s.path)!)}));const rows=mergeRestarts(f);
 const momentSegs=segments.filter(s=>s.kind==='moment'&&s.region===region);
 let moment:Rows|null=null,note='Moment unavailable; no invented moment or rotational FEA load.';
 try{if(momentSegs.length)moment=mergeRestarts(momentSegs.map(s=>({start:s.start,rows:parseForce(files.get(s.path)!).rows})));else if(f.every(s=>s.moments))moment=mergeRestarts(f.map(s=>({start:s.start,rows:s.moments!})));}catch(e){note='Moment unavailable or incompatible: '+String(e);}
 return {rows,moment,note};
}
export function mergeRestartsForPressure(files:Map<string,Uint8Array>,segments:Segment[]){return mergeRestarts(segments.map(s=>({start:s.start,rows:parseProbe(files.get(s.path)!)})));}
