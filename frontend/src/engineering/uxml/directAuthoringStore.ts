import {createStore} from 'zustand/vanilla';
import {blankAuthorDraft,type AuthorDraft} from './pipingAuthoring.ts';
import {emptyDirectDefaults,type DirectDefaults} from './directAuthoring.ts';
export type DirectSelection={kind:'node'|'component'|'support';id:string}|null;
export type MethodScope='DIRECT'|'FIT'|'FIP'|'AIV'|'SBC'|'TRANS'|'CAV_FLASH'|'TW';
export type OverlaySeverity='normal'|'caution'|'critical'|'unknown'|'held';
export type MethodOverlayRecord={method:Exclude<MethodScope,'DIRECT'>;modelRevision:number;computedAtEpoch:number;status:'current'|'held'|'unknown';summary:string;nodeStatus?:Record<string,{label:string;severity:OverlaySeverity;value?:string}>;edgeStatus?:Record<string,{label:string;severity:OverlaySeverity;value?:string}>};
export type DockLayoutState={paletteOpen:boolean;paletteTab:'components'|'supports'|'search';inspectorOpen:boolean;tableOpen:boolean;tableHeightPx:number;focusMode:boolean};
export const defaultDockLayout=():DockLayoutState=>({paletteOpen:false,paletteTab:'components',inspectorOpen:false,tableOpen:false,tableHeightPx:240,focusMode:false});
const sameDraftContent=(a:AuthorDraft,b:AuthorDraft)=>a===b||(a.name===b.name&&a.basis===b.basis&&a.nodes.length===b.nodes.length&&a.profiles.length===b.profiles.length&&a.components.length===b.components.length&&a.supports.length===b.supports.length&&JSON.stringify([a.nodes,a.profiles,a.components,a.supports,a.topologyRepairs??null])===JSON.stringify([b.nodes,b.profiles,b.components,b.supports,b.topologyRepairs??null]));
const hasSelectedEntity=(d:AuthorDraft,sel:DirectSelection)=>!sel||(sel.kind==='node'?d.nodes.some(x=>x.id===sel.id):sel.kind==='component'?d.components.some(x=>x.id===sel.id):d.supports.some(x=>x.id===sel.id));
// Epoch is monotonic across edits, history traversal and replacement; revisions can recur.
export const isMethodOverlayCurrent=(overlay:MethodOverlayRecord|undefined,draftRevision:number,epoch:number)=>!!overlay&&overlay.modelRevision===draftRevision&&overlay.computedAtEpoch===epoch;
export type AuthorStore={draft:AuthorDraft;history:AuthorDraft[];future:AuthorDraft[];selection:DirectSelection;defaults:DirectDefaults;projectDefaults:DirectDefaults;lineDefaults:Record<string,DirectDefaults>;defaultSource:string;epoch:number;activeMethod:MethodScope;methodOverlays:Partial<Record<Exclude<MethodScope,'DIRECT'>,MethodOverlayRecord>>;docks:DockLayoutState;docksBeforeFocus:DockLayoutState|null;commit:(next:AuthorDraft,expected:AuthorDraft)=>void;undo:()=>void;redo:()=>void;select:(s:DirectSelection)=>void;setDefaults:(x:Partial<DirectDefaults>)=>void;resetLineDefaults:(line?:string)=>void;setActiveMethod:(m:MethodScope)=>void;setMethodOverlay:(m:Exclude<MethodScope,'DIRECT'>,overlay:Omit<MethodOverlayRecord,'method'|'modelRevision'|'computedAtEpoch'>&{modelRevision?:number},expectedEpoch:number)=>void;clearMethodOverlay:(m?:Exclude<MethodScope,'DIRECT'>)=>void;setDockState:(patch:Partial<DockLayoutState>)=>void;toggleFocusMode:(force?:boolean)=>void;replaceDraft:(next:AuthorDraft,resetHistory?:boolean)=>void};
export const createAuthorStore=()=>createStore<AuthorStore>()((set,get)=>({
 draft:blankAuthorDraft(),history:[],future:[],selection:null,defaults:emptyDirectDefaults(),projectDefaults:emptyDirectDefaults(),lineDefaults:{},defaultSource:"Project setup",epoch:0,activeMethod:'DIRECT',methodOverlays:{},docks:defaultDockLayout(),docksBeforeFocus:null,
 commit:(next,expected)=>{const s=get();if(s.draft!==expected)throw Error('Model changed; repeat the proposed transaction');if(sameDraftContent(s.draft,next))return;const committed=next.revision>s.draft.revision?next:{...next,revision:s.draft.revision+1};set({draft:committed,history:[...s.history.slice(-99),s.draft],future:[],selection:hasSelectedEntity(committed,s.selection)?s.selection:null,epoch:s.epoch+1,methodOverlays:{}})},
 undo:()=>{const s=get();if(!s.history.length)return;const target=s.history[s.history.length-1]!;set({draft:target,history:s.history.slice(0,-1),future:[s.draft,...s.future],selection:null,epoch:s.epoch+1,methodOverlays:{}})},
 redo:()=>{const s=get();if(!s.future.length)return;const target=s.future[0]!;set({draft:target,history:[...s.history,s.draft],future:s.future.slice(1),selection:null,epoch:s.epoch+1,methodOverlays:{}})},
 select:selection=>set({selection}),setDefaults:x=>set(s=>{
  const line=(x.line??s.defaults.line).trim(),switching=line!==s.defaults.line.trim(),oldLine=s.defaults.line.trim();
  const lineDefaults={...s.lineDefaults,...(oldLine?{[oldLine]:s.defaults}:{})};
  const remembered=!!(line&&lineDefaults[line]);const inherited=switching?(remembered?lineDefaults[line]!:s.projectDefaults):s.defaults;
  const defaults={...inherited,...x,line};
  if(line)lineDefaults[line]=defaults;
  return {defaults,lineDefaults,projectDefaults:line?s.projectDefaults:{...defaults,line:''},defaultSource:switching?(remembered?'Last used for this line':'Project setup inherited'):(line?'Line preference / override':'Project setup')}
 }),
 resetLineDefaults:lineArg=>set(s=>{
  const target=(lineArg??s.defaults.line).trim();
  if(!target)return {defaults:{...s.projectDefaults},defaultSource:'Project setup'};
  const lineDefaults={...s.lineDefaults};delete lineDefaults[target];
  if(target!==s.defaults.line.trim())return {lineDefaults};
  return {lineDefaults,defaults:{...s.projectDefaults,line:target},defaultSource:'Project setup inherited'};
 }),
 setActiveMethod:activeMethod=>set({activeMethod}),
 setMethodOverlay:(m,overlay,expectedEpoch)=>set(s=>{if(expectedEpoch!==s.epoch)return s;return {methodOverlays:{...s.methodOverlays,[m]:{...overlay,method:m,modelRevision:overlay.modelRevision??s.draft.revision,computedAtEpoch:s.epoch}}}}),
 clearMethodOverlay:m=>set(s=>{if(!m)return {methodOverlays:{}};const next={...s.methodOverlays};delete next[m];return {methodOverlays:next}}),
 setDockState:patch=>set(s=>({docks:{...s.docks,...patch}})),
 toggleFocusMode:force=>set(s=>{const next=force??!s.docks.focusMode;if(next===s.docks.focusMode)return s;if(next)return {docksBeforeFocus:{...s.docks},docks:{...s.docks,focusMode:true,paletteOpen:false,inspectorOpen:false,tableOpen:false}};return {docks:{...(s.docksBeforeFocus??s.docks),focusMode:false},docksBeforeFocus:null}}),
 replaceDraft:(next,resetHistory=false)=>set(s=>sameDraftContent(s.draft,next)&&!resetHistory?s:{draft:next,history:resetHistory?[]:[...s.history.slice(-99),s.draft],future:[],selection:hasSelectedEntity(next,s.selection)?s.selection:null,epoch:s.epoch+1,methodOverlays:{}})
}));
export type AuthorStoreApi=ReturnType<typeof createAuthorStore>;
const settingsKey=(name:string)=>'CFDEI-direct-project-1:'+encodeURIComponent(name.trim());
export function saveDirectDefaults(storage:Storage,name:string,d:DirectDefaults){if(!name.trim())throw Error('Name the project before saving defaults');storage.setItem(settingsKey(name),JSON.stringify({schema:1,project:name.trim(),defaults:d}))}
export function readDirectDefaults(storage:Storage,name:string):DirectDefaults|null{
 const raw=storage.getItem(settingsKey(name));if(!raw)return null;
 const x=JSON.parse(raw);if(x?.schema!==1||x.project!==name.trim()||!x.defaults||typeof x.defaults.remember!=='boolean'||Object.keys(emptyDirectDefaults()).some(k=>k!=='remember'&&k!=='restUnilateral'&&x.defaults[k]!==undefined&&typeof x.defaults[k]!=='string'))throw Error('Stored project defaults invalid');return {...emptyDirectDefaults(),...x.defaults}
}
