// Purposefully small STORE-only ZIP protocol for exact local job/result archives.
// No extraction to disk, compression bombs, ZIP64, paths outside approved grammar or execution.
const limit=64*1024**2,encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
export function crc32(b:Uint8Array){let c=0xffffffff;for(const x of b)c=(c>>>8)^table[(c^x)&255];return(c^0xffffffff)>>>0;}
const pathOK=(n:string)=>/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(n)&&n.length<=240&&n.split('/').every(x=>x!=='.'&&x!=='..'&& !['__proto__','constructor','prototype'].includes(x));
const fail=(s:string):never=>{throw Error('Bundle ZIP: '+s);};
export function storeZip(files:Map<string,Uint8Array>){
 if(!files.size||files.size>128)fail('entry limit');let bytes=22;const list=[...files].map(([name,data])=>{if(!pathOK(name))fail('unsafe path');const n=encoder.encode(name);bytes+=30+46+2*n.length+data.length;return {n,data,crc:crc32(data),offset:0};});if(bytes>limit)fail('64 MiB limit');
 const out=new Uint8Array(bytes),v=new DataView(out.buffer);let p=0;
 const w16=(o:number,x:number)=>v.setUint16(o,x,true),w32=(o:number,x:number)=>v.setUint32(o,x,true);
 for(const e of list){e.offset=p;w32(p,0x04034b50);w16(p+4,20);w16(p+12,0x21);w32(p+14,e.crc);w32(p+18,e.data.length);w32(p+22,e.data.length);w16(p+26,e.n.length);out.set(e.n,p+30);out.set(e.data,p+30+e.n.length);p+=30+e.n.length+e.data.length;}
 const dir=p;
 for(const e of list){w32(p,0x02014b50);w16(p+4,20);w16(p+6,20);w16(p+14,0x21);w32(p+16,e.crc);w32(p+20,e.data.length);w32(p+24,e.data.length);w16(p+28,e.n.length);w32(p+42,e.offset);out.set(e.n,p+46);p+=46+e.n.length;}
 w32(p,0x06054b50);w16(p+8,list.length);w16(p+10,list.length);w32(p+12,p-dir);w32(p+16,dir);return out;
}
export function readStoredZip(buffer:ArrayBuffer){
 const b=new Uint8Array(buffer),v=new DataView(buffer);if(b.length<22||b.length>limit)fail('64 MiB limit');const u16=(p:number)=>v.getUint16(p,true),u32=(p:number)=>v.getUint32(p,true),end=b.length-22;
 if(u32(end)!==0x06054b50||u16(end+20)!==0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail('unsupported ZIP ending');
 const count=u16(end+10),dir=u32(end+16);if(!count||count>128||dir+u32(end+12)!==end)fail('invalid directory');
 let p=dir;const files=new Map<string,Uint8Array>(),intervals:{start:number;end:number}[]=[];
 for(let i=0;i<count;i++){
  if(p+46>end||u32(p)!==0x02014b50)fail('directory header');const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),size=u32(p+24),comp=u32(p+20),nl=u16(p+28),extra=u16(p+30),comment=u16(p+32),offset=u32(p+42),mode=u32(p+38)>>>16;
  if(flags!==0||method!==0||size!==comp||u16(p+34)||extra||comment||p+46+nl>end||(mode&0xf000)!==0&&(mode&0xf000)!==0x8000)fail('unsupported ZIP entry (STORE regular files only)');
  const name=decoder.decode(b.subarray(p+46,p+46+nl));if(!pathOK(name)||files.has(name))fail('unsafe or duplicate path');
  if(offset+30>dir||u32(offset)!==0x04034b50||u16(offset+6)!==flags||u16(offset+8)!==method||u32(offset+14)!==crc||u32(offset+18)!==size||u32(offset+22)!==size||u16(offset+26)!==nl||u16(offset+28))fail('local header mismatch');
  const start=offset+30+nl,stop=start+size;if(stop>dir||decoder.decode(b.subarray(offset+30,start))!==name)fail('entry bounds/name mismatch');
  const data=b.subarray(start,stop);if(crc32(data)!==crc)fail('CRC mismatch');files.set(name,data);intervals.push({start:offset,end:stop});p+=46+nl;
 }
 if(p!==end)fail('directory length mismatch');intervals.sort((a,b)=>a.start-b.start);let expected=0;for(const r of intervals){if(r.start!==expected)fail('overlap or hidden bytes');expected=r.end;}if(expected!==dir)fail('unexpected data before directory');
 return files;
}
