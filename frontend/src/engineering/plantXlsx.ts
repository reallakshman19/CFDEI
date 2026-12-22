// Bounded data-only OOXML workbook reader. No macros, evaluation, external data, or styles.
import {BATCH_LIMITS,type TableRow} from './plantBatch.ts';
const dec=new TextDecoder('utf-8',{fatal:true});
const fail=(m:string):never=>{throw Error('XLSX: '+m);};
const u16=(v:DataView,o:number)=>v.getUint16(o,true),u32=(v:DataView,o:number)=>v.getUint32(o,true);
type Entry={name:string;method:number;flags:number;compressed:number;size:number;offset:number;crc:number};
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(bytes:Uint8Array){let crc=0xffffffff;for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];return (crc^0xffffffff)>>>0;}
function zip(buffer:ArrayBuffer){
 const b=new Uint8Array(buffer),v=new DataView(buffer);if(b.length<22||b.length>BATCH_LIMITS.fileBytes)fail('compressed size limit');
 let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(u32(v,i)===0x06054b50&&i+22+u16(v,i+20)===b.length){end=i;break;}
 if(end<0)fail('missing ZIP directory');if(u16(v,end+4)||u16(v,end+6)||u16(v,end+8)!==u16(v,end+10))fail('multi-volume ZIP is unsupported');
 const count=u16(v,end+10),dirSize=u32(v,end+12),dir=u32(v,end+16);if(!count||count>512||dir+dirSize!==end)fail('invalid or oversized ZIP directory (ZIP64 unsupported)');
 const entries=new Map<string,Entry>();let p=dir,total=0;
 for(let i=0;i<count;i++){
  if(p+46>end||u32(v,p)!==0x02014b50)fail('bad directory entry');
  const flags=u16(v,p+8),method=u16(v,p+10),crc=u32(v,p+16),compressed=u32(v,p+20),size=u32(v,p+24),n=u16(v,p+28),extra=u16(v,p+30),comment=u16(v,p+32),offset=u32(v,p+42);
  if((flags&1)||![0,8].includes(method)||u16(v,p+34)||[compressed,size,offset].includes(0xffffffff)||p+46+n+extra+comment>end)fail('encrypted, ZIP64 or unsupported ZIP entry');
  const name=dec.decode(b.subarray(p+46,p+46+n));if(!name||name.startsWith('/')||name.includes('\\')||name.split('/').some(part=>part==='..'||part==='.')||entries.has(name))fail('invalid or duplicate ZIP path');
  if(/(^|\/)vbaProject\.bin$|(^|\/)externalLinks\//i.test(name))fail('macros and external workbook links are not accepted');
  total+=size;if(total>BATCH_LIMITS.expandedBytes||size>BATCH_LIMITS.expandedBytes)fail('expanded workbook exceeds 16 MiB limit');
  if(offset+30>dir||u32(v,offset)!==0x04034b50||u16(v,offset+8)!==method||u16(v,offset+6)!==flags)fail('invalid ZIP local header');
  const localNameLen=u16(v,offset+26),localExtraLen=u16(v,offset+28),start=offset+30+localNameLen+localExtraLen;
  if(start+compressed>dir||dec.decode(b.subarray(offset+30,offset+30+localNameLen))!==name||start>dir)fail('ZIP entry bounds or name mismatch');
  entries.set(name,{name,method,flags,compressed,size,offset:start,crc});p+=46+n+extra+comment;
 }
 if(p!==end)fail('ZIP directory size mismatch');
 async function xml(name:string,optional=false){const e=entries.get(name);if(!e){if(optional)return null;fail('missing '+name);}
  const x=e!;const raw=b.subarray(x.offset,x.offset+x.compressed);let bytes:Uint8Array;
  if(x.method===0)bytes=raw;else{
   if(typeof DecompressionStream==='undefined')fail('browser lacks deflate support');
   const reader=new Blob([new Uint8Array(raw)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let length=0;const chunks:Uint8Array[]=[];
   try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>x.size||length>BATCH_LIMITS.expandedBytes){await reader.cancel();fail('ZIP expanded data exceeds declared limit');}chunks.push(value);}}finally{reader.releaseLock();}
   bytes=new Uint8Array(length);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
  }
  if(bytes.length!==x.size||crc32(bytes)!==x.crc)fail('ZIP entry size or CRC mismatch');const text=dec.decode(bytes);
  if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(text))fail('DTD or entity declarations not allowed');const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror')||doc.doctype)fail('malformed XML '+name);return doc;
 }
 return {xml};
}
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkgNs='http://schemas.openxmlformats.org/package/2006/relationships';
const elements=(e:Document|Element,ns:string,tag:string)=>Array.from(e.getElementsByTagNameNS(ns,tag));
const direct=(e:Element,tag:string)=>Array.from(e.children).filter(c=>c.namespaceURI===main&&c.localName===tag);
function richText(e:Element){return Array.from(e.children).flatMap(c=>c.namespaceURI!==main?[]:c.localName==='t'?[c.textContent??'']:c.localName==='r'?direct(c,'t').map(t=>t.textContent??''):[]).join('');}
export type Workbook={sheets:{name:string;path:string}[];read:(name:string)=>Promise<TableRow[]>};
export async function openWorkbook(buffer:ArrayBuffer):Promise<Workbook>{
 const archive=zip(buffer);const book=(await archive.xml('xl/workbook.xml'))!,rels=(await archive.xml('xl/_rels/workbook.xml.rels'))!;
 if(book.documentElement.namespaceURI!==main||book.documentElement.localName!=='workbook')fail('unsupported workbook dialect');
 const targets=new Map<string,{target:string;type:string}>();for(const r of elements(rels,pkgNs,'Relationship')){
  if(r.getAttribute('TargetMode')==='External')fail('external workbook relationships are not accepted');
  const id=r.getAttribute('Id')??'',target=r.getAttribute('Target')??'',type=r.getAttribute('Type')??'';if(!id||targets.has(id))fail('invalid relationship ID');targets.set(id,{target,type});
 }
 const sheets=elements(book,main,'sheet').filter(s=>!s.getAttribute('state')||s.getAttribute('state')==='visible').map(s=>{
  const name=s.getAttribute('name')??'',r=targets.get(s.getAttributeNS(relNs,'id')??'');if(!name||!r||!r.type.endsWith('/worksheet'))fail('non-worksheet or missing sheet relation');
  const target=r!.target.startsWith('/')?r!.target.slice(1):'xl/'+r!.target;
  if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(target))fail('unsupported worksheet path');return {name,path:target};
 });if(!sheets.length||sheets.length>30||new Set(sheets.map(s=>s.name)).size!==sheets.length)fail('selectable visible worksheet count/name limit');
 const styleDoc=await archive.xml('xl/styles.xml',true),dateStyles=new Set<number>();
 if(styleDoc){const custom=new Map(elements(styleDoc,main,'numFmt').map(e=>[Number(e.getAttribute('numFmtId')),e.getAttribute('formatCode')??'']));const xfs=elements(styleDoc,main,'cellXfs')[0];if(xfs)for(const [i,xf] of direct(xfs,'xf').entries()){const id=Number(xf.getAttribute('numFmtId')??'0'),fmt=custom.get(id)??'';const plain=fmt.replace(/"[^"]*"|\\.|\[[^\]]*\]/g,'');if(id>=14&&id<=22||id>=27&&id<=36||id>=45&&id<=47||id>=50&&id<=58||/[ymdhs]/i.test(plain))dateStyles.add(i);}}
 let strings:string[]|undefined;
 async function shared(){if(strings)return strings;const doc=await archive.xml('xl/sharedStrings.xml',true);strings=doc?elements(doc,main,'si').map(richText):[];if(strings.length>BATCH_LIMITS.cells||strings.some(s=>s.length>BATCH_LIMITS.cellChars))fail('shared string limit');return strings;}
 async function read(name:string){const sheet=sheets.find(s=>s.name===name);if(!sheet)fail('select a visible worksheet');const doc=(await archive.xml(sheet!.path))!;
  if(doc.documentElement.namespaceURI!==main||doc.documentElement.localName!=='worksheet')fail('invalid worksheet');if(elements(doc,main,'mergeCell').length)fail('merged cells unsupported; use one header and each row independently');
  const rows:TableRow[]=[];let count=0,previous=0;
  for(const row of elements(doc,main,'row')){const n=Number(row.getAttribute('r'));if(!Number.isSafeInteger(n)||n<=previous||n<1||n>1048576)fail('invalid worksheet row identity');previous=n;
   const cells:string[]=[],formulas:number[]=[],errors:number[]=[],seen=new Set<number>();
   for(const c of direct(row,'c')){if(++count>BATCH_LIMITS.cells)fail('worksheet cell count limit');const address=c.getAttribute('r')??'',m=/^([A-Z]{1,3})(\d+)$/.exec(address);if(!m||Number(m[2])!==n)fail('invalid worksheet cell address');let col=0;for(const a of m![1])col=col*26+a.charCodeAt(0)-64;col--;
    const value=direct(c,'v')[0]?.textContent??'',type=c.getAttribute('t')??'n';const formula=direct(c,'f').length>0;if(formula)formulas.push(col);if(seen.has(col))fail('duplicate worksheet cell');seen.add(col);
    if(col>=BATCH_LIMITS.columns){if(value||formula||direct(c,'is').length)fail('worksheet column limit');continue;}
    let string='';if(type==='s'){const list=await shared();if(!/^\d+$/.test(value)||Number(value)>=list.length)fail('invalid shared string index');string=list[Number(value)];}
    else if(type==='inlineStr')string=direct(c,'is')[0]?richText(direct(c,'is')[0]):'';
    else if(type==='b')string=value==='1'?'TRUE':value==='0'?'FALSE':fail('invalid boolean cell');
    else if(['n','str'].includes(type)){string=value;if(value&&dateStyles.has(Number(c.getAttribute('s')??'0')))errors.push(col);}
    else if(type==='e'||type==='d'){errors.push(col);string=value;}
    else fail('unsupported cell type');
    if(string.length>BATCH_LIMITS.cellChars)fail('worksheet cell length limit');cells[col]=string;
   }
   if(cells.some(s=>s?.trim())||formulas.length||errors.length){rows.push({number:n,cells:Array.from(cells,x=>x??''),formulaColumns:formulas,cellErrors:errors});if(rows.length>BATCH_LIMITS.rows+1)fail('worksheet row limit');}
  }
  return rows;
 }
 return {sheets,read};
}
