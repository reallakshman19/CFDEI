import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {detached,reconcile,localProjectRows,sourceAsset,type Bundle,type Row,type SourceAsset} from '../workspace/resultInventory';
import type {LocalProject} from '../engineering/project';
import type {ImportedGeometry} from '../engineering/uxml/parse';
import type {Selection} from '../workspace/networkDocument';
export type Navigation={sequence:number;family:string;documentId:string;selection?:Selection;method:string};
type GraphFocus={family:string;documentId:string;selection:Selection};
type Hub={bundles:Bundle[];assets:SourceAsset[];nav:Navigation|null;graphFocus:GraphFocus|null;noteGraph:(family:string,doc:string,s:Selection|null)=>void;publish:(bundle:Bundle)=>void;detach:(owner:string,doc:string)=>void;go:(row:Row)=>void;registerAsset:(geometry:ImportedGeometry)=>void};
const EMPTY:Hub={bundles:[],assets:[],nav:null,graphFocus:null,noteGraph:()=>{},publish:()=>{},detach:()=>{},go:()=>{},registerAsset:()=>{}};
const Context=createContext<Hub>(EMPTY);
export function ResultHubProvider({children}:{children:ReactNode}){const [map,M]=useState<Record<string,Bundle>>({}),[assets,S]=useState<Record<string,SourceAsset>>({}),[nav,N]=useState<Navigation|null>(null),[graphFocus,G]=useState<GraphFocus|null>(null),seq=useRef(0),pending=useRef(new Set<string>());
 const noteGraph=useCallback((family:string,documentId:string,selection:Selection|null)=>{if(selection)G(p=>p?.family===family&&p.documentId===documentId&&p.selection.id===selection.id&&p.selection.kind===selection.kind?p:{family,documentId,selection})},[]);
 const publish=useCallback((b:Bundle)=>M(p=>{const next=reconcile(p[b.owner],b);return JSON.stringify(p[b.owner])===JSON.stringify(next)?p:{...p,[b.owner]:next}}),[]);
 const detach=useCallback((owner:string,doc:string)=>M(p=>p[owner]?.documentId===doc?{...p,[owner]:detached(p[owner])}:p),[]);
 const go=useCallback((row:Row)=>{if(row.attached)N({sequence:++seq.current,family:row.family,documentId:row.documentId,selection:row.selection,method:row.method})},[]);
 const registerAsset=useCallback((geometry:ImportedGeometry)=>{const h=geometry.draft.source.sha256;if(pending.current.has(h))return;pending.current.add(h);void sourceAsset(geometry.original,geometry.draft.source.fileName,h).then(a=>S(p=>({...p,[h]:a}))).catch(()=>pending.current.delete(h))},[]);
 const hub=useMemo(()=>({bundles:Object.values(map),assets:Object.values(assets),nav,graphFocus,noteGraph,publish,detach,go,registerAsset}),[map,assets,nav,graphFocus,noteGraph,publish,detach,go,registerAsset]);return <Context.Provider value={hub}>{children}</Context.Provider>
}
export const useResultHub=()=>useContext(Context);
export function useInventoryBundle(bundle:Bundle,geometry?:ImportedGeometry|null){const {publish,detach,registerAsset}=useResultHub(),ref=useRef(bundle);ref.current=bundle;const fingerprint=JSON.stringify(bundle);useEffect(()=>publish(ref.current),[fingerprint,publish]);useEffect(()=>()=>detach(bundle.owner,bundle.documentId),[bundle.owner,bundle.documentId,detach]);useEffect(()=>{if(geometry)registerAsset(geometry)},[geometry,registerAsset])}
export function useLocalInventory(p:LocalProject|null,g:ImportedGeometry|null|undefined,enabled:boolean,liveProof:boolean){const {publish,detach,registerAsset}=useResultHub(),gen=useRef(0),owner='local-scalar-'+(p?.method??'none'),doc=p?.case_context?.id??'UNASSIGNED',fingerprint=JSON.stringify(p);useEffect(()=>{const token=++gen.current;if(enabled&&p)void localProjectRows(p,liveProof).then(rows=>{if(gen.current===token)publish({owner,documentId:doc,graph:null,rows})}).catch(()=>{});return ()=>{gen.current++}},[enabled,fingerprint,owner,doc,publish,liveProof]);useEffect(()=>()=>detach(owner,doc),[owner,doc,detach]);useEffect(()=>{if(enabled&&g)registerAsset(g)},[g,enabled,registerAsset])}
