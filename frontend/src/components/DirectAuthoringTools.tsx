import {DirectPrecisionPanel,type PrecisionSession} from './DirectPrecisionPanel';
import {DirectPresetRowsEditor,DirectSelectedRowsEditor,DirectExactSupportPanel} from './DirectSupportRowsEditor';
import {useEffect,useId,useMemo,useRef,useState,type ReactNode} from 'react';
import {
 directProfile,directEditPipeEnd,directEditPipeLength,directMoveSupport,directRoute,directChain,
 directSupportSchedule,directInline,directEditDeclaredMass,directAssignPipes,directReversePipe,directSplitPipe,directReplaceComponent,directDeleteObject,directDeleteDependencies,
 directSupportPresets,directInlineKinds,emptyDirectDefaults,
 type DirectDefaults,type DirectMode,type DirectInlineKind,type InlinePlacement,
} from '../engineering/uxml/directAuthoring';
import {readDirectDefaults,type DirectSelection} from '../engineering/uxml/directAuthoringStore';
import {saveScopedProjectDefaults,readScopedProjectDefaults,automaticScopedDefaults,explicitScopedDefaults} from '../engineering/uxml/directProjectDefaults';
import {bindCatalogue,profileDimensions,eligibleComponentEntries,componentValues,verifiedBinding,type Entry} from '../engineering/uxml/authorCatalogue';
import {distance,type PointMm} from '../engineering/uxml/model';
import {addAuthorProfile,type AuthorDraft,type AuthorProfile,type AuthorSupportRow,type ComponentKind,type SupportKind} from '../engineering/uxml/pipingAuthoring';
const n=(x:string,label:string)=>{if(!x.trim()||!Number.isFinite(Number(x)))throw Error('Enter finite '+label);return Number(x)};
const label=(r:Entry)=>[r.nps,r.schedule,r.variant,r.classRating,r.id].filter(Boolean).join(' · ');
export type DirectToolsProps={
 draft:AuthorDraft;defaults:DirectDefaults;defaultSource:string;
 precision?:PrecisionSession;setPrecision?:(patch:Partial<PrecisionSession>)=>void;focusExact?:(point:PointMm)=>void;focusRoutePreview?:(model:AuthorDraft)=>void;
 setDefaults:(x:Partial<DirectDefaults>)=>void;resetLineDefaults?:(line?:string)=>void;resetProjectDefaults?:()=>void;
 mode:DirectMode|'assembly';setMode:(m:DirectMode|'assembly',openPalette?:boolean)=>void;
 placement:InlinePlacement;setPlacement:(p:InlinePlacement)=>void;
 onInspectorTabChange?:()=>void;
 selected:DirectSelection;select:(s:DirectSelection)=>void;
 apply:(next:AuthorDraft,message:string)=>void;perform:(f:()=>void)=>void;
 catalogue:Entry[]|null;loadCatalogue:()=>void;
};
const field=(title:string,value:string,onChange:(s:string)=>void,type='text')=>(
 <label>{title}<input type={type} step={type==='number'?'any':undefined} aria-label={title} value={value} onChange={e=>onChange(e.target.value)}/></label>
);
function EditNumber({label,value,commit}:{label:string;value:number;commit:(n:number)=>void}){
 const [text,S]=useState(String(value)),cancelled=useRef(false);useEffect(()=>S(String(value)),[value]);
 const apply=()=>{if(cancelled.current){cancelled.current=false;S(String(value));return}if(text===String(value))return;const v=Number(text);if(text.trim()&&Number.isFinite(v))commit(v);S(String(value))};
 return <input type="number" step="any" aria-label={label} value={text} onFocus={()=>{cancelled.current=false}} onChange={e=>S(e.target.value)} onBlur={apply} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelled.current=true;S(String(value));e.currentTarget.blur()}}}/>;
}

