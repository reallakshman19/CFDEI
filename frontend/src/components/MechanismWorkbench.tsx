import {useDesktopWorkspace,WorkspaceDisclosure,DesktopModeBar,type DesktopView} from './DesktopWorkspace';
import {useResultHub} from './ResultHubContext';
import type {ImportedGeometry} from "../engineering/uxml/parse";
import type {SpatialTopology} from "../workspace/sourceSpatialTopology";
import type {CommonSharedSource} from "./CommonOperatingEvidencePanel";
import type {CommonCanvasEvidence} from "../workspace/commonFitAdapter";
import {useCallback,useEffect,useState,useRef,lazy,Suspense,type ReactNode} from "react";
import {mechanisms,mechanismCases} from "../engineering/mechanisms";
import {readProject,type LocalDraft,type LocalProject} from "../engineering/project";
import {sessionDraftFromProject} from "../engineering/sessionCaseReview";
import type {Method} from "../engineering/runner";
import type {SharedInputSource} from "../engineering/sharedInputReview";
import type {Catalog} from "../workspace/catalog";
import {LocalEngineeringWorkbench} from "./LocalEngineeringWorkbench";

const ExcitationSourcePanel=lazy(()=>import('./ExcitationSourcePanel'));
const StressDamageDiagnosticPanel=lazy(()=>import("./StressDamageDiagnosticPanel"));
const MeasuredHistoryDiagnosticPanel=lazy(()=>import("./MeasuredHistoryDiagnosticPanel"));
const DesktopResultDock=lazy(()=>import("./DesktopWorkspacePanels").then(m=>({default:m.DesktopResultDock})));
const ProjectCatalogPanel=lazy(()=>import("./ProjectCatalogPanel"));
const NetworkFoundationPanel=lazy(()=>import("./NetworkFoundationPanel"));
const CavitationNetworkPanel=lazy(()=>import("./CavitationNetworkPanel"));
const PrescribedSlugPanel=lazy(()=>import("./PrescribedSlugPanel"));
const LosslessMocPanel=lazy(()=>import("./LosslessMocPanel"));
const TransientReachPanel=lazy(()=>import("./TransientReachPanel"));
const SlugCandidatePanel=lazy(()=>import("./SlugCandidatePanel"));
const FitNetworkModalPanel=lazy(()=>import("./FitNetworkModalPanel"));
const SbcTopologyPanel=lazy(()=>import("./SbcTopologyPanel"));
const FipNetworkPanel=lazy(()=>import("./FipNetworkPanel"));
const FlareNetworkPanel=lazy(()=>import("./FlareNetworkPanel"));
const CommonOperatingEvidencePanel=lazy(()=>import("./CommonOperatingEvidencePanel"));
const DynamicMatrixDiagnosticPanel=lazy(()=>import("./DynamicMatrixDiagnosticPanel"));
const families=["FIT","FIP","TW","AIV","TRANS","CAV_FLASH","SBC"];
const references=["MECH","REC","RS"];
const selections=[...families,...references,"all"];
export const familyFor=(method:LocalDraft["method"])=>mechanisms.find(m=>m.methods.includes(method))?.id??"all";
function initialSelection(draft?:LocalDraft|null){
  if(draft)return familyFor(draft.method);
  try{const id=sessionStorage.getItem("cfdei-mechanism");if(id&&selections.includes(id))return id;}catch{/* Optional storage */}
  return "FIT";
}

