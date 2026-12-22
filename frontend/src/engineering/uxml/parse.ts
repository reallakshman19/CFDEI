import {fail,isRecord,normalizeGraph,sections,xmlTags,UXML_SCHEMA,UXML_PROFILE,MAX_UXML_BYTES,type RawGraph,type RawRecord,type GeometryDraft,type Source} from "./model.ts";
export const maxFileBytes=MAX_UXML_BYTES;
const dangerous=new Set(["__proto__","constructor","prototype"]);
function checkedJson(text:string,id:string):RawRecord{
 let value:unknown;try{value=JSON.parse(text);}catch{fail("JSON_INVALID",id,"data","Provide a valid JSON object attribute");}
 if(!isRecord(value))fail("JSON_NOT_OBJECT",id,"data","Provide a JSON object attribute");
 // Bound nesting and reject dangerous keys/nonfinite numeric literals before use.
 const stack:[unknown,number][]=[[value,0]];let visited=0;
 while(stack.length){const [v,depth]=stack.pop()!;if(++visited>1_000_000||depth>64)fail("JSON_LIMIT",id,"data","Reduce record size or nesting");
   if(typeof v==="number"&&!Number.isFinite(v))fail("NUMBER_NONFINITE",id,"data","Use finite numbers");
   if(Array.isArray(v))for(const child of v)stack.push([child,depth+1]);
   else if(isRecord(v))for(const [key,child] of Object.entries(v)){if(dangerous.has(key))fail("JSON_UNSAFE_KEY",id,key,"Remove reserved property");stack.push([child,depth+1]);}
 }
 return value;
}
export function decodeUxml(text:string):{graph:RawGraph;unknownXml:string[]}{
 if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(text))fail("XML_DTD_FORBIDDEN","","xml","DTD and entity declarations are not accepted");
 const doc=new DOMParser().parseFromString(text,"application/xml");
 if(doc.querySelector("parsererror")||doc.doctype)fail("XML_INVALID","","xml","Provide well-formed UXML without DTD");
 const root=doc.documentElement;
 if(root.tagName!=="UXML"||root.namespaceURI)fail("ROOT_UNSUPPORTED","","xml","Use the unnamespaced UXML root");
 const schemaVersion=root.getAttribute("schemaVersion")??"",profile=root.getAttribute("profile")??"";
 if(schemaVersion!==UXML_SCHEMA||profile!==UXML_PROFILE)fail("DIALECT_UNSUPPORTED","","schema/profile","Use uxml-topology-v1 UXML-TOPOLOGY-FULL");
 const unknownXml:string[]=[];
 const xml=(e:Element)=>new XMLSerializer().serializeToString(e);
 if(Array.from(root.attributes).some(a=>!["schemaVersion","profile"].includes(a.name)))unknownXml.push("Unknown root attribute(s): "+Array.from(root.attributes).filter(a=>!["schemaVersion","profile"].includes(a.name)).map(a=>a.name+"="+a.value).join("; "));
 const children=Array.from(root.children),seen=new Set<string>();
 for(const child of children){if(seen.has(child.tagName))fail("XML_DUPLICATE_SECTION","",child.tagName,"Only one of each section is allowed");seen.add(child.tagName);}
 const known=new Set(["Header","Units","Adapter",...Object.values(xmlTags)]);
 for(const child of children)if(!known.has(child.tagName))unknownXml.push(xml(child));
 function one(tag:string):RawRecord{
   const el=children.find(x=>x.tagName===tag);if(!el||el.children.length||!el.hasAttribute("data"))fail("XML_OBJECT_REQUIRED","",tag,"Provide exactly one data object");
   if(Array.from(el.attributes).some(a=>a.name!=="data")||el.textContent?.trim())unknownXml.push(xml(el));
   return checkedJson(el.getAttribute("data")!,tag);
 }
 const graph={schemaVersion,profile,header:one("Header"),units:one("Units"),adapter:one("Adapter")} as RawGraph;
 const required=new Set(["components","anchors","ports","segments","supports"]);let count=0;
 for(const key of sections){
   const el=children.find(x=>x.tagName===xmlTags[key]);if(!el&&required.has(key))fail("XML_SECTION_REQUIRED","",xmlTags[key],"Provide the topology section, even if empty");
   if(el&&(el.attributes.length||Array.from(el.childNodes).some(n=>n.nodeType===3&&n.textContent?.trim())))unknownXml.push(xml(el));
   const rows:RawRecord[]=[];
   for(const item of Array.from(el?.children??[])){
     if(item.tagName!=="Item"||item.children.length||!item.hasAttribute("data")){unknownXml.push(xml(item));continue;}
     if(Array.from(item.attributes).some(a=>a.name!=="data")||item.textContent?.trim())unknownXml.push(xml(item));
     if(++count>100_000)fail("RECORD_LIMIT","",key,"Reduce geometry to at most 100,000 records");
     rows.push(checkedJson(item.getAttribute("data")!,xmlTags[key]+"["+rows.length+"]"));
   }
   graph[key]=rows;
 }
 return {graph,unknownXml};
}
export type ImportedGeometry={draft:GeometryDraft;original:Blob};
export async function importUxml(file:File):Promise<ImportedGeometry>{
 if(!/\.uxml$/i.test(file.name))fail("FILE_TYPE","","filename","Select a .uxml file");
 if(file.size>MAX_UXML_BYTES||file.size===0)fail("FILE_SIZE","","file","Choose a nonempty UXML file no larger than 10 MiB");
 const bytes=await file.arrayBuffer();let text:string;
 try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{fail("ENCODING_INVALID","","file","Use UTF-8 UXML");}
 if(!globalThis.crypto?.subtle)fail("DIGEST_UNAVAILABLE","","file","Use HTTPS or localhost for verified file import");
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
 const {graph,unknownXml}=decodeUxml(text);
 const source:Source={fileName:file.name,sha256:digest,sizeBytes:file.size,profile:graph.profile,assumptions:[],unknownXml};
 return {draft:normalizeGraph(graph,source,"uxml-"+crypto.randomUUID()),original:new Blob([bytes],{type:"application/xml"})};
}
