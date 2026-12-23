import {useEffect,useState,useSyncExternalStore} from 'react';
import {DRAFT_KINDS,draftDocumentId,draftKindIds,editorFor,keptDrafts,offerDraft,registryVersion,removeKept,slotDraft,subscribeRegistry,type DraftKind,type KeptDraft} from '../workspace/draftRegistry.ts';
import {appendDraft,readDraft,readDraftRevision} from '../workspace/projectDrafts.ts';
import type {NamedProject} from '../workspace/projectVault.ts';
type Source={key:string;kind:DraftKind;label:string;read:()=>string|null;kept?:KeptDraft};
function listSources():{sources:Source[];problem:string}{
 const sources:Source[]=[];let problem='';
 for(const kind of draftKindIds){const title=DRAFT_KINDS[kind].title;
  if(editorFor(kind)?.current())sources.push({key:'editor|'+kind,kind,label:title+' · open in editor now',read:()=>editorFor(kind)?.current()??null});
  try{
   const slot=slotDraft(kind);if(slot)sources.push({key:'slot|'+kind,kind,label:title+' · last browser save · '+(draftDocumentId(slot)??'unreadable'),read:()=>slotDraft(kind)});
   for(const k of keptDrafts(kind))sources.push({key:'kept|'+kind+'|'+k.displacedUtc+'|'+k.documentId,kind,label:title+' · earlier browser save · '+k.documentId,read:()=>k.json,kept:k});
  }catch(e){problem=title+': '+String(e);}
 }
 return {sources,problem};
}
export function ProjectDraftsSection({project,busy,act,onSave,onShowEditor,setStatus,download}:{project:NamedProject|null;busy:boolean;act:(f:()=>Promise<void>)=>Promise<void>;onSave:(next:NamedProject,status:string)=>Promise<void>;onShowEditor:(family:string|null)=>void;setStatus:(s:string)=>void;download:(name:string,data:string,type:string)=>void}){
 useSyncExternalStore(subscribeRegistry,registryVersion);
 const [,refresh]=useState(0),[sourceKey,setSourceKey]=useState(''),[name,setName]=useState(''),[target,setTarget]=useState(''),[draftId,setDraftId]=useState(''),[revision,setRevision]=useState(''),[confirmRemove,setConfirmRemove]=useState(false);
 const {sources,problem}=listSources(),source=sources.find(s=>s.key===sourceKey),drafts=project?.drafts??[],draft=drafts.find(d=>d.id===draftId),r=draft?.revisions.find(x=>String(x.number)===revision);
 useEffect(()=>{setDraftId('');setRevision('');setTarget('');},[project?.id]);
 const matching=(s:Source|undefined)=>{const json=s?.read(),id=json?draftDocumentId(json):null;return s&&id?drafts.filter(d=>d.kind===s.kind&&d.documentId===id):[];};
 const matches=matching(source);
 function pick(key:string){setSourceKey(key);setConfirmRemove(false);const s=sources.find(x=>x.key===key),m=matching(s)[0];setTarget(m?.id??'');setName(m?.name??(s?DRAFT_KINDS[s.kind].title:''));}
 function open(kind:DraftKind,json:string,label:string){const read=readDraft(kind,json);offerDraft(kind,read.reopened,label);onShowEditor(DRAFT_KINDS[kind].family);}
 async function save(){if(!project||!source)throw Error('Select a project and a network draft');const json=source.read();if(!json)throw Error('That draft is no longer available; choose again');
  const {project:next,draft:saved}=await appendDraft(project,source.kind,json,name,target||undefined);await onSave(next,'Network draft "'+saved.name+'" revision '+saved.revisions.length+' saved in this project.');setTarget(saved.id);setDraftId(saved.id);setRevision(String(saved.revisions.length));}
 return <section aria-label="Network drafts" data-project-drafts><h4>Network drafts</h4>
  <p>Save any network editor&apos;s inputs into the selected project. A project holds many drafts, each with its own revisions, and they are included when you export it. Results are never stored; case reviews are cleared when a draft is reopened.</p>
  <label>Draft to save<select aria-label="Network draft source" value={source?sourceKey:''} disabled={busy} onFocus={()=>refresh(n=>n+1)} onChange={e=>pick(e.target.value)}><option value="">{sources.length?'Choose a network draft':'No network editor is open and no browser draft is saved'}</option>{sources.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
  {source&&<><label>Draft name<input aria-label="Network draft name" value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
   <label>Save as<select aria-label="Network draft target" value={matches.some(m=>m.id===target)?target:''} disabled={busy} onChange={e=>{setTarget(e.target.value);const m=matches.find(x=>x.id===e.target.value);if(m)setName(m.name);}}><option value="">New draft</option>{matches.map(m=><option key={m.id} value={m.id}>New revision of {m.name} ({m.revisions.length} saved)</option>)}</select></label></>}
  <div className="local-actions"><button disabled={busy||!project||!source||!name.trim()} onClick={()=>void act(save)}>Save network draft to project</button>
   {source&&!source.key.startsWith('editor')&&<button disabled={busy} onClick={()=>void act(async()=>{const json=source.read();if(!json)throw Error('That draft is no longer available');open(source.kind,json,'Open browser draft '+draftDocumentId(json));})}>Open browser draft in its editor</button>}</div>
  {!project&&<p className="field-hint">Create or choose a project above to save a network draft.</p>}
  {source?.kept&&<div className="local-actions"><label><input type="checkbox" checked={confirmRemove} onChange={e=>setConfirmRemove(e.target.checked)}/> Permanently remove this earlier browser copy</label><button disabled={busy||!confirmRemove} onClick={()=>void act(async()=>{removeKept(source.kind,source.kept!);setSourceKey('');setConfirmRemove(false);setStatus('Earlier browser copy removed. Project drafts are unchanged.');})}>Remove browser copy</button></div>}
  {project&&<><label>Saved network draft<select aria-label="Saved network draft" value={draft?draftId:''} disabled={busy} onChange={e=>{const d=drafts.find(x=>x.id===e.target.value);setDraftId(e.target.value);setRevision(d?String(d.revisions.length):'');}}><option value="">{drafts.length?'Choose a saved draft':'No network drafts in this project'}</option>{drafts.map(d=><option key={d.id} value={d.id}>{d.name} · {DRAFT_KINDS[d.kind].title} · {d.revisions.length} revision{d.revisions.length===1?"":"s"}</option>)}</select></label>
   {draft&&<label>Draft revision<select aria-label="Saved network draft revision" value={revision} disabled={busy} onChange={e=>setRevision(e.target.value)}>{draft.revisions.map(x=><option key={x.number} value={x.number}>Revision {x.number} · {x.savedUtc}</option>)}</select></label>}
   <div className="local-actions"><button disabled={busy||!draft||!r} onClick={()=>void act(async()=>{await readDraftRevision(draft!,r!);open(draft!.kind,r!.draftJson,'Open project draft '+draft!.name+' revision '+r!.number);})}>Open network draft in its editor</button>
    <button disabled={busy||!draft||!r} onClick={()=>void act(async()=>{await readDraftRevision(draft!,r!);download(draft!.id+'-r'+r!.number+'.json',r!.draftJson,'application/json');})}>Export network draft JSON</button></div></>}
  {problem&&<p role="alert">{problem}</p>}
 </section>;
}
