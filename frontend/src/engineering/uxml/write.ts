import {fail,sections,xmlTags,type GeometryDraft,type RawRecord} from "./model.ts";
const esc=(v:string)=>v.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const data=(v:RawRecord)=>esc(JSON.stringify(v));
export function writeEditedUxml(draft:GeometryDraft):string{
 if(draft.exportLocks.length)fail("EDITED_EXPORT_LOCKED",draft.id,"export",draft.exportLocks.join("; "));
 const g=draft.graph,lines=[`<UXML schemaVersion="${esc(g.schemaVersion)}" profile="${esc(g.profile)}">`,
   `  <Header data="${data(g.header)}"/>`,`  <Units data="${data(g.units)}"/>`,`  <Adapter data="${data(g.adapter)}"/>`];
 for(const key of sections){lines.push(`  <${xmlTags[key]}>`);for(const r of g[key])lines.push(`    <Item data="${data(r)}"/>`);lines.push(`  </${xmlTags[key]}>`);}
 lines.push("</UXML>");return lines.join("\n")+"\n";
}
