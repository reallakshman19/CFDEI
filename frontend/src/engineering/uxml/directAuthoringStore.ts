import {createStore} from 'zustand/vanilla';
import {blankAuthorDraft,type AuthorDraft} from './pipingAuthoring.ts';
import {emptyDirectDefaults,type DirectDefaults} from './directAuthoring.ts';
export type DirectSelection={kind:'node'|'component'|'support';id:string}|null;
export type AuthorStore={draft:AuthorDraft;history:AuthorDraft[];future:AuthorDraft[];selection:DirectSelection;defaults:DirectDefaults;projectDefaults:DirectDefaults;lineDefaults:Record<string,DirectDefaults>;defaultSource:string;epoch:number;commit:(next:AuthorDraft,expected:AuthorDraft)=>void;undo:()=>void;redo:()=>void;select:(s:DirectSelection)=>void;setDefaults:(x:Partial<DirectDefaults>)=>void};
export const createAuthorStore=()=>createStore<AuthorStore>()((set,get)=>({
 draft:blankAuthorDraft(),history:[],future:[],selection:null,defaults:emptyDirectDefaults(),projectDefaults:emptyDirectDefaults(),lineDefaults:{},defaultSource:"Project setup",epoch:0,
 commit:(next,expected)=>{const s=get();if(s.draft!==expected)throw Error('Model changed; repeat the proposed transaction');set({draft:next,history:[...s.history.slice(-99),s.draft],future:[],epoch:s.epoch+1})},
 undo:()=>{const s=get();if(!s.history.length)return;set({draft:s.history[s.history.length-1]!,history:s.history.slice(0,-1),future:[s.draft,...s.future],selection:null,epoch:s.epoch+1})},
 redo:()=>{const s=get();if(!s.future.length)return;set({draft:s.future[0]!,history:[...s.history,s.draft],future:s.future.slice(1),selection:null,epoch:s.epoch+1})},
 select:selection=>set({selection}),setDefaults:x=>set(s=>{
  const line=(x.line??s.defaults.line).trim(),switching=line!==s.defaults.line.trim(),oldLine=s.defaults.line.trim();
  const lineDefaults={...s.lineDefaults,...(oldLine?{[oldLine]:s.defaults}:{})};
  const remembered=!!(line&&lineDefaults[line]);const inherited=switching?(remembered?lineDefaults[line]!:s.projectDefaults):s.defaults;
  const defaults={...inherited,...x,line};
  if(line)lineDefaults[line]=defaults;
  return {defaults,lineDefaults,projectDefaults:line?s.projectDefaults:{...defaults,line:''},defaultSource:switching?(remembered?'Last used for this line':'Project setup inherited'):(line?'Line preference / override':'Project setup')}
 })
}));
export type AuthorStoreApi=ReturnType<typeof createAuthorStore>;
const settingsKey=(name:string)=>'CFDEI-direct-project-1:'+encodeURIComponent(name.trim());
export function saveDirectDefaults(storage:Storage,name:string,d:DirectDefaults){if(!name.trim())throw Error('Name the project before saving defaults');storage.setItem(settingsKey(name),JSON.stringify({schema:1,project:name.trim(),defaults:d}))}
export function readDirectDefaults(storage:Storage,name:string):DirectDefaults|null{
 const raw=storage.getItem(settingsKey(name));if(!raw)return null;
 const x=JSON.parse(raw);if(x?.schema!==1||x.project!==name.trim()||!x.defaults||typeof x.defaults.remember!=='boolean'||Object.keys(emptyDirectDefaults()).some(k=>k!=='remember'&&k!=='restUnilateral'&&x.defaults[k]!==undefined&&typeof x.defaults[k]!=='string'))throw Error('Stored project defaults invalid');return {...emptyDirectDefaults(),...x.defaults}
}