export function DirectPalettePanel({
 p,paletteTab,onTabChange,search,onSearchChange,inInspector=false,
}:{
 p:DirectToolsProps;paletteTab:'components'|'supports'|'search';
 onTabChange:(t:'components'|'supports'|'search')=>void;
 search:string;onSearchChange:(v:string)=>void;
 inInspector?:boolean;
}){
 const {draft,defaults,setDefaults,select,perform}=p;
 const [length,Length]=useState(p.placement.length?String(p.placement.length):'');
 const [mass,Mass]=useState(p.placement.mass==null?'':String(p.placement.mass));
 const [fitRow,FitRow]=useState('');
 useEffect(()=>{Length(p.placement.length?String(p.placement.length):'')},[p.placement.length]);
 useEffect(()=>{Mass(p.placement.mass==null?'':String(p.placement.mass))},[p.placement.mass]);
 useEffect(()=>{FitRow(p.placement.catalogue?.id??'')},[p.placement.catalogue?.id]);
 const profile=draft.profiles.find(x=>x.id===defaults.profileId);
 const eligible=p.placement.kind==='OLET'?[]:eligibleComponentEntries(p.catalogue??[],p.placement.kind,profile,draft.profiles.find(x=>x.id===p.placement.secondaryProfileId),{pressureClass:defaults.rating||undefined,facing:defaults.facing||undefined,subtype:p.placement.kind==='VALVE'?defaults.valveType||undefined:undefined});
 const update=(x:Partial<DirectDefaults>)=>setDefaults(x);
 const updatePlacement=(next:Partial<InlinePlacement>)=>p.setPlacement({...p.placement,...next});
 const q=search.toLowerCase();
 const matching=useMemo(()=>[
  ...draft.components.map(c=>({kind:'component' as const,id:c.id,sub:c.kind+' · '+c.line})),
  ...draft.supports.map(s=>({kind:'support' as const,id:s.id,sub:s.rows.map(r=>r.kind).join('+')+' @ '+s.hostPipeId})),
  ...draft.nodes.map(nd=>({kind:'node' as const,id:nd.id,sub:`${Math.round(nd.x)},${Math.round(nd.y)},${Math.round(nd.z)}`})),
 ].filter(x=>!q||x.id.toLowerCase().includes(q)||x.sub.toLowerCase().includes(q)).slice(0,120),[draft,q]);

 return <div className="direct-tools" aria-label="Direct CAD Palette Dock">
  {!inInspector&&<div className="local-actions" role="tablist" aria-label="Palette sections">
   <button role="tab" aria-selected={paletteTab==='components'} aria-pressed={paletteTab==='components'} onClick={()=>{onTabChange('components');p.setMode('component');}}>Components</button>
   <button role="tab" aria-selected={paletteTab==='supports'} aria-pressed={paletteTab==='supports'} onClick={()=>{onTabChange('supports');p.setMode('support');}}>Supports</button>
   <button role="tab" aria-selected={paletteTab==='search'} aria-pressed={paletteTab==='search'} onClick={()=>onTabChange('search')}>Search</button>
  </div>}

  {paletteTab==='components'&&<div className="direct-insert">
   <h3>Inline component palette</h3>
   <div className="direct-palette">{directInlineKinds.map(kind=>(
    <button key={kind} draggable aria-label={inInspector?'Inspector fitting '+kind:undefined}
     onDragStart={e=>{e.dataTransfer.setData('application/cfdei-placement','component:'+kind);e.dataTransfer.effectAllowed='copy';p.setPlacement({...p.placement,kind,catalogue:undefined});}}
     aria-pressed={p.placement.kind===kind}
     onClick={()=>{p.setMode('component');updatePlacement({kind,catalogue:undefined});FitRow('');}}>{kind}</button>
   ))}</div>
   {field(inInspector?'Inspector fitting length mm':'Fitting length mm',length,v=>{Length(v);updatePlacement({length:Number(v),catalogue:undefined});FitRow('');},'number')}
   {field(inInspector?'Inspector fitting dry mass kg':'Declared dry mass kg',mass,v=>{Mass(v);updatePlacement({mass:v.trim()?Number(v):null,catalogue:undefined});FitRow('');},'number')}
   {['REDUCER','TEE','OLET'].includes(p.placement.kind)&&<label>Outlet/branch profile<select aria-label={inInspector?'Inspector reducer outlet profile':'Direct reducer outlet profile'} value={p.placement.secondaryProfileId??''} onChange={e=>updatePlacement({secondaryProfileId:e.target.value,catalogue:undefined})}><option value="">Choose exact profile</option>{draft.profiles.filter(x=>p.placement.kind!=='REDUCER'||x.id!==profile?.id).map(x=><option key={x.id}>{x.id}</option>)}</select></label>}
   {['TEE','OLET'].includes(p.placement.kind)&&<><label>Branch axis<select aria-label={inInspector?'Inspector branch axis':'Direct branch axis'} value={p.placement.branchAxis??''} onChange={e=>updatePlacement({branchAxis:e.target.value as InlinePlacement['branchAxis']})}><option value="">Choose axis</option>{['X+','X-','Y+','Y-','Z+','Z-'].map(x=><option key={x}>{x}</option>)}</select></label>{p.placement.kind==='TEE'&&field(inInspector?'Inspector tee branch center-to-end mm':'Tee branch center-to-end mm',p.placement.branchLength?String(p.placement.branchLength):'',v=>updatePlacement({branchLength:Number(v),catalogue:undefined}),'number')}</>}
   {!p.catalogue?<button aria-label={inInspector?'Load fitting catalogue in inspector':undefined} onClick={p.loadCatalogue}>Load fitting catalogue</button>:<label>Compatible reviewed fitting<select aria-label={inInspector?'Inspector fitting catalogue row':'Direct fitting catalogue row'} value={fitRow} onChange={e=>{const v=e.target.value;FitRow(v);perform(()=>{const r=eligible.find(x=>x.id===v);if(!r){updatePlacement({catalogue:undefined});return}verifiedBinding(bindCatalogue(r),p.catalogue!);const values=componentValues(r),l=(r.kind==='TEE'&&r.fields.runCenterMm?2*r.fields.runCenterMm[0]:undefined)??r.fields.lengthMm?.[0]??values.dimensions.oletHeightMm??values.dimensions.faceToFaceMm??values.dimensions.overallLengthMm??values.dimensions.flangeThicknessMm??values.dimensions.gasketThicknessMm;if(!l)throw Error('Catalogue row has no exact axial length');Length(String(l));Mass(values.dryMassKg===null?'':String(values.dryMassKg));updatePlacement({catalogue:r,length:l,mass:values.dryMassKg,branchLength:r.fields.branchCenterMm?.[0]});});}}><option value="">Manual declared geometry</option>{eligible.slice(0,200).map(x=><option key={x.id} value={x.id}>{label(x)}</option>)}</select></label>}
   <label><input type="checkbox" aria-label={inInspector?'Inspector fitting from port':'Draw fitting from port'} checked={!!p.placement.extend} onChange={e=>updatePlacement({extend:e.target.checked})}/>Draw standalone / extend from port</label><small>{p.placement.extend?'Drag from blank or a visible exact port to indicate direction. Reviewed length fixes the face.':'Drag onto a pipe or click station. Ambiguous splits are refused.'}</small>
  </div>}

  {paletteTab==='supports'&&<div className="direct-insert">
   <h3>Support palette</h3>
   <div className="direct-palette">{directSupportPresets.map(kind=>(
    <button key={kind} draggable aria-label={inInspector?'Inspector support '+kind:undefined} title="The support graphic resolves after its host and dimensions are known" aria-pressed={defaults.supportPreset===kind}
     onClick={()=>{p.setMode('support');update({supportPreset:kind});}}
     onDragStart={e=>{e.dataTransfer.setData('application/cfdei-placement','support:'+kind);e.dataTransfer.effectAllowed='copy';update({supportPreset:kind});}}>{kind}</button>
   ))}</div>
   <small>Drag a preset onto a pipe or click a pipe station. Gap, rate and friction remain unknown unless stated.</small>
  </div>}

  {paletteTab==='search'&&<div className="direct-insert">
   <h3>Find entity</h3>
   {field('Find authored object',search,onSearchChange)}
   <div className="author-list">{matching.map(item=>(
    <button key={item.kind+':'+item.id} aria-pressed={p.selected?.kind===item.kind&&p.selected.id===item.id} onClick={()=>select({kind:item.kind,id:item.id})}>
     <strong>{item.id}</strong> · <small>{item.sub}</small>
    </button>
   ))}</div>
  </div>}
 </div>;
}

