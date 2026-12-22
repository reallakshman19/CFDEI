// Bounded inert ZIP import: no filesystem writes or executable payloads.
import {crc32} from '../engineering/nativeBundleZip.ts';
const MAX=32*1024*1024,decoder=new TextDecoder('utf-8',{fatal:true});
const fail=(s:string):never=>{throw Error('Catalog ZIP: '+s);};
export async function readCatalogZip(buffer:ArrayBuffer){
 const b=new Uint8Array(buffer),v=new DataView(buffer),u16=(o:number)=>v.getUint16(o,true),u32=(o:number)=>v.getUint32(o,true);
 if(b.length<22||b.length>MAX)fail('32 MiB size limit'); const end=b.length-22;
 if(u32(end)!==0x06054b50||u16(end+20)||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail('unsupported ZIP ending');
 const count=u16(end+10),dir=u32(end+16);if(!count||count>128||dir+u32(end+12)!==end)fail('invalid directory');
 let p=dir,total=0;const out=new Map<string,Uint8Array>(), intervals:{start:number;end:number}[]=[];
 for(let i=0;i<count;i++){
  if(p+46>end||u32(p)!==0x02014b50)fail('directory header');
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),size=u32(p+24),nl=u16(p+28),extra=u16(p+30),comment=u16(p+32),offset=u32(p+42),mode=u32(p+38)>>>16;
  if((flags&~0x800)!==0||![0,8].includes(method)||u16(p+34)||extra||comment||p+46+nl>end||![0,0x8000].includes(mode&0xf000))fail('unsupported ZIP entry; use plain STORE or deflate, regular files');
  const name=decoder.decode(b.subarray(p+46,p+46+nl));
  if(!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(name)||name.length>240||name.split('/').some(x=>['.','..','__proto__','constructor','prototype'].includes(x))||out.has(name))fail('unsafe or duplicate path');
  if(offset+30>dir||u32(offset)!==0x04034b50||u16(offset+6)!==flags||u16(offset+8)!==method||u32(offset+14)!==crc||u32(offset+18)!==compressed||u32(offset+22)!==size||u16(offset+26)!==nl||u16(offset+28))fail('local header mismatch');
  const start=offset+30+nl,stop=start+compressed;if(stop>dir||decoder.decode(b.subarray(offset+30,start))!==name)fail('entry bounds/name mismatch');
  total+=size;if(total>MAX||size>MAX)fail('expanded limit');
  let data:Uint8Array;const raw=b.subarray(start,stop);
  if(method===0){if(compressed!==size)fail('STORE size mismatch');data=raw.slice();}
  else{
   if(typeof DecompressionStream==='undefined')fail('deflate unsupported by this browser');
   const reader=new Blob([new Uint8Array(raw)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
   data=new Uint8Array(size);let at=0;try{while(true){const {done,value}=await reader.read();if(done)break;if(at+value.length>size){await reader.cancel();fail('deflate expands beyond declared size');}data.set(value,at);at+=value.length;}}finally{reader.releaseLock();}if(at!==size)fail('deflate size mismatch');
  }
  if(crc32(data)!==crc)fail('CRC mismatch');out.set(name,data);intervals.push({start:offset,end:stop});p+=46+nl;
 }
 if(p!==end)fail('directory length mismatch');intervals.sort((a,b)=>a.start-b.start);let next=0;for(const e of intervals){if(e.start!==next)fail('overlap or hidden bytes');next=e.end;}if(next!==dir)fail('hidden bytes');
 return out;
}
