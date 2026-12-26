import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {detached,reconcile,inventoryRow} from '../workspace/resultInventoryCore';
import type {Bundle,Row,SourceAsset,State} from '../workspace/resultInventory';
import type {LocalProject} from '../engineering/project';
import type {ImportedGeometry} from '../engineering/uxml/parse';
import type {Selection} from '../workspace/networkDocument';
export type Navigation={sequence:number;family:string;documentId:string;selection?:Selection;method:string};
export type InventoryView={family:string;state:string;query:string;selected:string;tableScroll:number;snapshotId:string;historyKey:string;projectChoice:string;historical:Row|null;historyMessage:string;historyEvidence:{binding:unknown;asset?:SourceAsset}|null};
export const emptyInventoryView:InventoryView={family:"",state:"",query:"",selected:"",tableScroll:0,snapshotId:"",historyKey:"",projectChoice:"",historical:null,historyMessage:"",historyEvidence:null};
type GraphFocus={family:string;documentId:string;selection:Selection};
type Hub={bundles:Bundle[];assets:SourceAsset[];nav:Navigation|null;graphFocus:GraphFocus|null;noteGraph:(family:string,doc:string,s:Selection|null)=>void;publish:(bundle:Bundle)=>void;detach:(owner:string,doc:string)=>void;go:(row:Row)=>void;focusGraph:(family:string,documentId:string,selection:Selection,method:string)=>void;resetNavigation:()=>void;rememberInventoryView:(v:InventoryView)=>void;readInventoryView:()=>InventoryView;registerAsset:(geometry:ImportedGeometry)=>void};
const EMPTY:Hub={bundles:[],assets:[],nav:null,graphFocus:null,noteGraph:()=>{},publish:()=>{},detach:()=>{},go:()=>{},focusGraph:()=>{},resetNavigation:()=>{},rememberInventoryView:()=>{},readInventoryView:()=>emptyInventoryView,registerAsset:()=>{}};
const Context=createContext<Hub>(EMPTY);
export function ResultHubProvider({children}:{children:ReactNode}){const [map,M]=useState<Record<string,Bundle>>({}),[assets,S]=useState<Record<string,SourceAsset>>({}),[nav,N]=useState<Navigation|null>(null),[graphFocus,G]=useState<GraphFocus|null>(null),seq=useRef(0),pending=useRef(new Set<string>()),inventoryView=useRef<InventoryView>(emptyInventoryView);
 const readInventoryView=useCallback(()=>inventoryView.current,[]),rememberInventoryView=useCallback((v:InventoryView)=>{inventoryView.current={...v}},[]);
 const noteGraph=useCallback((family:string,documentId:string,selection:Selection|null)=>{G(p=>selection?(p?.family===family&&p.documentId===documentId&&p.selection.id===selection.id&&p.selection.kind===selection.kind?p:{family,documentId,selection}):(p?.family===family&&p.documentId===documentId?null:p))},[]);
 const publish=useCallback((b:Bundle)=>M(p=>{const next=reconcile(p[b.owner],b);return JSON.stringify(p[b.owner])===JSON.stringify(next)?p:{...p,[b.owner]:next}}),[]);
 const detach=useCallback((owner:string,doc:string)=>M(p=>p[owner]?.documentId===doc?{...p,[owner]:detached(p[owner])}:p),[]);
 const go=useCallback((row:Row)=>{if(row.attached)N({sequence:++seq.current,family:row.family,documentId:row.documentId,selection:row.selection,method:row.method})},[]);
 const focusGraph=useCallback((family:string,documentId:string,selection:Selection,method:string)=>N({sequence:++seq.current,family,documentId,selection,method}),[]);
 const resetNavigation=useCallback(()=>{N(null);G(null)},[]);
 const registerAsset=useCallback((geometry:ImportedGeometry)=>{const h=geometry.draft.source.sha256;if(pending.current.has(h))return;pending.current.add(h);void import('../workspace/resultInventory').then(m=>m.sourceAsset(geometry.original,geometry.draft.source.fileName,h)).then(a=>S(p=>({...p,[h]:a}))).catch(()=>pending.current.delete(h))},[]);
 const hub=useMemo(()=>({bundles:Object.values(map),assets:Object.values(assets),nav,graphFocus,noteGraph,publish,detach,go,focusGraph,resetNavigation,rememberInventoryView,readInventoryView,registerAsset}),[map,assets,nav,graphFocus,noteGraph,publish,detach,go,focusGraph,resetNavigation,rememberInventoryView,readInventoryView,registerAsset]);return <Context.Provider value={hub}>{children}</Context.Provider>
}
export const useResultHub=()=>useContext(Context);
export function useInventoryBundle(bundle:Bundle,geometry?:ImportedGeometry|null){const {publish,detach,registerAsset}=useResultHub(),ref=useRef(bundle);ref.current=bundle;const fingerprint=JSON.stringify(bundle);useEffect(()=>publish(ref.current),[fingerprint,publish]);useEffect(()=>()=>detach(bundle.owner,bundle.documentId),[bundle.owner,bundle.documentId,detach]);useEffect(()=>{if(geometry)registerAsset(geometry)},[geometry,registerAsset])}
// Cold start: publish only a lightweight pending input row. The report/digest
// module is loaded after a real result, modal receipt, original source or Results
// workspace request, never merely because the initial FIT form mounted.
function pendingLocalRow(p:LocalProject):Row{
 const id=p.case_context?.id??'UNASSIGNED',family=p.method==='FIT_SUPPORT'?'FIT':p.method.startsWith('FIP')||p.method==='BRANCH_ACOUSTIC'?'FIP':p.method.startsWith('TW')?'TW':p.method,status:State=p.error?'INVALID':/running|starting/i.test(p.status)?'RUNNING':'UNASSESSED';
 return inventoryRow({family,documentId:id,caseId:id,objectId:id,method:p.method,revision:p.revision,scope:'Existing local screening / bounded diagnostic only',units:String(p.inputs.units??'canonical')+'|'+(p.run_mode??'standard'),status,reason:p.error??p.status,inputSha256:null,quantities:[],series:[],warnings:[],inputs:{manual:p.inputs,effective:p.effective_inputs??null,geometry:p.geometry_binding??null,catalog:p.catalog_provenance??null,fluid:p.fluid_evidence??null},raw:null});
}
export function useLocalInventory(p:LocalProject|null,g:ImportedGeometry|null|undefined,enabled:boolean,liveProof:boolean){const {publish,detach,registerAsset}=useResultHub(),gen=useRef(0),owner='local-scalar-'+(p?.method??'none'),doc=p?.case_context?.id??'UNASSIGNED',fingerprint=JSON.stringify(p);useEffect(()=>{const token=++gen.current;if(enabled&&p){if(!p.result&&!p.modal_evidence)publish({owner,documentId:doc,graph:null,rows:[pendingLocalRow(p)]});else void import('../workspace/resultInventory').then(m=>m.localProjectRows(p,liveProof)).then(rows=>{if(gen.current===token)publish({owner,documentId:doc,graph:null,rows})}).catch(()=>{})}return ()=>{gen.current++}},[enabled,fingerprint,owner,doc,publish,liveProof]);useEffect(()=>()=>detach(owner,doc),[owner,doc,detach]);useEffect(()=>{if(enabled&&g)registerAsset(g)},[g,enabled,registerAsset])}