type InspectorTab='pipe'|'fitting'|'support'|'checks';
export function DirectInspectorSetupPanel({p,checks,checksRequest=0}:{p:DirectToolsProps;checks?:ReactNode;checksRequest?:number}){
 const {draft,defaults,setDefaults,resetLineDefaults,resetProjectDefaults,selected,select,apply,perform}=p;
 const [inspectorTab,InspectorTab]=useState<InspectorTab>('pipe');
 const tabId=useId(),tabRefs=useRef<Partial<Record<InspectorTab,HTMLButtonElement|null>>>({});
 const [source,Source]=useState('Project setup'),[row,Row]=useState(''),[size,Size]=useState({nps:'',schedule:'',od:'',wall:'',bore:'',description:''});
 const [independent,Independent]=useState(false),[chainStart,ChainStart]=useState(''),[chainText,ChainText]=useState(''),[supportText,SupportText]=useState('');
 const [routeText,RouteText]=useState('');
 const [splitStation,SplitStation]=useState('');
 const [replaceKind,ReplaceKind]=useState<ComponentKind>('VALVE');
 const [replacementMass,ReplacementMass]=useState('');
 const [pendingDelete,PendingDelete]=useState<{id:string;revision:number;corners:string[]}|null>(null);
 const inspectorTabs:InspectorTab[]=checks?['pipe','fitting','support','checks']:['pipe','fitting','support'];
 const changeTab=(tab:InspectorTab)=>{p.onInspectorTabChange?.();InspectorTab(tab);if(tab!=='checks')p.setMode(tab==='fitting'?'component':tab,false)};
 useEffect(()=>{if(p.mode==='pipe')InspectorTab('pipe');else if(p.mode==='component')InspectorTab('fitting');else if(p.mode==='support')InspectorTab('support')},[p.mode]);
 useEffect(()=>{if(checksRequest&&checks){p.onInspectorTabChange?.();InspectorTab('checks')}},[checksRequest]);
 const profile=draft.profiles.find(x=>x.id===defaults.profileId);
 const pipeRows=(p.catalogue??[]).filter(x=>x.kind==='PIPE'&&(!size.nps||x.nps===size.nps)&&(!size.schedule||x.schedule===size.schedule));

 const applyProfile=()=>perform(()=>{
  const cat=pipeRows.find(x=>x.id===row),dim=cat?profileDimensions(cat):{odMm:n(size.od,'OD'),wallMm:n(size.wall,'wall'),nominalBoreMm:n(size.bore,'nominal bore')};
  if(cat&&p.catalogue)verifiedBinding(bindCatalogue(cat),p.catalogue);
  const result=directProfile(draft,{nps:cat?.nps??size.nps,schedule:cat?.schedule??size.schedule,od:dim.odMm,wall:dim.wallMm,bore:dim.nominalBoreMm,rating:defaults.rating,facing:defaults.facing,description:cat?.id??size.description,...(cat?{catalogue:bindCatalogue(cat)}:{})});
  apply(result.draft,'Created geometry-only project profile; operating and material metadata unknown');setDefaults({profileId:result.profileId});Source('Project setup');
 });
 const save=()=>perform(()=>{
  saveScopedProjectDefaults(localStorage,draft,defaults);Source('Project setup saved with exact profile/source scope')
 });
 const restore=()=>perform(()=>{
  const record=readScopedProjectDefaults(localStorage,draft);
  if(!record){
   if(readDirectDefaults(localStorage,draft.name))throw Error('Legacy saved preferences have no verified project/source scope; review the intended line and profile and save new preferences. Legacy entries retained.');
   throw Error('No saved defaults for this exact project and source basis');
  }
  const {defaults:restored,profileToAdd}=explicitScopedDefaults(record,draft);
  if(profileToAdd){
   if(profileToAdd.catalogue){if(!p.catalogue)throw Error('Load published catalogue to verify saved source row');verifiedBinding(profileToAdd.catalogue,p.catalogue)}
   apply(addAuthorProfile(draft,profileToAdd),'Restored reviewed saved geometry-only project profile');
  }
  setDefaults(restored);Source('Last used — exact project, explicitly reviewed')
 });
 useEffect(()=>{
  if(defaults.line||defaults.profileId||draft.name==='New piping model')return;
  try{
   const saved=readScopedProjectDefaults(localStorage,draft);
   if(saved){
    const compatible=automaticScopedDefaults(saved,draft);
    if(compatible){setDefaults(compatible);Source('Last used — exact project, line and profile source')}
    else Source('Saved project preferences available — verify exact source and load');
   }else if(readDirectDefaults(localStorage,draft.name))Source('Legacy preferences retained; review and save scoped defaults');
  }catch{Source('Saved defaults need source review')}
 },[draft.name,draft.basis]);
 useEffect(()=>{
  if(defaults.remember&&defaults.line.trim()&&profile&&draft.name!=='New piping model'&&draft.basis.trim()){
   try{saveScopedProjectDefaults(localStorage,draft,defaults)}catch{/* preferences must not affect geometry or engineering qualification */}
  }
 },[draft.name,draft.basis,defaults,profile]);

 const update=(x:Partial<DirectDefaults>)=>{setDefaults(x);Source('Project setup')};
 const selectedComponent=draft.components.find(c=>selected?.kind==='component'&&selected.id===c.id);
 const [selectedMass,SelectedMass]=useState('');useEffect(()=>{SelectedMass(selectedComponent?.dryMassKg==null?'':String(selectedComponent.dryMassKg))},[selectedComponent?.id,selectedComponent?.dryMassKg]);
 const selectedSupport=draft.supports.find(s=>selected?.kind==='support'&&selected.id===s.id);
 const selectedNode=draft.nodes.find(nd=>selected?.kind==='node'&&selected.id===nd.id);
 const deleteSelected=(id:string)=>perform(()=>{
  const corners=directDeleteDependencies(draft,id);
  if(corners.length){PendingDelete({id,revision:draft.revision,corners});return}
  const next=directDeleteObject(draft,{kind:'component',id});
  apply(next,'Deleted component '+id+(!next.components.some(c=>c.kind==='PIPE')?' — no pipe remains; draft is editable, engineering export awaits actual piping.':''));select(null);PendingDelete(null);
 });
 useEffect(()=>{PendingDelete(null)},[selected?.id,selected?.kind,draft.revision]);


 return <section className="direct-tools" aria-label="Direct modelling master panel">
  <div className="direct-default-summary">
   <strong>{defaults.line||'No active line'}</strong> · {profile?profile.odMm+' × '+profile.wallMm+' mm':'No profile'} · {defaults.rating||'Rating unknown'} · {defaults.supportPreset||'No support preset'}
   <small>{p.defaultSource} · {source}</small>
  </div>
  <div className="local-actions" role="tablist" aria-label="Inspector tool sections">
   {inspectorTabs.map((tab,index)=><button key={tab} id={`${tabId}-${tab}`} ref={el=>{tabRefs.current[tab]=el}} role="tab" aria-selected={inspectorTab===tab} aria-controls={`${tabId}-panel`} style={inspectorTab===tab?{background:'#075985',borderColor:'#38bdf8',color:'#fff'}:undefined} tabIndex={inspectorTab===tab?0:-1} onClick={()=>changeTab(tab)} onKeyDown={e=>{let next=index;if(e.key==='ArrowRight')next=(index+1)%inspectorTabs.length;else if(e.key==='ArrowLeft')next=(index+inspectorTabs.length-1)%inspectorTabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=inspectorTabs.length-1;else return;e.preventDefault();const choice=inspectorTabs[next]!;changeTab(choice);tabRefs.current[choice]?.focus()}}>{({pipe:'Pipe',fitting:'Fitting',support:'Support',checks:'Checks'})[tab]}</button>)}
  </div>
  {selected&&<small>Selected: {selected.kind} {selected.id}</small>}

  {selectedComponent&&(selectedComponent.kind==='PIPE'?inspectorTab==='pipe':inspectorTab==='fitting')&&<div className="direct-insert" key={selectedComponent.id+':'+draft.revision}>
   <h3>Inspector · {selectedComponent.id}</h3>
   <small>{selectedComponent.kind} · Line {selectedComponent.line} · Profile {selectedComponent.profileId}</small>
   {selectedComponent.kind==='PIPE'&&(()=>{
    const a=draft.nodes.find(x=>x.id===selectedComponent.from)!,b=draft.nodes.find(x=>x.id===selectedComponent.to)!;
    const len=distance(a,b);
    return <>
     <div className="direct-fields">
      <label>Length mm<EditNumber label="Inspector selected pipe length mm" value={len} commit={v=>perform(()=>apply(directEditPipeLength(draft,selectedComponent.id,v),'Updated pipe length and connected ports'))}/></label>
      <label>Split station mm<input type="number" step="any" aria-label="Split station mm" value={splitStation} onChange={e=>SplitStation(e.target.value)} placeholder="Enter exact station"/></label>
     </div>
     <div className="local-actions">
      <button onClick={()=>perform(()=>apply(directReversePipe(draft,selectedComponent.id),'Reversed FROM/TO ports; world station coordinates preserved'))}>Reverse FROM/TO</button>
      <button onClick={()=>perform(()=>{const st=n(splitStation,'split station mm');const res=directSplitPipe(draft,selectedComponent.id,st);apply(res.draft,'Split '+selectedComponent.id+' into '+selectedComponent.id+' + '+res.tailPipeId+(res.warning?' — '+res.warning:''));SplitStation('');})}>Split pipe</button>
      <button className="v0-delete" onClick={()=>deleteSelected(selectedComponent.id)}>Delete</button>
     </div>
     <details><summary>Replace complete pipe span with fitting</summary><label>Fitting kind<select aria-label="Replace pipe span kind" value={replaceKind} onChange={e=>ReplaceKind(e.target.value as ComponentKind)}>{directInlineKinds.filter(k=>!['TEE','OLET','REDUCER'].includes(k)).map(k=><option key={k}>{k}</option>)}</select></label>{field('Replacement declared dry mass kg',replacementMass,ReplacementMass,'number')}<button onClick={()=>perform(()=>{const r=directInline(draft,selectedComponent.id,len/2,{kind:replaceKind as DirectInlineKind,length:len,mass:replacementMass.trim()?n(replacementMass,'replacement dry mass'):null});apply(r.draft,'Replaced exact span with '+r.id);select({kind:'component',id:r.id});ReplacementMass('');})}>Replace complete span</button></details>
     {pendingDelete?.id===selectedComponent.id&&pendingDelete.revision===draft.revision&&<div className="catalogue-source" role="status">
      Deleting {pendingDelete.id} also removes dependent visual corner(s) {pendingDelete.corners.join(', ')}. Unrelated joints and components are preserved.
      <div className="local-actions"><button className="v0-delete" onClick={()=>perform(()=>{
       const preview=pendingDelete;const next=directDeleteObject(draft,{kind:'component',id:preview.id},preview.corners);
       apply(next,'Deleted '+preview.id+' and reviewed visual corner(s) '+preview.corners.join(', '));select(null);PendingDelete(null);
      })}>Confirm pipe and reviewed corners deletion</button><button onClick={()=>PendingDelete(null)}>Cancel deletion</button></div>
     </div>}
    </>;
   })()}
   {selectedComponent.kind!=='PIPE'&&<><div className="direct-fields">{field('Selected fitting declared dry mass kg',selectedMass,SelectedMass,'number')}<button onClick={()=>perform(()=>apply(directEditDeclaredMass(draft,selectedComponent.id,selectedMass.trim()?n(selectedMass,'declared dry mass'):null),'Updated explicitly declared dry mass for '+selectedComponent.id))}>Apply selected fitting mass</button></div><div className="local-actions">
    <select aria-label="Replace component kind" value={replaceKind} onChange={e=>ReplaceKind(e.target.value as ComponentKind)}>
     {directInlineKinds.filter(k=>!['TEE','OLET','REDUCER'].includes(k)).map(k=><option key={k} value={k}>{k}</option>)}
    </select>
    <button onClick={()=>perform(()=>apply(directReplaceComponent(draft,selectedComponent.id,{kind:replaceKind}),'Replaced '+selectedComponent.id+' kind → '+replaceKind+(selectedComponent.kind!==replaceKind?' — replacement mass and catalogue data are unknown; review fitting dimensions.':'')))}>Replace kind</button>
    <button className="v0-delete" onClick={()=>deleteSelected(selectedComponent.id)}>Delete</button>
   </div></>}
  </div>}

  {selectedSupport&&inspectorTab==='support'&&<div className="direct-insert" key={selectedSupport.id}>
   <h3>Inspector · Support {selectedSupport.id}</h3>
   <small>Host {selectedSupport.hostPipeId} · {selectedSupport.rows.map(r=>r.kind).join(' + ')}</small>
   <label>Station mm<EditNumber label="Inspector support station mm" value={selectedSupport.stationMm} commit={v=>perform(()=>apply(directMoveSupport(draft,selectedSupport.id,v),'Updated exact support station'))}/></label>
   <DirectSelectedRowsEditor p={p} id={selectedSupport.id}/>
   <button className="v0-delete" onClick={()=>perform(()=>{apply(directDeleteObject(draft,{kind:'support',id:selectedSupport.id}),'Deleted support '+selectedSupport.id);select(null);})}>Delete support</button>
  </div>}

  {selectedNode&&inspectorTab==='pipe'&&<div className="direct-insert">
   <h3>Inspector · Joint {selectedNode.id}</h3>
   <small>XYZ: {selectedNode.x}, {selectedNode.y}, {selectedNode.z} mm</small>
  </div>}

  <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${inspectorTab}`}>
  {inspectorTab==='pipe'&&<div className="direct-setup"><h3>Pipe modelling</h3><p>New placements inherit only the active project and line values. Unknown information stays blank.</p><div className="direct-fields">
   {field('Active line name',defaults.line,v=>update({line:v}))}
   <label>Active pipe profile<select aria-label="Direct active profile" value={defaults.profileId} onChange={e=>update({profileId:e.target.value})}><option value="">Choose profile</option>{draft.profiles.map(x=><option key={x.id} value={x.id}>{x.id} · {x.odMm} × {x.wallMm} mm</option>)}</select></label>
   {field('Project rating',defaults.rating,v=>update({rating:v}))}{field('Project facing',defaults.facing,v=>update({facing:v}))}
   {field('Project elbow radius mm',defaults.elbowRadius,v=>update({elbowRadius:v}),'number')}
  </div>
  <details open={!profile}><summary>Create pipe profile (exact dimensions)</summary><div className="direct-fields">
   {field('Project NPS',size.nps,v=>{Size(s=>({...s,nps:v}));Row('')})}{field('Project wall schedule',size.schedule,v=>{Size(s=>({...s,schedule:v}));Row('')})}
   {!p.catalogue?<button onClick={p.loadCatalogue}>Load project component catalogue</button>:<label>Exact pipe catalogue row<select aria-label="Project pipe catalogue row" value={row} onChange={e=>Row(e.target.value)}><option value="">Manual sizes (reviewed)</option>{pipeRows.slice(0,200).map(x=><option key={x.id} value={x.id}>{label(x)}</option>)}</select></label>}
   {!row&&<>{field('Project OD mm',size.od,v=>Size(s=>({...s,od:v})),'number')}{field('Project wall mm',size.wall,v=>Size(s=>({...s,wall:v})),'number')}{field('Project bore mm',size.bore,v=>Size(s=>({...s,bore:v})),'number')}{field('Profile dimension source',size.description,v=>Size(s=>({...s,description:v})))}</>}
  </div><button onClick={applyProfile}>Create and activate profile</button></details>  {p.mode==='pipe'&&<details><summary>Precise route coordinate rows</summary><label>Route point rows XYZ mm (one point per row)<textarea aria-label="Direct route coordinate rows" value={routeText} onChange={e=>RouteText(e.target.value)} placeholder="0,0,0"/></label><button onClick={()=>perform(()=>{const pts=routeText.trim().split(/\r?\n/).map(line=>{const v=line.split(/[\t,]+/);if(v.length!==3)throw Error('Each route point needs X,Y,Z in mm');return {x:n(v[0]!,'X'),y:n(v[1]!,'Y'),z:n(v[2]!,'Z')}});apply(directRoute(draft,defaults,pts),'Committed exact route from user-entered points');RouteText('')})}>Apply coordinate route</button></details>}
  <details><summary>Rapid physical route schedule / repeated assemblies</summary>
   {field('Chain start XYZ mm',chainStart,ChainStart)}<label><input type="checkbox" checked={independent} onChange={e=>Independent(e.target.checked)}/> Preserve independent coincident ports</label>
   <label>Physical segment rows, tab-separated: kind, end X/Y/Z mm, profile, reducer outlet, mass kg, reverse (Y), elbow radius after mm<textarea aria-label="Physical chain segment rows" value={chainText} onChange={e=>ChainText(e.target.value)} placeholder={'PIPE\t1000\t0\t0\t\t\t\t\t'}/></label>
   <button onClick={()=>perform(()=>{const start=chainStart.split(/[\t,]+/);if(start.length!==3)throw Error('Enter chain start X,Y,Z');const rows=chainText.split(/\r?\n/).filter(x=>x.trim()).map(line=>{const v=line.split('\t');if(v.length<4||v.length>9)throw Error('Each physical segment row needs kind + end X/Y/Z and optional metadata');const kind=(v[0]?.trim()||'PIPE') as 'PIPE'|'RIGID'|'REDUCER';if(!['PIPE','RIGID','REDUCER'].includes(kind))throw Error('Unsupported physical chain segment '+kind);if(v[7]?.trim()&&!['Y','N'].includes(v[7].trim()))throw Error('Reverse is Y or N');return {kind,end:{x:n(v[1]!,'X'),y:n(v[2]!,'Y'),z:n(v[3]!,'Z')},profileId:v[4]?.trim()||undefined,secondaryProfileId:v[5]?.trim()||undefined,mass:v[6]?.trim()?n(v[6],'kg'):null,reverse:v[7]?.trim()==='Y',elbowRadiusAfter:v[8]?.trim()?n(v[8],'elbow radius'):null}});const result=directChain(draft,defaults,{x:n(start[0]!,'X'),y:n(start[1]!,'Y'),z:n(start[2]!,'Z')},rows,independent);apply(result.draft,'Created '+result.generated.length+' physical segments in one transaction');ChainText('')})}>Apply physical chain rows</button>
  </details>
  </div>}
  {inspectorTab==='fitting'&&<div className="direct-setup"><h3>Fitting setup</h3><p>Uses the active line and profile shown above. Choose an exact compatible catalogue row or enter reviewed geometry.</p>
   <label>Standard valve type<select aria-label="Project valve type" value={defaults.valveType} onChange={e=>update({valveType:e.target.value})}><option value="">Unspecified</option>{['GATE','GLOBE','BALL','CHECK','BUTTERFLY','PLUG'].map(x=><option key={x}>{x}</option>)}</select></label>
   <DirectPalettePanel p={{...p,setMode:(m)=>p.setMode(m,false)}} paletteTab="components" onTabChange={()=>{}} search="" onSearchChange={()=>{}} inInspector/>
  </div>}
  {inspectorTab==='support'&&<div className="direct-setup"><h3>Support setup</h3><p>Choose or drag a support onto its host. Unstated support properties remain unknown.</p><div className="direct-fields">
   <label>Default support<select aria-label="Project default support" value={defaults.supportPreset} onChange={e=>update({supportPreset:e.target.value})}><option value="">Choose preset</option>{directSupportPresets.map(x=><option key={x}>{x}</option>)}</select></label>
   {field('Default support friction (optional)',defaults.supportFriction,v=>update({supportFriction:v}),'number')}{field('Default line-stop gap mm (optional)',defaults.supportGap,v=>update({supportGap:v}),'number')}
   <label>Rest direction<select aria-label="Project rest direction" value={defaults.restDirection} onChange={e=>update({restDirection:e.target.value})}><option value="">Undeclared</option>{['X','Y','Z'].map(x=><option key={x}>{x}</option>)}</select></label>
   <label><input type="checkbox" checked={defaults.restUnilateral} onChange={e=>update({restUnilateral:e.target.checked})}/>Rest unilateral</label>
  </div>
   <DirectPresetRowsEditor p={p}/>
   <DirectExactSupportPanel p={p}/>
   <DirectPalettePanel p={{...p,setMode:(m)=>p.setMode(m,false)}} paletteTab="supports" onTabChange={()=>{}} search="" onSearchChange={()=>{}} inInspector/>
  <details><summary>Exact grouped support station schedule</summary>
   <label>Support schedule rows, tab-separated<textarea aria-label="Exact support schedule rows" value={supportText} onChange={e=>SupportText(e.target.value)}/></label>
   <button onClick={()=>perform(()=>{const rows=supportText.split(/\r?\n/).filter(x=>x.trim()).map(line=>{const v=line.split('\t');if(v.length<5||v.length>11||!v[0]?.trim()||!v[1]?.trim()||!['Y','N'].includes(v[4]!))throw Error('Support row needs group, host, station, kind, Y/N');if(!!v[5]?.trim()!==!!v[6]?.trim())throw Error('Frame and direction must be supplied together');const optional=(i:number)=>v[i]?.trim()?n(v[i]!,'support metadata'):null;const row:AuthorSupportRow={kind:v[3] as SupportKind,unilateral:v[4]==='Y',gapMm:optional(8),stiffnessNPerMm:optional(9),springRateNPerMm:optional(10),...(v[7]?.trim()?{frictionCoefficient:optional(7)}:{}),...(v[5]?.trim()?{orientation:{frame:v[5] as 'GLOBAL'|'PIPE',direction:v[6]!}}:{})};return {id:v[0]!,hostId:v[1]!,stationMm:n(v[2]!,'station'),row}});const result=directSupportSchedule(draft,rows);apply(result.draft,'Placed '+result.ids.size+' explicit support locations');SupportText('')})}>Apply exact support schedule</button>
  </details>
  </div>}
  {inspectorTab==='checks'&&checks}
  </div>
  {(inspectorTab==='pipe'||inspectorTab==='fitting')&&<DirectPrecisionPanel p={p}/>}
  {inspectorTab!=='checks'&&<details><summary>Project preferences</summary><div className="direct-fields">
   <label><input type="checkbox" checked={defaults.remember} onChange={e=>update({remember:e.target.checked})}/>Remember project preferences</label>
  </div><div className="local-actions"><button onClick={save}>Save project defaults</button><button onClick={restore}>Use saved project defaults</button><button onClick={()=>{(resetProjectDefaults??(()=>setDefaults(emptyDirectDefaults())))();Source('Reset — no defaults')}}>Reset defaults</button>{defaults.line.trim()&&resetLineDefaults&&<button onClick={()=>{resetLineDefaults(defaults.line);Source('Project setup inherited')}}>Reset line override</button>}</div></details>}
 </section>;
}

export function DirectMasterTablePanel({p,onFocusEntity}:{p:DirectToolsProps;onFocusEntity?:(s:DirectSelection)=>void}){
 const {draft,defaults,selected,select,apply,perform}=p;
 const [search,Search]=useState(''),[page,Page]=useState(0),[group,Group]=useState<{ids:string[];revision:number}|null>(null);
 const rowRefs=useRef<Record<string,HTMLTableRowElement|null>>({});
 const all=useMemo(()=>[
  ...draft.components.map(c=>{
   const a=draft.nodes.find(nd=>nd.id===c.from),b=draft.nodes.find(nd=>nd.id===c.to);
   const dim=a&&b?distance(a,b).toFixed(1)+' mm':c.radiusMm?`R=${c.radiusMm}`:'';
   return {kind:'component' as const,id:c.id,type:c.kind,line:c.line,profile:c.profileId,detail:c.from&&c.to?`${c.from} → ${c.to} (${dim})`:c.center||dim};
  }),
  ...draft.supports.map(s=>({kind:'support' as const,id:s.id,type:s.rows.map(r=>r.kind).join('+'),line:draft.components.find(c=>c.id===s.hostPipeId)?.line??'',profile:s.hostPipeId,detail:`St ${s.stationMm.toFixed(1)} mm`})),
 ],[draft]);
 const filtered=all.filter(x=>!search||[x.id,x.type,x.line,x.profile,x.detail].some(v=>v.toLowerCase().includes(search.toLowerCase())));
 useEffect(()=>{
  if(selected){
   const i=filtered.findIndex(x=>x.id===selected.id&&x.kind===selected.kind);
   if(i>=0){
    Page(Math.floor(i/50));
    requestAnimationFrame(()=>rowRefs.current[`${selected.kind}:${selected.id}`]?.scrollIntoView({block:'nearest'}));
   }else if(search)Search('');
  }
 },[selected?.id,selected?.kind]);
 const selectedComponent=draft.components.find(c=>selected?.kind==='component'&&selected.id===c.id);
 const [selectedMass,SelectedMass]=useState('');useEffect(()=>{SelectedMass(selectedComponent?.dryMassKg==null?'':String(selectedComponent.dryMassKg))},[selectedComponent?.id,selectedComponent?.dryMassKg]);
 const selectedSupport=draft.supports.find(s=>selected?.kind==='support'&&selected.id===s.id);

 return <div className="direct-tools" data-direct-master-dock="true">
  <div className="local-actions">
   <strong>Master model table</strong>
   {field('Filter master model',search,v=>{Search(v);Page(0)})}
   <span>{filtered.length} records</span>
   <button onClick={()=>Group({ids:filtered.filter(x=>x.kind==='component'&&x.type==='PIPE').map(x=>x.id),revision:draft.revision})}>Review filtered pipe assignment</button>
   <button disabled={page===0} onClick={()=>Page(v=>v-1)}>Previous rows</button>
   <button disabled={(page+1)*50>=filtered.length} onClick={()=>Page(v=>v+1)}>Next rows</button>
  </div>
  {group&&<div role="status" className="catalogue-source">Apply active line/profile to {group.ids.length} filtered straight pipes? <button onClick={()=>perform(()=>{if(group.revision!==draft.revision)throw Error('Model changed; review scope again');apply(directAssignPipes(draft,group.ids,defaults.line,defaults.profileId),'Applied selected straight pipe properties in one transaction');Group(null)})}>Apply reviewed pipe assignment</button><button onClick={()=>Group(null)}>Cancel assignment</button></div>}
  <div className="direct-master-scroll" style={{maxHeight:'185px'}}>
   <table aria-label="Physical master model table">
    <thead><tr><th>Entity</th><th>Type</th><th>Line</th><th>Profile / Host</th><th>Span / Station</th></tr></thead>
    <tbody>{filtered.slice(page*50,page*50+50).map(x=>{
     const isSel=selected?.id===x.id&&selected.kind===x.kind;
     return <tr key={x.kind+':'+x.id} ref={el=>{rowRefs.current[`${x.kind}:${x.id}`]=el}} data-selected={isSel?'yes':'no'}>
      <td><button aria-label={'Master row '+x.id} aria-pressed={isSel} onClick={()=>{const sel={kind:x.kind,id:x.id};select(sel);onFocusEntity?.(sel);}}>{x.id}</button></td>
      <td>{x.type}</td><td>{x.line}</td><td>{x.profile}</td><td>{x.detail}</td>
     </tr>;
    })}</tbody>
   </table>
  </div>
  {selectedComponent&&selectedComponent.kind==='PIPE'&&(()=>{const a=draft.nodes.find(x=>x.id===selectedComponent.from)!,b=draft.nodes.find(x=>x.id===selectedComponent.to)!;return <div className="local-actions" key={selectedComponent.id+':'+draft.revision}><strong>{selectedComponent.id}</strong><label>Length mm<EditNumber label="Master selected pipe length mm" value={distance(a,b)} commit={v=>perform(()=>apply(directEditPipeLength(draft,selectedComponent.id,v),'Updated pipe length and connected ports'))}/></label>{(['from','to'] as const).flatMap(side=>(['x','y','z'] as const).map(axis=>{const point=side==='from'?a:b;return <label key={side+axis}>{side} {axis.toUpperCase()}<EditNumber label={'Master '+side+' '+axis.toUpperCase()+' mm'} value={point[axis]} commit={v=>perform(()=>apply(directEditPipeEnd(draft,selectedComponent.id,side,{x:point.x,y:point.y,z:point.z,[axis]:v} as PointMm),'Updated shared exact physical port'))}/></label>}))}</div>})()}
  {selectedSupport&&<label>Selected support station mm<EditNumber key={selectedSupport.id} label="Master support station mm" value={selectedSupport.stationMm} commit={v=>perform(()=>apply(directMoveSupport(draft,selectedSupport.id,v),'Updated exact support station'))}/></label>}
 </div>;
}

export function DirectAuthoringTools(p:DirectToolsProps){
 const [pt,Pt]=useState<'components'|'supports'|'search'>('components');
 const [search,Search]=useState('');
 return <div className="direct-tools"><DirectPalettePanel p={p} paletteTab={pt} onTabChange={Pt} search={search} onSearchChange={Search}/><DirectInspectorSetupPanel p={p}/><DirectMasterTablePanel p={p}/></div>;
}