export function MechanismWorkbench({draft,temporaryDraft=false,screening=false,scalarMounted=true,openNative,onCaseChange,openResults,fitPlantNavigator,fitPlantQuickNav}:{draft?:LocalDraft|null;temporaryDraft?:boolean;screening?:boolean;scalarMounted?:boolean;openNative?:()=>void;onCaseChange?:(p:LocalProject|null)=>void;openResults?:()=>void;fitPlantNavigator?:ReactNode;fitPlantQuickNav?:ReactNode}){
  const desktop=useDesktopWorkspace()&&!screening;
  const [desktopMode,setDesktopMode]=useState<DesktopView>("model"),[dockOpen,setDockOpen]=useState(false);
  const [selected,setSelected]=useState(()=>screening?"FIT":initialSelection(draft));
  const [entry,setEntry]=useState<{sequence:number;focus?:"benchmark"|"inputs";draft?:LocalDraft;temporary?:boolean}>({sequence:0,focus:draft?"inputs":undefined,draft:draft??undefined});
  const [importError,setImportError]=useState("");
  const [libraryOpen,setLibraryOpen]=useState(false),[libraryMounted,setLibraryMounted]=useState(false);
  const [cavOpen,setCavOpen]=useState(false),[cavMounted,setCavMounted]=useState(false);
  const [fitNetworkOpen,setFitNetworkOpen]=useState(false),[fitNetworkMounted,setFitNetworkMounted]=useState(false);
  const [prescribedSlugOpen,setPrescribedSlugOpen]=useState(false);
  const [mocOpen,setMocOpen]=useState(false);
  const [transOpen,setTransOpen]=useState(false),[transMounted,setTransMounted]=useState(false),[slugOpen,setSlugOpen]=useState(false),[slugMounted,setSlugMounted]=useState(false);
  const [sbcOpen,setSbcOpen]=useState(false),[sbcMounted,setSbcMounted]=useState(false);
  const [fipOpen,setFipOpen]=useState(false),[fipMounted,setFipMounted]=useState(false);
  const [flareOpen,setFlareOpen]=useState(false),[flareMounted,setFlareMounted]=useState(false);
  const [dynamicOpen,setDynamicOpen]=useState(false);
  const [networkOpen,setNetworkOpen]=useState(false),[networkMounted,setNetworkMounted]=useState(false);
  const [transferSource,setTransferSource]=useState<SharedInputSource|null>(null);
  const sessionDrafts=useRef(new Map<Method,LocalDraft>()),lastFamilyMethod=useRef(new Map<string,Method>()),sessionTemporary=useRef(false);
  const clearSessionDrafts=()=>{sessionDrafts.current.clear();lastFamilyMethod.current.clear();sessionTemporary.current=false};
  const captureSessionDraft=useCallback((p:LocalProject|null,temporary:boolean)=>{sessionTemporary.current=temporary;if(!p||!temporary)return;sessionDrafts.current.set(p.method,sessionDraftFromProject(p));lastFamilyMethod.current.set(familyFor(p.method),p.method)},[]);
  const getSessionDraft=useCallback((m:Method)=>sessionDrafts.current.get(m),[]);
  const [namedWorkspace,setNamedWorkspace]=useState(false),[currentCase,setCurrentCase]=useState<LocalProject|null>(null),[catalog,setCatalog]=useState<Catalog|null>(null);
  const [sharedGeometry,setSharedGeometry]=useState<ImportedGeometry|null>(null);
  const [sharedPipingGeometry,setSharedPipingGeometry]=useState<ImportedGeometry|null>(null);
  const [commonShared,setCommonShared]=useState<CommonSharedSource|null>(null),[commonOpen,setCommonOpen]=useState(false),[commonMounted,setCommonMounted]=useState(false);
  const [commonCanvas,setCommonCanvas]=useState<CommonCanvasEvidence|null>(null);
  const sharePipingGeometry=useCallback((g:ImportedGeometry|null)=>{setSharedPipingGeometry(g);setCommonCanvas(null);setCommonShared(g?{source:g,workingRevision:0}:null)},[]);
  const shareWorkingEvidence=useCallback((g:ImportedGeometry,working:SpatialTopology,workingRevision:number,open:boolean)=>{
    // Explicit sharing adopts a working topology into the common evidence
    // workspace only; existing AIV/FIP source graphs remain separate.
    if(open){setCommonShared({source:g,working,workingRevision});setCommonMounted(true);setCommonOpen(true);}
    else setCommonShared(prior=>prior?.source===g&&prior.working?{source:g,working,workingRevision}:prior);
  },[]);
  const [fitObservation,setFitObservation]=useState<LocalProject["modal_evidence"]>();
  const [standalone,setStandalone]=useState<{selected:string;geometry:ImportedGeometry|null;pipingGeometry:ImportedGeometry|null;fitObservation:LocalProject["modal_evidence"]}|null>(null);
  const [confirmExit,setConfirmExit]=useState(false);
  const beginNamed=()=>{clearSessionDrafts();setTransferSource(null);if(!namedWorkspace)setStandalone({selected,geometry:sharedGeometry,pipingGeometry:sharedPipingGeometry,fitObservation});setConfirmExit(false);setNamedWorkspace(true);};
  const exitNamed=()=>{clearSessionDrafts();setTransferSource(null);const prior=standalone;setNamedWorkspace(false);setConfirmExit(false);setStandalone(null);setLibraryOpen(false);setSharedGeometry(prior?.geometry??null);sharePipingGeometry(prior?.pipingGeometry??null);setFitObservation(prior?.fitObservation);choose(prior?.selected??"FIT");publishCase(null);setEntry(e=>({sequence:e.sequence+1}));};
  // Local-only observation of the last FIT run; it is never a field transfer.
  // A fresh/invalidated FIT case supersedes the earlier observation.
  const publishCase=useCallback((p:LocalProject|null)=>{
    onCaseChange?.(p);setCurrentCase(p);
    if(!screening&&p?.method==="FIT")setFitObservation(p.modal_evidence);
  },[onCaseChange,screening]);
  const idPrefix=screening?"screening-mechanism":"local-mechanism";
  const options=screening?selections.filter(x=>x!=="all"):desktop?selections.filter(x=>!references.includes(x)||x===selected):selections;
  const mechanism=mechanisms.find(m=>m.id===selected);
  useEffect(()=>{if(!screening)try{sessionStorage.setItem("cfdei-mechanism",selected);}catch{}},[screening,selected]);
  const choose=(id:string)=>{
    setSelected(id);
    if(!screening)try{sessionStorage.setItem("cfdei-mechanism",id);}catch{/* Optional persistence. */}
  };
  // A null family is the generic network / section editor above the tabs.
  const showEditor=(family:string|null)=>{
    if(!family){setNetworkMounted(true);setNetworkOpen(true);return;}
    if(family==="SLUG"){choose("TRANS");setSlugMounted(true);setSlugOpen(true);setTransOpen(false);return;}
    if(family==="FIT_NETWORK"){choose("FIT");setFitNetworkMounted(true);setFitNetworkOpen(true);return;}
    choose(family);if(family==="AIV"){setFlareMounted(true);setFlareOpen(true);}if(family==="FIP"){setFipMounted(true);setFipOpen(true);}if(family==="SBC"){setSbcMounted(true);setSbcOpen(true);}if(family==="TRANS"){setTransMounted(true);setTransOpen(true);setSlugOpen(false);}if(family==="CAV_FLASH"){setCavMounted(true);setCavOpen(true);}
  };
  const {nav,resetNavigation}=useResultHub();
  useEffect(()=>{if(screening||!nav)return;if(nav.family==="COMMON_EVIDENCE"){setCommonMounted(true);setCommonOpen(true);return;}if(nav.family==="FIT_NETWORK"){showEditor("FIT_NETWORK");return;}if(nav.family==="SLUG"){showEditor("SLUG");return;}const family=nav.family==="BRANCH_ACOUSTIC"?"FIP":nav.family;if(family==="FIT")setFitNetworkOpen(false);
    if(nav.selection&&families.includes(family))showEditor(family);
    else if(!nav.selection&&family===selected){if(family==="AIV")setFlareOpen(false);if(family==="FIP")setFipOpen(false);if(family==="SBC")setSbcOpen(false);if(family==="TRANS")setTransOpen(false);if(family==="CAV_FLASH")setCavOpen(false);}
  },[nav,screening]);
  // Returning to an already-mounted graph must not remount or adopt physics.
  useEffect(()=>{if(!desktop)return;const id=selected;const open=id==="FIT"?fitNetworkOpen:id==="AIV"?flareOpen:id==="FIP"?fipOpen:id==="SBC"?sbcOpen:id==="TRANS"?transOpen||slugOpen:id==="CAV_FLASH"?cavOpen:false;if(!open)return;const t=requestAnimationFrame(()=>{const node=Array.from(document.querySelectorAll<HTMLElement>('[data-uxg-anchor="model"][data-uxg-has-content="yes"]')).find(el=>el.getClientRects().length&&!el.closest("[hidden]"));if(node)node.scrollIntoView({block:"start"})});return ()=>cancelAnimationFrame(t)},[desktop,selected,fitNetworkOpen,flareOpen,fipOpen,sbcOpen,transOpen,slugOpen,cavOpen]);
  const select=(id:string)=>{if(id===selected)return;setTransferSource(currentCase?{method:currentCase.method,caseId:currentCase.case_context?.id??"Current scalar case",name:currentCase.case_context?.name,inputs:{...currentCase.inputs},origin:currentCase.input_origin,...(currentCase.method==="FIT"&&currentCase.case_context?.id&&typeof currentCase.result?.values.governing_lof==="number"&&Number.isFinite(currentCase.result.values.governing_lof)?{fitMain:{caseId:currentCase.case_context.id,name:currentCase.case_context.name,lof:currentCase.result.values.governing_lof,inputs:{...(currentCase.effective_inputs??currentCase.inputs)},basis:"Explicit historical scalar FIT governing screening score; review actual main-line association and conditions"}}:{})}:null);resetNavigation();choose(id);
    const preserve=!screening&&(namedWorkspace||sessionTemporary.current);
    const prior=preserve?lastFamilyMethod.current.get(id):undefined,restore=prior?sessionDrafts.current.get(prior):undefined;
    setEntry(e=>preserve?{sequence:e.sequence+1,draft:restore,focus:restore?undefined:"inputs",temporary:!namedWorkspace}:{sequence:e.sequence+1});
    if(references.includes(id))publishCase(null);};
  const enter=(focus:"benchmark"|"inputs")=>{clearSessionDrafts();setTransferSource(null);resetNavigation();setEntry(e=>({sequence:e.sequence+1,focus}));};
  const importCase=async(file:File)=>{
    setImportError("");clearSessionDrafts();setTransferSource(null);
    try{
      const imported=readProject(await file.text());
      // Ordinary cases always reopen in their actual engineering family;
      // only diagnostic methods without a family belong in Advanced.
      resetNavigation();choose(familyFor(imported.method));setNamedWorkspace(false);
      setEntry(e=>({sequence:e.sequence+1,focus:"inputs",draft:imported}));
    }catch(error){setImportError(error instanceof Error?error.message:String(error));}
  };
  return <section className={"mechanism-workbench"+(desktop?" uxg-mechanisms":"")} aria-label="EI mechanism modules">
    <div className={desktop?"uxg-setup-strip":undefined}>
    {!screening&&<WorkspaceDisclosure title="Case entry · benchmark, import and project controls"><section className="local-workbench local-entry" aria-label="Case entry">
      <div><h2>Case entry</h2><p>{references.includes(selected)?"Reference mechanism: scalar cases and benchmarks are unavailable. Use the separate reviewed diagnostics below.":"Desktop browser models · no API or login required."}</p></div>
      <div className="local-actions">
        <button disabled={!families.includes(selected)||confirmExit} title={references.includes(selected)?"This reference mechanism has no scalar benchmark. Use its reviewed diagnostics below.":undefined} onClick={()=>enter("benchmark")}>Open a benchmark</button>
        <button disabled={!families.includes(selected)||confirmExit} title={references.includes(selected)?"This reference mechanism has no scalar case. Use its reviewed diagnostics below.":undefined} onClick={()=>enter("inputs")}>Start a case</button>

        <button aria-expanded={networkOpen} onClick={()=>{setNetworkMounted(true);setNetworkOpen(v=>!v)}}>{networkOpen?"Hide network draft":"Open network / section draft"}</button>
        <label className="local-file">Import case JSON<input aria-label="Import any local case JSON" type="file" disabled={namedWorkspace} accept=".json,application/json" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";if(file)void importCase(file);
        }}/></label>
      </div>
      {namedWorkspace&&<div className="local-actions"><span>Named project workspace · standalone autosave protected.</span><button onClick={()=>setConfirmExit(true)}>Exit named workspace</button></div>}
      {confirmExit&&namedWorkspace&&<div role="alert" className="case-risk"><p>Return to the previous standalone draft? Unsaved named case changes will be discarded. Save an immutable revision or export the current case first. Existing saved revisions remain unchanged.</p><button onClick={exitNamed}>Exit and restore standalone draft</button><button onClick={()=>setConfirmExit(false)}>Keep named workspace</button></div>}
      {importError&&<p role="alert">{importError}</p>}
      {desktop&&selected==="FIT"&&fitPlantNavigator}
    </section></WorkspaceDisclosure>}
    {!screening&&networkMounted&&<div hidden={!networkOpen}><Suspense fallback={<p role="status">Loading network authoring…</p>}><NetworkFoundationPanel/></Suspense></div>}
    {!screening&&<details className="r14-library-entry" open={libraryOpen} onToggle={e=>{setLibraryOpen(e.currentTarget.open);if(e.currentTarget.open)setLibraryMounted(true);}}><summary>Offline projects and catalogs{namedWorkspace?" · named case workspace":""}</summary>
      {libraryMounted&&<Suspense fallback={<p>Loading local library…</p>}><ProjectCatalogPanel current={currentCase} geometry={sharedGeometry} onCatalog={setCatalog} onShowEditor={f=>{showEditor(f);setLibraryOpen(false);}} onOpen={(d,g)=>{beginNamed();choose(familyFor(d.method));setFitObservation(undefined);setSharedGeometry(g);sharePipingGeometry(null);setEntry(e=>({sequence:e.sequence+1,focus:"inputs",draft:d}));setLibraryOpen(false);}} onNew={()=>{beginNamed();setSharedGeometry(null);sharePipingGeometry(null);setFitObservation(undefined);if(references.includes(selected)||selected==="all")choose("FIT");setEntry(e=>({sequence:e.sequence+1,focus:"inputs"}));setLibraryOpen(false);}}/></Suspense>}
    </details>}
    </div>
    <div className={desktop?"uxg-navigation-strip":undefined}><div className="mechanism-tabs" role="tablist" aria-label="Screening mechanisms">
      {options.map(id=><button key={id} type="button" role="tab" id={idPrefix+"-"+id}
        className={references.includes(id)?"reference-tab":id==="all"?"advanced-tab":undefined}
        aria-selected={selected===id} aria-controls={idPrefix+"-panel"} tabIndex={selected===id?0:-1}
        onClick={()=>select(id)} onKeyDown={event=>{
          const index=options.indexOf(id);
          const next=event.key==="Home"?0:event.key==="End"?options.length-1:
            event.key==="ArrowLeft"?(index+options.length-1)%options.length:
            event.key==="ArrowRight"?(index+1)%options.length:null;
          if(next===null)return;
          event.preventDefault();select(options[next]);document.getElementById(idPrefix+"-"+options[next])?.focus();
        }}>{id==="all"?"Advanced Diagnostics":id==="CAV_FLASH"?"CAV/FLASH":id}</button>)}
    </div>
    {desktop&&<label className="uxg-reference-picker">Reference<select aria-label="Reference mechanism" value={references.includes(selected)?selected:""} onChange={e=>{if(e.target.value)select(e.target.value)}}><option value="">MECH / REC / RS</option>{references.map(x=><option key={x}>{x}</option>)}</select></label>}
    {desktop&&<DesktopModeBar view={desktopMode} onView={v=>{setDesktopMode(v);setDockOpen(v==="results")}}/>}</div>
    {!screening&&commonShared&&<div className="local-actions"><button aria-expanded={commonOpen} onClick={()=>{setCommonMounted(true);setCommonOpen(v=>!v)}}>{commonOpen?"Hide common operating evidence":"Open common operating evidence"}</button><span>Common source: {commonShared.source.draft.source.fileName} · working rev {commonShared.workingRevision}</span></div>}
    {!screening&&commonShared&&commonMounted&&<div hidden={!commonOpen}><Suspense fallback={<p role="status">Loading common source evidence…</p>}><CommonOperatingEvidencePanel shared={commonShared} onCanvasEvidence={setCommonCanvas}/></Suspense></div>}
    <div role="tabpanel" id={idPrefix+"-panel"} aria-labelledby={idPrefix+"-"+selected}>
      {!screening&&selected==="all"&&<Suspense fallback={<p>Loading measured history diagnostic…</p>}><MeasuredHistoryDiagnosticPanel/></Suspense>}
      {!screening&&selected==="all"&&<Suspense fallback={<p>Loading signed stress diagnostic…</p>}><StressDamageDiagnosticPanel/></Suspense>}
      {desktop&&selected==="FIT"&&!fitNetworkOpen&&fitPlantQuickNav}
      {!screening&&selected==="FIT"&&<div className="local-actions uxg-mode-switch"><button aria-expanded={fitNetworkOpen} onClick={()=>{setFitNetworkMounted(true);setFitNetworkOpen(v=>!v);}}>{fitNetworkOpen?"Return to existing FIT calculator":"Open FIT network modal editor"}</button></div>}
      {!screening&&fitNetworkMounted&&<div hidden={!fitNetworkOpen||selected!=="FIT"}><Suspense fallback={<p>Loading continuous modal candidate…</p>}><FitNetworkModalPanel geometry={sharedGeometry} onSharePipingGeometry={sharePipingGeometry} onShareWorkingEvidence={shareWorkingEvidence} commonCanvasEvidence={commonCanvas}/></Suspense></div>}
      {!screening&&selected==="AIV"&&<div className="local-actions uxg-mode-switch"><button aria-expanded={flareOpen} onClick={()=>{setFlareMounted(true);setFlareOpen(v=>!v);}}>{flareOpen?"Return to single-device calculator":"Open flare network editor"}</button></div>}
      {!screening&&flareMounted&&<div hidden={!flareOpen||selected!=="AIV"}><Suspense fallback={<p>Loading local flare workspace…</p>}><FlareNetworkPanel geometry={sharedGeometry} pipingGeometry={sharedPipingGeometry}/></Suspense></div>}
      {!screening&&selected==="FIP"&&<div className="local-actions uxg-mode-switch"><button aria-expanded={fipOpen} onClick={()=>{setFipMounted(true);setFipOpen(v=>!v);}}>{fipOpen?"Return to legacy FIP calculator":"Open FIP acoustic network editor"}</button></div>}
      {!screening&&fipMounted&&<div hidden={!fipOpen||selected!=="FIP"}><Suspense fallback={<p>Loading FIP workspace…</p>}><FipNetworkPanel geometry={sharedGeometry} pipingGeometry={sharedPipingGeometry}/></Suspense></div>}
      {!screening&&selected==="SBC"&&<div className="local-actions uxg-mode-switch"><button aria-expanded={sbcOpen} onClick={()=>{setSbcMounted(true);setSbcOpen(v=>!v);}}>{sbcOpen?"Return to legacy SBC calculator":"Open SBC topology editor"}</button></div>}
      {!screening&&sbcMounted&&<div hidden={!sbcOpen||selected!=="SBC"}><Suspense fallback={<p>Loading SBC workspace…</p>}><SbcTopologyPanel geometry={sharedGeometry} catalog={catalog}/></Suspense></div>}
      {!screening&&selected==="TRANS"&&<div className="local-actions compact-transient-tools" aria-label="Transient model tools"><button aria-expanded={prescribedSlugOpen} onClick={()=>setPrescribedSlugOpen(v=>!v)}>{prescribedSlugOpen?"Close prescribed slug momentum diagnostic":"Open prescribed slug momentum diagnostic"}</button><button aria-expanded={mocOpen} onClick={()=>setMocOpen(v=>!v)}>{mocOpen?"Close bounded lossless MOC diagnostic":"Open bounded lossless MOC diagnostic"}</button><button aria-expanded={transOpen} onClick={()=>{setTransMounted(true);setTransOpen(v=>!v);setSlugOpen(false);}}>{transOpen?"Return to legacy transient calculator":"Open transient reach editor"}</button><button aria-expanded={slugOpen} onClick={()=>{setSlugMounted(true);setSlugOpen(v=>!v);setTransOpen(false);}}>{slugOpen?"Return from slug candidate":"Open slug force and history editor"}</button></div>}
      {!screening&&selected==="TRANS"&&prescribedSlugOpen&&<Suspense fallback={<p>Loading prescribed slug…</p>}><PrescribedSlugPanel/></Suspense>}
      {!screening&&selected==="TRANS"&&mocOpen&&<Suspense fallback={<p>Loading bounded MOC…</p>}><LosslessMocPanel/></Suspense>}
      {!screening&&slugMounted&&<div hidden={!slugOpen||selected!=="TRANS"}><Suspense fallback={<p>Loading slug candidate…</p>}><SlugCandidatePanel/></Suspense></div>}
      {!screening&&transMounted&&<div hidden={!transOpen||selected!=="TRANS"}><Suspense fallback={<p>Loading transient workspace…</p>}><TransientReachPanel geometry={sharedGeometry} catalog={catalog}/></Suspense></div>}
      {!screening&&selected==="CAV_FLASH"&&<div className="local-actions uxg-mode-switch"><button aria-expanded={cavOpen} onClick={()=>{setCavMounted(true);setCavOpen(v=>!v);}}>{cavOpen?"Return to legacy cavitation calculator":"Open cavitation device network"}</button></div>}
      {!screening&&cavMounted&&<div hidden={!cavOpen||selected!=="CAV_FLASH"}><Suspense fallback={<p>Loading pressure-device workspace…</p>}><CavitationNetworkPanel geometry={sharedGeometry}/></Suspense></div>}
      <div hidden={!screening&&(selected==="FIT"&&fitNetworkOpen||selected==="AIV"&&flareOpen||selected==="FIP"&&fipOpen||selected==="SBC"&&sbcOpen||selected==="TRANS"&&(transOpen||slugOpen)||selected==="CAV_FLASH"&&cavOpen)}>
      {mechanism?.reference?<section className="local-workbench">
        <h2>{mechanism.title}</h2><p>Reference only in this phase. EI AVIFF 2008 {mechanism.locator}.</p><p>{mechanism.reference}</p>{!screening&&selected==="MECH"&&<><button aria-expanded={dynamicOpen} onClick={()=>setDynamicOpen(v=>!v)}>{dynamicOpen?"Close independent dynamic matrix diagnostic":"Open independent dynamic matrix diagnostic"}</button>{dynamicOpen&&<Suspense fallback={<p role="status">Loading matrix diagnostic…</p>}><DynamicMatrixDiagnosticPanel/></Suspense>}</>}
        {!screening&&(selected==="MECH"||selected==="REC"||selected==="RS")&&<Suspense fallback={<p>Loading reviewed source diagnostics…</p>}><ExcitationSourcePanel key={selected} mechanism={selected}/></Suspense>}
      </section>:scalarMounted?<LocalEngineeringWorkbench key={selected+":"+entry.sequence} draft={entry.draft} temporaryDraft={entry.temporary??Boolean(temporaryDraft&&entry.draft===draft)} entryFocus={entry.focus} openNative={openNative} hasEntryImport={!screening}
        namedWorkspace={namedWorkspace} catalog={catalog} transferSource={screening?null:transferSource} onSessionDraft={screening?undefined:captureSessionDraft} getSessionDraft={screening?undefined:getSessionDraft} onCaseChange={publishCase} openResults={openResults} sharedFitObservation={screening?undefined:fitObservation} sharedGeometry={screening?null:sharedGeometry} onSharedGeometryChange={screening?undefined:setSharedGeometry}
        scope={mechanism&&{id:mechanism.id,title:mechanism.title,methods:mechanism.methods,cases:mechanismCases(mechanism)}}/>:null}
      </div>
    </div>
    {desktop&&<Suspense fallback={<p role="status">Loading desktop results…</p>}><DesktopResultDock family={selected} open={dockOpen} onOpen={v=>{setDockOpen(v);setDesktopMode(v?"results":"model")}} openFull={openResults}/></Suspense>}
  </section>;
}
