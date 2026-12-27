import {authoredExportWithEndpointCustody as authoredExport,canonicalAuthorSupportStation} from '../engineering/uxml/directEndpointCustody';
import {placeAssembly} from '../engineering/uxml/directAssemblies';
import {emptyPrecision} from './DirectPrecisionPanel';
import {activeRoutePreview} from './DirectRouteAssemblyPanel';
import {useCanvasWorkspaceBudget} from './useCanvasWorkspaceBudget';
import {ViewportFullscreen} from './ViewportFullscreen';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {useStore} from 'zustand';
import {createAuthorStore,isMethodOverlayCurrent,type DirectSelection} from '../engineering/uxml/directAuthoringStore';
import {dryMassChangeNotice} from '../engineering/uxml/authorMassCustody';
import {directRoute,directSupport,directInline,directStandaloneFitting,directEditPipeEnd,type DirectPoint,type DirectMode,type InlinePlacement,type DirectInlineKind} from '../engineering/uxml/directAuthoring';
import {DirectPalettePanel,DirectInspectorSetupPanel,DirectMasterTablePanel,type DirectToolsProps} from './DirectAuthoringTools';
import {AuthoringChecksPanel} from './AuthoringChecksPanel';
import {authoredSupportGraphicRows} from '../engineering/graphicMapping/authoredSupportGraphic';
import {methodStatusLabel,prepareAuthorMethodStatus} from '../engineering/uxml/authorMethodStatus';
import {assertAuthoringEnvelope,componentKinds,supportKinds,fittingDimensions,terminalKinds,specialtyKinds,isTrueArcElbow,cornerSupportConflicts,blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,removeAuthorObject,type AuthorDraft,type AuthorProfile,type AuthorComponent,type AuthorSupportRow,type ComponentKind,type SupportKind,type EquipmentMeta,type NozzleMeta} from '../engineering/uxml/pipingAuthoring';
import {bindCatalogue,previousCatalogueRevision,rebindDraftLegacyCatalogue,profileDimensions,componentValues,eligibleComponentEntries,verifiedBinding,unpackCatalogue,normalizeClassRating,type CatalogueBinding,type Entry,type CatalogueChunk} from '../engineering/uxml/authorCatalogue';
import {previewPipeRoute,previewConvertVisualElbowsToTrueArc,previewAddEquipment,previewAttachNozzle,previewBranchInsertion,previewJointEdit,previewComponentReplacement,type CadPreview,type SignedAxis} from '../engineering/uxml/cadAuthoring';
import {supportTemplates,type SupportTemplate,type SupportOrientation} from '../engineering/uxml/authorSupportCatalogue';
import {scanAuthorTopoFix,previewAuthorTopoFix,readAuthorRepairHistory} from '../engineering/uxml/authorTopologyRepair';
import {operatingFields,previewOperatingAssignment,type OperatingKey,type OperatingPatch,type PressureReference} from '../engineering/uxml/authorOperatingData';
import {distance,interpolate,sub,scale,plus,unit,elbowArc,type PointMm} from '../engineering/uxml/model';
import {PipingComponentSvg} from './PipingSvgSymbols';
import {ScreenSpaceLabel,ScreenSpaceSymbol,glyphKindForSupport,glyphKindForComponent,type GlyphStatus} from './PipingGlyphs';
import {SvgEngineeringCanvas,svgLocalPoint,zoomCanvas,type CanvasView} from './SvgEngineeringCanvas';
import {orthographic,viewportInvScale,visibleLabels,ISO_PITCH,ISO_YAW,type LabelCandidate,type Orientation,type ViewportSize} from '../workspace/engineeringViewport';

const fmt=(v:number)=>Number(v.toPrecision(9)).toString();
const num=(v:string,label:string)=>{if(!v.trim()||!Number.isFinite(Number(v)))throw Error('Enter finite '+label);return Number(v)};
const optional=(v:string,label:string)=>v.trim()?num(v,label):null;
const profileFields=[['odMm','OD mm'],['wallMm','Wall mm'],['nominalBoreMm','Nominal size mm'],['temperatureC','Temperature °C'],['pressureKPa','Pressure kPa'],['metalDensity','Metal density kg/m³'],['fluidDensity','Fluid density kg/m³'],['insulationMm','Insulation thickness mm'],['insulationDensity','Insulation density kg/m³'],['corrosionMm','Corrosion allowance mm']] as const;
type ProfileForm={geometryOnly?:boolean;id:string;description:string;material:string;nps:string;schedule:string;pressureClass:string;facing:string;catalogue?:CatalogueBinding}&Record<typeof profileFields[number][0],string>;
const blankProfile=():ProfileForm=>({id:'',description:'',material:'',nps:'',schedule:'',pressureClass:'',facing:'',odMm:'',wallMm:'',nominalBoreMm:'',temperatureC:'',pressureKPa:'',metalDensity:'',fluidDensity:'',insulationMm:'',insulationDensity:'',corrosionMm:''});
type ComponentForm=Omit<AuthorComponent,'radiusMm'|'angleDeg'|'dryMassKg'|'hostStationMm'|'dimensions'>&{radiusMm:string;angleDeg:string;dryMassKg:string;hostStationMm:string;dimensions:Record<string,string>};
const blankComp=(kind:ComponentKind='PIPE'):ComponentForm=>({...blankAuthorComponent(kind),...(kind==='ELBOW'?{elbowRepresentation:'visual-corner' as const}:{}),...(kind==='EQUIPMENT'?{equipmentMeta:{equipmentType:'VESSEL',orientation:'VERTICAL',tag:''}}:{...(kind==='NOZZLE'?{nozzleMeta:{equipmentId:'',nozzleTag:''}}:{})}),radiusMm:'',angleDeg:'',dryMassKg:'',hostStationMm:'',dimensions:{}});
type SupportForm={frictionCoefficient:string;id:string;hostPipeId:string;stationMm:string;kind:SupportKind;unilateral:boolean;gapMm:string;stiffnessNPerMm:string;springRateNPerMm:string;orientation:string;vx:string;vy:string;vz:string;travel:string;coldLoad:string;template?:SupportTemplate};
const blankSupport=():SupportForm=>({frictionCoefficient:'',id:'',hostPipeId:'',stationMm:'',kind:'REST',unilateral:false,gapMm:'',stiffnessNPerMm:'',springRateNPerMm:'',orientation:'default',vx:'',vy:'',vz:'',travel:'',coldLoad:''});
type Tab='direct'|'profiles'|'joints'|'components'|'cad'|'supports'|'topofix'|'operating'|'review';
type View='iso'|'xy'|'xz'|'yz';
type Role='from'|'center'|'to'|'branch'|'branchOpposite';
const W=1000,H=560;
const INITIAL_VIEW:CanvasView={x:0,y:0,width:W,height:H};
const viewToOrientation=(v:View):Orientation=>v==='xy'?'plan':v==='xz'?'front':v==='yz'?'side':'iso';
const orientationToView=(o:Orientation):View=>o==='plan'?'xy':o==='front'?'xz':o==='side'?'yz':'iso';
const catalogueModules=import.meta.glob('../engineering/uxml/catalogue/[a-z0-9_]*-[0-9]*.json',{import:'default'});
let cataloguePromise:Promise<Entry[]>|null=null;
const loadRows=()=>cataloguePromise??=(Promise.all(Object.values(catalogueModules).map(f=>f())).then(chunks=>chunks.flatMap(c=>unpackCatalogue(c as CatalogueChunk))));
const rowLabel=(r:Entry)=>[r.nps,r.branchNps?'× '+r.branchNps:'',r.schedule?'SCH '+r.schedule:'',r.variant,r.id].filter(Boolean).join(' · ');
const npsNum=(s:string)=>{const [a,b='0']=s.split('+'),[numS,den='1']=b.split('/');return (Number(a)||0)+(Number(numS)||0)/(Number(den)||1)};
function CatalogueDetails({row}:{row:CatalogueBinding}){return <div className="catalogue-source"><strong>{row.id}</strong><small>{row.standard} · {row.version} · source row {row.sourceRow}</small><small>{row.note}</small><small>{Object.entries(row.fields).map(([k,[v]])=>k+': '+v).join(' · ')}</small></div>}
function Field({label,value,onChange,type='text',disabled=false}:{label:string;value:string;onChange:(v:string)=>void;type?:'text'|'number';disabled?:boolean}){return <label>{label}<input aria-label={label} disabled={disabled} type={type} step={type==='number'?'any':undefined} value={value} onChange={e=>onChange(e.target.value)}/></label>}

export function PipingAuthoringPanel({onClose,onAdopt}:{onClose:()=>void;onAdopt:(file:File)=>void}){
 const [modelStore]=useState(createAuthorStore);
 const draft=useStore(modelStore,s=>s.draft);
 const history=useStore(modelStore,s=>s.history);
 const future=useStore(modelStore,s=>s.future);
 const selected=useStore(modelStore,s=>s.selection);
 const defaults=useStore(modelStore,s=>s.defaults);
 const defaultSource=useStore(modelStore,s=>s.defaultSource);
 const projectSession=useStore(modelStore,s=>s.projectSession);
 const docks=useStore(modelStore,s=>s.docks);
 const activeMethod=useStore(modelStore,s=>s.activeMethod);
 const epoch=useStore(modelStore,s=>s.epoch);
 const storedMethodOverlay=useStore(modelStore,s=>s.activeMethod==='DIRECT'?undefined:s.methodOverlays[s.activeMethod]);
 const methodReview=useMemo(()=>activeMethod==='DIRECT'?null:prepareAuthorMethodStatus(draft,activeMethod),[draft,activeMethod]);
 useEffect(()=>{if(activeMethod!=='DIRECT'&&methodReview)modelStore.getState().setMethodOverlay(activeMethod,methodReview.overlay,epoch)},[activeMethod,methodReview,epoch,modelStore]);
 const methodOverlay=isMethodOverlayCurrent(storedMethodOverlay,draft.revision,epoch)?storedMethodOverlay:undefined;
 const advisory=(kind:'node'|'component'|'support',id:string)=>{
  const map=kind==='node'?methodOverlay?.nodeStatus:kind==='component'?methodOverlay?.edgeStatus:methodOverlay?.supportStatus;
  return map&&Object.prototype.hasOwnProperty.call(map,id)?map[id]:undefined;
 };
 const S=modelStore.getState().select;
 const setDock=modelStore.getState().setDockState;

 const [metric,Metric]=useState({clickDrag:0,dropdown:0,checkbox:0,fieldEntries:0,scheduleCells:0,keyDown:0,rawPointerDown:0});
 const dirty=useRef(new WeakSet<EventTarget>()),lastDrag=useRef(0);
 const tick=(key:keyof typeof metric,n=1)=>Metric(m=>({...m,[key]:m[key]+n}));
 const [directMode,DirectMode]=useState<DirectMode|'assembly'>('select');
 const [checksRequest,ChecksRequest]=useState(0);
 const [reviewProfileId,ReviewProfileId]=useState('');
 const [precision,Precision]=useState(emptyPrecision);
 useEffect(()=>{if(precision.startId&&!draft.nodes.some(n=>n.id===precision.startId))Precision(v=>({...v,startId:''}));},[draft.nodes,precision.startId]);
 const [directPlacement,DirectPlacement]=useState<InlinePlacement>({kind:'RIGID',length:0,mass:null});
 const [directStroke,DirectStroke]=useState<DirectPoint[]>([]);
 const [directOrtho,DirectOrtho]=useState(true);
 const [hoverStation,HoverStation]=useState<{hostId:string;stationMm:number;lengthMm:number;pt:PointMm;kind:string}|null>(null);
 const [exactSegLen,ExactSegLen]=useState('');
 const [labelFilter,LabelFilter]=useState<'all'|'selected'|'critical'|'none'>('all');
 const [showWorkTools,ShowWorkTools]=useState(false),[advancedTools,AdvancedTools]=useState(()=>typeof window==='undefined'||window.innerWidth>=1200);
 const advancedToolsTouched=useRef(false);
 useEffect(()=>{const sync=()=>{if(!advancedToolsTouched.current)AdvancedTools(window.innerWidth>=1200)};window.addEventListener('resize',sync);return()=>window.removeEventListener('resize',sync)},[]);
 const stroke=useRef<{id:number;points:DirectPoint[];move?:{id:string;side:'from'|'to'}}|null>(null);

 const [tab,Tab]=useState<Tab>('direct'),[profile,Profile]=useState<ProfileForm>(blankProfile),[joint,Joint]=useState({id:'',x:'',y:'',z:''}),[component,Component]=useState<ComponentForm>(blankComp),[support,Support]=useState<SupportForm>(blankSupport),[role,Role]=useState<Role>('from'),[view,V]=useState<View>('iso'),[plane,Plane]=useState('0'),[snap,Snap]=useState('100'),[place,Place]=useState(false),[labels,L]=useState(true),[separate,Separate]=useState(false),[axisStart,AxisStart]=useState(''),[axisDir,AxisDir]=useState('X+'),[axisLength,AxisLength]=useState(''),[status,T]=useState(''),[error,E]=useState(''),[preview,P]=useState<ReturnType<typeof authoredExport>|null>(null);
 const [canvasView,SetCanvasView]=useState<CanvasView>(INITIAL_VIEW);
 const [canvasSize,SetCanvasSize]=useState<ViewportSize>({width:1000,height:560});
 const onCanvasSize=useCallback((n:ViewportSize)=>SetCanvasSize(v=>Math.abs(v.width-n.width)<1&&Math.abs(v.height-n.height)<1?v:n),[]);

 const [catalogue,Cat]=useState<Entry[]|null>(null),[catalogueFilter,CatFilter]=useState(''),[npsFilter,NpsFilter]=useState(''),[schFilter,SchFilter]=useState(''),[profileChoice,ProfileChoice]=useState(''),[fittingChoice,FittingChoice]=useState('');
 const [fitClass,FitClass]=useState(''),[fitFacing,FitFacing]=useState(''),[fitSubtype,FitSubtype]=useState(''),[fitSearch,FitSearch]=useState('');
 const [legacyDraft,LegacyDraft]=useState<AuthorDraft|null>(null);
 const [exportTextModal,ExportModal]=useState<{title:string;fileName:string;content:string}|null>(null);
 useEffect(()=>{Precision(emptyPrecision());DirectPlacement({kind:'RIGID',length:0,mass:null});HoverStation(null);DirectStroke([]);ExactSegLen('');stroke.current=null;DirectMode('select');Profile(blankProfile);Joint({id:'',x:'',y:'',z:''});Component(blankComp());Support(blankSupport);Role('from');AxisStart('');SupportPick(false);OpIds([]);FixScan(null);FixIds([]);ProfileChoice('');FittingChoice('');Cad(null);P(null);},[projectSession]);
 const activateCatalogue=()=>{void loadRows().then(Cat).catch(e=>E('Catalogue load failed: '+String(e)))};
 const [authorSearch,AuthorSearch]=useState(''),[compactJoints,CompactJoints]=useState(false);
 const [opIds,OpIds]=useState<string[]>([]),[opLine,OpLine]=useState(''),[opSearch,OpSearch]=useState(''),[opBasis,OpBasis]=useState(''),[opRef,OpRef]=useState(''),[opValues,OpValues]=useState<Record<OperatingKey,string>>(()=>Object.fromEntries(operatingFields.map(k=>[k,''])) as Record<OperatingKey,string>);
 const [fixTol,FixTol]=useState('7'),[fixScan,FixScan]=useState<ReturnType<typeof scanAuthorTopoFix>|null>(null),[fixIds,FixIds]=useState<string[]>([]),[fixReason,FixReason]=useState('');
 const [supportPick,SupportPick]=useState(false),[stationSnap,StationSnap]=useState('1');
 const [cadMode,CadMode]=useState<'route'|'branch'|'move'|'equipment'>('route'),[cad,Cad]=useState<CadPreview|null>(null),[editTarget,EditTarget]=useState(''),[route,Route]=useState({id:'',line:'',profileId:'',startId:'',endId:'',mode:'axis' as 'axis'|'point'|'existing',axis:'X+' as SignedAxis,length:'',x:'',y:'',z:'',pick:'start' as 'start'|'end',autoElbow:false,bendRadius:''}),[branchPlan,BranchPlan]=useState({hostId:'',prefix:'',station:'',run:'',branch:'',axis:'Y+' as SignedAxis,secondary:'',mass:'',row:''}),[move,Move]=useState({id:'',x:'',y:'',z:''});
 const [eqForm,EqForm]=useState({id:'V-101',line:'PROCESS',profileId:'',tag:'V-101',equipmentType:'VESSEL' as EquipmentMeta['equipmentType'],orientation:'VERTICAL' as EquipmentMeta['orientation'],diameterMm:'1500',lengthMm:'4000',x:'0',y:'0',z:'0',pipeJointId:'',nozzleId:'N1-COMP',nozzleTag:'N1',projectionMm:'250'});

 useEffect(()=>{Cad(null)},[cadMode,route,branchPlan,move,eqForm,component,editTarget,fixIds,fixReason,opIds,opValues,opBasis,opRef]);
 useEffect(()=>{FixScan(null);FixIds([]);Cad(null)},[draft.revision,fixTol]);
 useEffect(()=>{OpIds(v=>v.filter(id=>draft.components.some(c=>c.id===id)))},[draft.revision]);
 // A reviewed fitting's dimensions and mass belong to its exact catalogue binding.
 // Clear them when the selected connection or filters no longer admit that row.
 useEffect(()=>{
  const row=directPlacement.catalogue;
  if(!row||!catalogue)return;
  const eligible=eligibleComponentEntries(catalogue,directPlacement.kind,draft.profiles.find(x=>x.id===defaults.profileId),draft.profiles.find(x=>x.id===directPlacement.secondaryProfileId),{pressureClass:defaults.rating||undefined,facing:defaults.facing||undefined,subtype:directPlacement.kind==='VALVE'?defaults.valveType||undefined:undefined});
  if(!eligible.some(x=>x.id===row.id)){
   DirectPlacement(v=>v.catalogue?.id===row.id?{...v,catalogue:undefined,length:0,mass:null,branchLength:undefined}:v);
   HoverStation(null);
   T('Fitting catalogue selection cleared: review a compatible row for the active profile.');
  }
 },[catalogue,directPlacement.catalogue,directPlacement.kind,directPlacement.secondaryProfileId,draft.profiles,defaults.profileId,defaults.rating,defaults.facing,defaults.valveType]);

 const canvasRef=useRef<HTMLDivElement>(null),svgRef=useRef<SVGSVGElement|null>(null);
 const by=new Map(draft.nodes.map(n=>[n.id,n])),pipes=draft.components.filter(c=>c.kind==='PIPE'),equipments=draft.components.filter(c=>c.kind==='EQUIPMENT');
 const safeDownload=(name:string,data:string,mime='application/json')=>{let u:string|undefined;const a=document.createElement('a');try{u=URL.createObjectURL(new Blob([data],{type:mime}));a.href=u;a.download=name;a.hidden=true;document.body.append(a);a.click()}catch{ExportModal({title:'Download blocked — Inspect / Copy Text',fileName:name,content:data});E('')}finally{a.remove();if(u){const url=u;setTimeout(()=>URL.revokeObjectURL(url),15000)}}};
 const clear=()=>{P(null);Cad(null);E('')};
 const commit=(next:AuthorDraft,message:string)=>{
  modelStore.getState().commit(next,draft);clear();T(message+(!/mass (?:was )?cleared|mass and catalogue data are unknown/i.test(message)?dryMassChangeNotice(draft,next):''));
 };
 const tryChange=(fn:()=>void)=>{try{fn()}catch(e){E(e instanceof Error?e.message:String(e));T('')}};
 const undo=()=>{if(!history.length)return;modelStore.getState().undo();if(tab==='direct'){DirectFrame(frameFor(view,modelStore.getState().draft));SetCanvasView(INITIAL_VIEW)}clear();T('Undid one authoring transaction')};
 const redo=()=>{if(!future.length)return;modelStore.getState().redo();if(tab==='direct'){DirectFrame(frameFor(view,modelStore.getState().draft));SetCanvasView(INITIAL_VIEW)}clear();T('Redid one authoring transaction')};
 const changeModel=(v:Partial<Pick<AuthorDraft,'name'|'basis'>>)=>{modelStore.getState().commit({...draft,...v,revision:draft.revision+1},draft);clear()};
 const addJoint=()=>tryChange(()=>{const n={id:joint.id.trim(),x:num(joint.x,'X mm'),y:num(joint.y,'Y mm'),z:num(joint.z,'Z mm')};commit(addAuthorNode(draft,n),'Added exact independent joint '+n.id);S({kind:'node',id:n.id});Joint(v=>({...v,id:''}));if(tab==='components')Component(v=>({...v,[role]:n.id}))});
 const proposeAxisPoint=()=>tryChange(()=>{const n=by.get(axisStart);if(!n)throw Error('Select an exact starting joint');const len=num(axisLength,'axis length mm');if(len<=0)throw Error('Axis length must be positive; choose signed axis direction');const dir=axisDir[0]!.toLowerCase() as 'x'|'y'|'z',point={x:n.x,y:n.y,z:n.z};point[dir]+=axisDir.endsWith('+')?len:-len;Joint(j=>({...j,x:String(point.x),y:String(point.y),z:String(point.z)}));T('Proposed exact signed-axis endpoint; enter ID and commit')});
 const addProfile=()=>tryChange(()=>{if(profile.catalogue)verifiedBinding(profile.catalogue,catalogue??[]);const p={id:profile.id.trim(),description:profile.description,material:profile.geometryOnly?'':profile.material,...(profile.geometryOnly?{geometryOnly:true}:{}),...(profile.nps?{nps:profile.nps}:{}),...(profile.schedule?{schedule:profile.schedule}:{}),...(profile.pressureClass?{pressureClass:profile.pressureClass}:{}),...(profile.facing?{facing:profile.facing}:{}),...(profile.catalogue?{catalogue:profile.catalogue}:{}),...Object.fromEntries(profileFields.map(([k,label])=>[k,k==='metalDensity'&&profile.geometryOnly?0:num(profile[k],label)]))} as unknown as AuthorProfile;commit(addAuthorProfile(draft,p),'Added explicit profile '+p.id);Profile(v=>({...v,id:''}));Component(c=>({...c,profileId:p.id}))});
 const addComponent=()=>tryChange(()=>{if(component.catalogue)verifiedBinding(component.catalogue,catalogue??[]);const c:AuthorComponent={...component,id:component.id.trim(),radiusMm:optional(component.radiusMm,'radius'),angleDeg:optional(component.angleDeg,'angle'),dryMassKg:optional(component.dryMassKg,'dry mass'),hostStationMm:optional(component.hostStationMm,'host station'),dimensions:Object.fromEntries(Object.entries(component.dimensions).filter(([,v])=>v.trim()).map(([k,v])=>[k,num(v,k)]))};if(editTarget){Cad(previewComponentReplacement(draft,editTarget,c));T('Review exact component replacement before applying');return}commit(addAuthorComponent(draft,c),'Added '+c.kind+' '+c.id);S({kind:'component',id:c.id});Component({...blankComp(c.kind),line:c.line,profileId:c.profileId,from:c.to,secondaryProfileId:c.secondaryProfileId});Role('to')});
 const addSupport=()=>tryChange(()=>{const orient:SupportOrientation|undefined=support.orientation==='default'?undefined:{frame:support.orientation.startsWith('LATERAL')||support.orientation.startsWith('AXIAL')?'PIPE':'GLOBAL',direction:support.orientation,...(support.orientation==='CUSTOM'?{vector:{x:num(support.vx,'X direction'),y:num(support.vy,'Y direction'),z:num(support.vz,'Z direction')}}:{})};const r:AuthorSupportRow={kind:support.kind,unilateral:support.unilateral,...(support.frictionCoefficient.trim()?{frictionCoefficient:num(support.frictionCoefficient,'source friction coefficient')}:{}),gapMm:optional(support.gapMm,'gap'),stiffnessNPerMm:optional(support.stiffnessNPerMm,'stiffness'),springRateNPerMm:optional(support.springRateNPerMm,'spring rate'),...(orient?{orientation:orient}:{}),...(support.template?{template:support.template}:{}),...(support.travel.trim()?{travelMm:num(support.travel,'travel')}:{}),...(support.coldLoad.trim()?{coldLoadN:num(support.coldLoad,'cold load')}:{})};const supplied=num(support.stationMm,'station'),station=canonicalAuthorSupportStation(draft,support.hostPipeId,supplied);commit(addAuthorSupportRow(draft,support.id.trim(),support.hostPipeId,station,r),'Placed explicit '+support.kind+' row at '+support.hostPipeId+' station '+station+' mm'+(station!==supplied?' · numerical tolerance resolved to exact endpoint':''));S({kind:'support',id:support.id.trim()})});
 const validate=(geometryOnly=false)=>tryChange(()=>{const out=authoredExport(draft,geometryOnly);P(out);T((geometryOnly?'Geometry-only authoring export; engineering qualification held: ':'New authoring draft validated: ')+out.topology.groups.length+' connected group(s), source-independent UXML ready');E('')});
 const applyNormalizedDraft=async(q:AuthorDraft)=>{let d={...blankAuthorDraft(),name:q.name,basis:q.basis,...(q.topologyRepairs?{topologyRepairs:readAuthorRepairHistory(q.topologyRepairs)}:{})};for(const n of q.nodes)d=addAuthorNode(d,n);const linked=q.profiles.some(x=>x.catalogue)||q.components.some(x=>x.catalogue);const rows=linked?await loadRows():[];if(linked)Cat(rows);for(const p of q.profiles){if(p.catalogue)verifiedBinding(p.catalogue,rows);d=addAuthorProfile(d,p)}for(const c of q.components){if(c.catalogue)verifiedBinding(c.catalogue,rows);d=addAuthorComponent(d,c)}for(const s of q.supports)for(const r of s.rows)d=addAuthorSupportRow(d,s.id,s.hostPipeId,s.stationMm,r);if(modelStore.getState().draft!==draft)throw Error('Model changed during restore; repeat the proposed import');modelStore.getState().replaceDraft(d);clear();T('Reopened independent authoring draft (no solver result)');if(d.nodes.length>300){CompactJoints(true);L(false)}AuthorSearch('');S(null);LegacyDraft(null);const pts=d.nodes.map(n=>projectFor(n,view)),loX=pts.length?Math.min(...pts.map(x=>x.x)):0,hiX=pts.length?Math.max(...pts.map(x=>x.x)):10000,loY=pts.length?Math.min(...pts.map(x=>x.y)):-5000,hiY=pts.length?Math.max(...pts.map(x=>x.y)):0;DirectFrame({baseScale:Math.min((W-100)/Math.max(1000,hiX-loX),(H-100)/Math.max(1000,hiY-loY)),cx:(loX+hiX)/2,cy:(loY+hiY)/2});SetCanvasView(INITIAL_VIEW)};
 const loadDraft=async(f:File)=>{try{if(f.size>10*1024*1024)throw Error('Authoring draft too large');const q=JSON.parse(await f.text()) as AuthorDraft;if(q.schema!=='CFDEI-piping-authoring/1')throw Error('Choose a CFDEI piping authoring draft');assertAuthoringEnvelope(q);const hasLegacy=q.profiles.some(p=>p.catalogue?.commit===previousCatalogueRevision)||q.components.some(c=>c.catalogue?.commit===previousCatalogueRevision);if(hasLegacy){const rows=await loadRows();Cat(rows);LegacyDraft(q);E('Legacy 25f7dcf8 catalogue provenance detected. Verify and apply explicit migration to PST-3D 454dfc8c below, or cancel.');return}await applyNormalizedDraft(q)}catch(e){E(String(e))}};
 const migrateLegacy=()=>tryChange(async()=>{if(!legacyDraft||!catalogue)return;const res=rebindDraftLegacyCatalogue(legacyDraft,catalogue);if(res.unmatchedIds.length)throw Error('Unmatched or tampered legacy bindings: '+res.unmatchedIds.slice(0,3).join('; '));await applyNormalizedDraft(res.draft);T(`Explicitly rebound ${res.migratedIds.length} legacy catalogue bindings to 454dfc8c.`)});

 const projectFor=(p:PointMm,v:View)=>v==='xy'?{x:p.x,y:-p.y}:v==='xz'?{x:p.x,y:-p.z}:v==='yz'?{x:p.y,y:-p.z}:orthographic(p,'iso',ISO_YAW,ISO_PITCH);
 const project=(p:PointMm)=>projectFor(p,view);
 const frameFor=(v:View,model:AuthorDraft=draft)=>{const pts=model.nodes.map(n=>projectFor(n,v)),loX=pts.length?Math.min(...pts.map(q=>q.x)):0,hiX=pts.length?Math.max(...pts.map(q=>q.x)):10000,loY=pts.length?Math.min(...pts.map(q=>q.y)):-5000,hiY=pts.length?Math.max(...pts.map(q=>q.y)):0;return {baseScale:Math.min((W-100)/Math.max(1000,hiX-loX),(H-100)/Math.max(1000,hiY-loY)),cx:(loX+hiX)/2,cy:(loY+hiY)/2}};
 const [directFrame,DirectFrame]=useState(()=>frameFor('iso'));
 const coords=draft.nodes.map(project),minX=coords.length?Math.min(...coords.map(p=>p.x)):0,maxX=coords.length?Math.max(...coords.map(p=>p.x)):10000,minY=coords.length?Math.min(...coords.map(p=>p.y)):-5000,maxY=coords.length?Math.max(...coords.map(p=>p.y)):5000,
 baseScale=tab==='direct'?directFrame.baseScale:Math.min((W-100)/Math.max(1000,maxX-minX),(H-100)/Math.max(1000,maxY-minY)),
 cx=tab==='direct'?directFrame.cx:(minX+maxX)/2,
 cy=tab==='direct'?directFrame.cy:(minY+maxY)/2;
 const p=(q:PointMm)=>{const v=project(q);return {x:W/2+(v.x-cx)*baseScale,y:H/2+(v.y-cy)*baseScale}};
 const invScale=viewportInvScale(canvasView,canvasSize);
 const pxPerMm=baseScale*(W/Math.max(1,canvasView.width));

 const jointHandles=new Map<string,{x:number;y:number}>();
 if(separate&&draft.nodes.length<=500){
  const unseen=new Set(draft.nodes.map(n=>n.id));
  while(unseen.size){
   const first=[...unseen][0]!,cluster=[first];unseen.delete(first);
   for(let i=0;i<cluster.length;i++){
    const a=p(by.get(cluster[i]!)!);
    for(const id of [...unseen]){const b=p(by.get(id)!);if(Math.hypot(a.x-b.x,a.y-b.y)<17*invScale){cluster.push(id);unseen.delete(id)}}
   }
   if(cluster.length>1){
    const qs=cluster.map(id=>p(by.get(id)!)),x=qs.reduce((s,q)=>s+q.x,0)/qs.length,y=qs.reduce((s,q)=>s+q.y,0)/qs.length,r=Math.max(22,cluster.length*5)*invScale;
    cluster.sort().forEach((id,i)=>jointHandles.set(id,{x:x+r*Math.cos(2*Math.PI*i/cluster.length),y:y+r*Math.sin(2*Math.PI*i/cluster.length)}));
   }
  }
 }

 const fit=()=>{SetCanvasView(INITIAL_VIEW);if(tab==='direct')DirectFrame(frameFor(view,activeRoutePreview(draft,defaults,precision)?.draft??draft))};
 const preset=(v:View)=>{V(v);SetCanvasView(INITIAL_VIEW);if(tab==='direct')DirectFrame(frameFor(v,activeRoutePreview(draft,defaults,precision)?.draft??draft))};
 const focusEntityOnCanvas=(sel:DirectSelection)=>{
  if(!sel)return;
  let pt:PointMm|undefined;
  if(sel.kind==='node')pt=by.get(sel.id);
  else if(sel.kind==='component'){const c=draft.components.find(x=>x.id===sel.id);const a=c?by.get(c.from):undefined,b=c?by.get(c.to):undefined,cp=c?by.get(c.center):undefined;pt=a&&b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2}:(cp??a)}
  else if(sel.kind==='support'){const s=draft.supports.find(x=>x.id===sel.id);const c=s?draft.components.find(x=>x.id===s.hostPipeId):undefined;const a=c?by.get(c.from):undefined,b=c?by.get(c.to):undefined;if(s&&a&&b)pt=interpolate(a,b,s.stationMm);}
  if(!pt)return;
  const q=p(pt);
  SetCanvasView(v=>{
   const padX=v.width*0.12,padY=v.height*0.12;
   const inView=q.x>=v.x+padX&&q.x<=v.x+v.width-padX&&q.y>=v.y+padY&&q.y<=v.y+v.height-padY;
   return inView?v:{...v,x:q.x-v.width/2,y:q.y-v.height/2};
  });
 };

 const previewPointAt=(q:{x:number;y:number})=>tryChange(()=>{
  if(view==='iso')throw Error('Choose Plan XY, Elevation XZ or Side YZ to place an exact workplane point');
  const spacing=num(snap,'snap mm'),value=num(plane,'plane coordinate mm');if(spacing<=0)throw Error('Snap spacing must be positive');
  const u=(q.x-W/2)/baseScale+cx,v=(q.y-H/2)/baseScale+cy,round=(a:number)=>Math.round(a/spacing)*spacing;
  const point=view==='xy'?{x:round(u),y:round(-v),z:value}:view==='xz'?{x:round(u),y:value,z:round(-v)}:{x:value,y:round(u),z:round(-v)};
  if(tab==='cad'&&cadMode==='route'){Route(rv=>({...rv,mode:'point',x:String(point.x),y:String(point.y),z:String(point.z)}));T('Proposed snapped route endpoint in mm; preview before commit')}
  else{Joint(j=>({...j,x:String(point.x),y:String(point.y),z:String(point.z)}));Tab('joints');setDock({inspectorOpen:true});T('Proposed exact workplane coordinates; enter joint ID and commit to add')}
 });
 const selectJoint=(id:string)=>{S({kind:'node',id});if(tab==='cad'){const n=by.get(id)!;if(cadMode==='route')Route(v=>v.pick==='start'?{...v,startId:id,pick:'end'}:{...v,endId:id,mode:'existing'});if(cadMode==='move')Move({id,x:String(n.x),y:String(n.y),z:String(n.z)});return}if(tab==='components'){Component(c=>({...c,[role]:id}));const next:Role=component.kind==='ELBOW'?(component.elbowRepresentation==='true-arc'?(role==='from'?'center':role==='center'?'to':'from'):'center'):role==='from'?(component.kind==='TEE'||component.kind==='CROSS'?'center':'to'):role==='center'?'to':role==='to'&&(component.kind==='TEE'||component.kind==='CROSS')?'branch':role==='branch'&&component.kind==='CROSS'?'branchOpposite':'from';Role(next)}else {const n=by.get(id)!;Joint({id:'',x:fmt(n.x),y:fmt(n.y),z:fmt(n.z)})}};
 const selectMember=(id:string,click?:{clientX:number;clientY:number})=>{S({kind:'component',id});if(tab==='operating')OpIds(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);if(tab==='cad'&&cadMode==='branch'&&pipes.some(c=>c.id===id))BranchPlan(v=>({...v,hostId:id,row:''}));if(tab==='supports'&&pipes.some(c=>c.id===id)){Support(v=>({...v,hostPipeId:id}));if(supportPick&&click&&svgRef.current)tryChange(()=>{const pipe=pipes.find(c=>c.id===id)!,a=by.get(pipe.from)!,b=by.get(pipe.to)!,A=p(a),B=p(b),q=svgLocalPoint(svgRef.current!,click.clientX,click.clientY),dx=B.x-A.x,dy=B.y-A.y,den=dx*dx+dy*dy,spacing=num(stationSnap,'station snap mm');if(den<1||spacing<=0)throw Error('Choose a visible pipe projection and positive support station snap');const t=Math.max(0,Math.min(1,((q.x-A.x)*dx+(q.y-A.y)*dy)/den)),length=distance(a,b),at=Math.max(0,Math.min(length,Math.round(t*length/spacing)*spacing));Support(v=>({...v,hostPipeId:id,stationMm:String(Number(at.toFixed(8)))}));E('');T('Proposed exact physical station '+at.toFixed(3)+' mm; review before placing')})}};
 const nodeSelect=(label:string,value:string,change:(s:string)=>void)=><label>{label}<select aria-label={label} value={value} onChange={e=>change(e.target.value)}><option value="">Choose joint…</option>{draft.nodes.map(n=><option key={n.id}>{n.id}</option>)}</select></label>;
 const profileSelect=(label:string,value:string,change:(s:string)=>void)=><label>{label}<select aria-label={label} value={value} onChange={e=>change(e.target.value)}><option value="">Choose explicit profile…</option>{draft.profiles.map(q=><option key={q.id} value={q.id}>{q.id} · {q.odMm} × {q.wallMm}{q.pressureClass?' · CL'+normalizeClassRating(q.pressureClass):''}</option>)}</select></label>;
 const pipeSelect=(label:string,value:string,change:(s:string)=>void)=><label>{label}<select aria-label={label} value={value} onChange={e=>change(e.target.value)}><option value="">Choose straight pipe…</option>{pipes.map(c=><option key={c.id}>{c.id}</option>)}</select></label>;
 const componentPaths=(c:AuthorComponent):PointMm[][]=>{const a=by.get(c.from),b=by.get(c.to),center=by.get(c.center),branch=by.get(c.branch),opp=by.get(c.branchOpposite??'');if(c.kind==='ELBOW'){if(!center)return [];if(isTrueArcElbow(c)&&a&&b&&c.radiusMm){try{const arc=elbowArc(a,center,b,c.radiusMm),radial=sub(a,arc.centerMm),axis=arc.planeNormal,cross={x:axis.y*radial.z-axis.z*radial.y,y:axis.z*radial.x-axis.x*radial.z,z:axis.x*radial.y-axis.y*radial.x};return [Array.from({length:17},(_,i)=>{const angle=arc.angleRad*i/16;return plus(arc.centerMm,plus(scale(radial,Math.cos(angle)),scale(cross,Math.sin(angle))))})]}catch{return [[a,center,b]]}}const ports=pipes.filter(q=>q.from===c.center||q.to===c.center);if(ports.length!==2||!c.radiusMm||!c.angleDeg)return [[center]];try{const u=unit(sub(by.get(ports[0]!.from===c.center?ports[0]!.to:ports[0]!.from)!,center)),v=unit(sub(by.get(ports[1]!.from===c.center?ports[1]!.to:ports[1]!.from)!,center)),cut=c.radiusMm*Math.tan(c.angleDeg*Math.PI/360),pa=plus(center,scale(u,cut)),pb=plus(center,scale(v,cut)),arc=elbowArc(pa,center,pb,c.radiusMm),radial=sub(pa,arc.centerMm),axis=arc.planeNormal,cross={x:axis.y*radial.z-axis.z*radial.y,y:axis.z*radial.x-axis.x*radial.z,z:axis.x*radial.y-axis.y*radial.x};return [Array.from({length:17},(_,i)=>{const angle=arc.angleRad*i/16;return plus(arc.centerMm,plus(scale(radial,Math.cos(angle)),scale(cross,Math.sin(angle))))})]}catch{return [[center]]}}
  if(!a||!b)return [];if(c.kind==='TEE'&&center&&branch)return [[a,center,b],[center,branch]];if(c.kind==='CROSS'&&center&&branch&&opp)return [[a,center,b],[branch,center,opp]];if(c.kind==='OLET'){const h=pipes.find(e=>e.id===c.hostPipeId);if(h&&c.hostStationMm!==null)return [[interpolate(by.get(h.from)!,by.get(h.to)!,c.hostStationMm),a,b]]}return [[a,b]]};

 const pipeCatalogueRows=(catalogue??[]).filter(r=>r.kind==='PIPE');
 const uniquePipeNps=[...new Set(pipeCatalogueRows.map(r=>r.nps))].sort((a,b)=>npsNum(a)-npsNum(b));
 const uniquePipeSch=[...new Set(pipeCatalogueRows.filter(r=>!npsFilter||r.nps===npsFilter).map(r=>r.schedule))].filter(Boolean).sort();
 const visiblePipeRows=pipeCatalogueRows.filter(r=>(!npsFilter||r.nps===npsFilter)&&(!schFilter||r.schedule===schFilter)&&rowLabel(r).toLowerCase().includes(catalogueFilter.toLowerCase()));
 const primaryProfile=draft.profiles.find(p=>p.id===component.profileId);
 const secondaryProfile=draft.profiles.find(p=>p.id===component.secondaryProfileId);
 const unfilteredKindEntries=eligibleComponentEntries(catalogue??[],component.kind,primaryProfile,secondaryProfile);
 const fitClasses=[...new Set(unfilteredKindEntries.map(r=>r.classRating).filter(Boolean) as string[])].sort((a,b)=>Number(normalizeClassRating(a))-Number(normalizeClassRating(b)));
 const fitFacings=[...new Set(unfilteredKindEntries.map(r=>r.facing).filter(f=>!!f&&f!=='NA') as string[])].sort();
 const fitSubtypes=[...new Set(unfilteredKindEntries.map(r=>r.subtype).filter(Boolean) as string[])].sort();
 const eligibleFittings=eligibleComponentEntries(catalogue??[],component.kind,primaryProfile,secondaryProfile,{pressureClass:fitClass||undefined,facing:fitFacing||undefined,subtype:fitSubtype||undefined,search:fitSearch||undefined});
 const applyProfileCatalogue=()=>tryChange(()=>{const r=visiblePipeRows.find(r=>r.id===profileChoice);if(!r)throw Error('Choose an exact catalogue row');const d=profileDimensions(r);Profile(v=>({...v,catalogue:bindCatalogue(r),nps:r.nps,schedule:r.schedule,description:r.id,odMm:String(d.odMm),wallMm:String(d.wallMm),nominalBoreMm:String(d.nominalBoreMm)}));T('Exact source pipe dimensions populated; enter explicit operating/material properties')});
 const applyFittingCatalogue=()=>tryChange(()=>{const r=eligibleFittings.find(r=>r.id===fittingChoice);if(!r)throw Error('Choose an exact compatible fitting row');const v=componentValues(r);Component(c=>({...c,catalogue:bindCatalogue(r),angleDeg:v.angleDeg===null?'':String(v.angleDeg),radiusMm:v.radiusMm===null?'':String(v.radiusMm),dryMassKg:v.dryMassKg===null?'':String(v.dryMassKg),dimensions:Object.fromEntries(Object.entries(v.dimensions).map(([k,val])=>[k,String(val)]))}));T('Exact fitting dimensions populated; selected geometry must match source center-to-end or overall length')});
 const previewRoute=()=>tryChange(()=>{const v=previewPipeRoute(draft,{id:route.id.trim(),line:route.line,profileId:route.profileId,startId:route.startId,endId:route.endId.trim(),end:route.mode==='existing'?'existing':'new',...(route.mode==='axis'?{axis:route.axis,lengthMm:num(route.length,'route length')}:(route.mode==='point'?{point:{x:num(route.x,'route X'),y:num(route.y,'route Y'),z:num(route.z,'route Z')}}:{})) ,...(route.autoElbow?{autoInsertElbow:true,elbowRadiusMm:optional(route.bendRadius,'bend radius')??undefined}:{})});Cad(v);E('');T('Review exact route preview')});
 const branchHost=pipes.find(c=>c.id===branchPlan.hostId),branchCatalogue=eligibleComponentEntries(catalogue??[],'TEE',draft.profiles.find(p=>p.id===branchHost?.profileId),draft.profiles.find(p=>p.id===branchPlan.secondary));
 const chooseBranchRow=(id:string)=>{const r=branchCatalogue.find(r=>r.id===id);BranchPlan(v=>r?{...v,row:id,run:String(r.fields.runCenterMm![0]),branch:String(r.fields.branchCenterMm![0]),mass:r.fields.dryMassKg?String(r.fields.dryMassKg[0]):''}:{...v,row:''})};
 const previewBranch=()=>tryChange(()=>{const row=branchPlan.row?branchCatalogue.find(r=>r.id===branchPlan.row):undefined;if(branchPlan.row&&!row)throw Error('Choose exact compatible tee catalogue row');if(row&&optional(branchPlan.mass,'tee dry mass')!==(row.fields.dryMassKg?.[0]??null))throw Error('Catalogue mass modified; detach exact tee row before custom use');Cad(previewBranchInsertion(draft,{hostId:branchPlan.hostId,prefix:branchPlan.prefix.trim(),stationMm:num(branchPlan.station,'branch station'),runCenterMm:num(branchPlan.run,'tee run length'),branchCenterMm:num(branchPlan.branch,'tee branch length'),branchAxis:branchPlan.axis,secondaryProfileId:branchPlan.secondary,catalogueRow:row,dryMassKg:optional(branchPlan.mass,'tee dry mass')}));E('');T('Review tee insertion; original host physically split only after commit')});
 const previewMove=()=>tryChange(()=>{Cad(previewJointEdit(draft,move.id,{x:num(move.x,'X'),y:num(move.y,'Y'),z:num(move.z,'Z')}));E('');T('Review exact joint edit before commit')});
 const opLabels:Record<OperatingKey,string>={material:'Material designation',temperatureC:'Temperature °C',pressureKPa:'Pressure kPa',metalDensity:'Metal density kg/m³',fluidDensity:'Fluid density kg/m³',insulationMm:'Insulation thickness mm',insulationDensity:'Insulation density kg/m³',corrosionMm:'Corrosion allowance mm'};
 const previewOperating=()=>tryChange(()=>{const patch=Object.fromEntries(operatingFields.filter(k=>opValues[k].trim()).map(k=>[k,k==='material'?opValues[k].trim():num(opValues[k],opLabels[k])])) as OperatingPatch;Cad(previewOperatingAssignment(draft,opIds,patch,opBasis,opRef?opRef as PressureReference:undefined));E('');T('Review exact selected component operating changes')});
 const scanFix=()=>tryChange(()=>{const scan=scanAuthorTopoFix(draft,num(fixTol,'TopoFix tolerance'));FixScan(scan);FixIds([]);Cad(null);E('');T('TopoFix audit complete: '+scan.rows.filter(r=>r.status==='ELIGIBLE').length+' eligible; no repair applied')});
 const previewFix=()=>tryChange(()=>{if(!fixScan||fixScan.revision!==draft.revision)throw Error('Scan current authoring topology first');Cad(previewAuthorTopoFix(draft,num(fixTol,'TopoFix tolerance'),fixIds,fixReason));E('');T('Review selected exact authored repairs before applying')});
 const applyCAD=()=>tryChange(()=>{if(!cad||cad.revision!==draft.revision)throw Error('CAD preview is stale; recompute');commit(cad.draft,cad.summary);if(editTarget){EditTarget('');Component(blankComp(component.kind));Role('from')}else if(tab==='operating'){OpValues(Object.fromEntries(operatingFields.map(k=>[k,''])) as Record<OperatingKey,string>);OpBasis('');OpRef('')}else if(tab==='cad'&&cadMode==='route'){Route(v=>({...v,startId:v.endId,endId:'',id:'',pick:'end'}))}});
 const beginReplacement=(c:AuthorComponent)=>{EditTarget(c.id);Component({...c,radiusMm:c.radiusMm===null?'':String(c.radiusMm),angleDeg:c.angleDeg===null?'':String(c.angleDeg),dryMassKg:c.dryMassKg===null?'':String(c.dryMassKg),hostStationMm:c.hostStationMm===null?'':String(c.hostStationMm),dimensions:Object.fromEntries(Object.entries(c.dimensions).map(([k,v])=>[k,String(v)]))});Tab('components');setDock({inspectorOpen:true});T('Edit selected component; exact port identities preserved on apply')};
 const axisSelect=(name:string,value:SignedAxis,onChange:(v:SignedAxis)=>void)=><label>{name}<select aria-label={name} value={value} onChange={e=>onChange(e.target.value as SignedAxis)}>{['X+','X-','Y+','Y-','Z+','Z-'].map(a=><option key={a}>{a}</option>)}</select></label>;
 const searchText=authorSearch.toLowerCase(),matches=(...v:(string|number)[])=>!searchText||v.join(' ').toLowerCase().includes(searchText),filteredNodes=draft.nodes.filter(n=>matches(n.id,n.x,n.y,n.z)),filteredComponents=draft.components.filter(c=>matches(c.id,c.kind,c.line)),filteredSupports=draft.supports.filter(s=>matches(s.id,s.hostPipeId,...s.rows.map(r=>r.kind)));
 const physicalDegree=new Map<string,number>();for(const c of draft.components)if(c.kind!=='ELBOW'&&c.kind!=='EQUIPMENT')for(const id of [c.from,c.to,...(c.kind==='TEE'||c.kind==='CROSS'?[c.branch]:[])])physicalDegree.set(id,(physicalDegree.get(id)??0)+1);

 const directPoint=(q:{x:number;y:number},exactSnap:boolean):DirectPoint=>{
  if(view==='iso')throw Error('Choose a Plan, Elevation or Side workplane for physical drag');
  const spacing=num(snap,'drawing snap mm'),value=num(plane,'workplane coordinate mm');if(spacing<=0)throw Error('Snap spacing must be positive');
  const snapTol=12*invScale,diffTol=4*invScale;
  if(exactSnap){const hits=draft.nodes.map(n=>({n,d:Math.hypot(p(n).x-q.x,p(n).y-q.y)})).filter(n=>n.d<snapTol).sort((a,b)=>a.d-b.d);if(hits.length>1&&hits[1]!.d-hits[0]!.d<diffTol)throw Error('Ambiguous projected ports; select exact port or change view');if(hits[0])return {...hits[0].n,nodeId:hits[0].n.id}}
  const u=(q.x-W/2)/baseScale+cx,v=(q.y-H/2)/baseScale+cy,round=(a:number)=>Math.round(a/spacing)*spacing;
  return view==='xy'?{x:round(u),y:round(-v),z:value}:view==='xz'?{x:round(u),y:value,z:round(-v)}:{x:value,y:round(u),z:round(-v)};
 };
 const findDirectHost=(q:{x:number;y:number},mode:'support'|'component',presetVal=defaults.supportPreset,explicit?:string)=>{
  const spacing=num(stationSnap,'station snap mm');if(spacing<=0)throw Error('Station snap must be positive');
  const hitTol=18*invScale,ambTol=4*invScale;
  const hits=draft.components.filter(c=>c.kind==='PIPE'||mode==='support'&&presetVal==='ANCHOR'&&c.kind==='RIGID').flatMap(c=>{
   const a=by.get(c.from)!,b=by.get(c.to)!,A=p(a),B=p(b),dx=B.x-A.x,dy=B.y-A.y,den=dx*dx+dy*dy;if(den<1e-6)return [];
   const t=Math.max(0,Math.min(1,((q.x-A.x)*dx+(q.y-A.y)*dy)/den)),L=distance(a,b),dist=Math.hypot(q.x-A.x-t*dx,q.y-A.y-t*dy);
   return [{c,dist,stationMm:Math.max(0,Math.min(L,Math.round(t*L/spacing)*spacing)),lengthMm:L}];
  }).filter(v=>v.dist<=hitTol&&(!explicit||v.c.id===explicit)).sort((a,b)=>a.dist-b.dist);
  if(!hits.length)throw Error('Drop on a visible straight pipe or reviewed rigid endpoint');
  if(hits.length>1&&hits[1]!.dist-hits[0]!.dist<ambTol)throw Error('Overlapping projected hosts: choose exact component or change view');
  return hits[0]!;
 };
 const placeDirect=(q:{x:number;y:number},mode:'support'|'component',presetVal=defaults.supportPreset,kind=directPlacement.kind,explicit?:string)=>tryChange(()=>{
  const host=findDirectHost(q,mode,presetVal,explicit);
  const result=mode==='support'?directSupport(draft,host.c.id,host.stationMm,presetVal,defaults):directInline(draft,host.c.id,host.stationMm,{...directPlacement,kind,...(kind!==directPlacement.kind?{catalogue:undefined}:{})});
  HoverStation(null);
  commit(result.draft,'Placed '+result.id+' at exact station '+fmt('stationMm' in result?result.stationMm:host.stationMm)+' mm'+('stationAdjusted' in result&&result.stationAdjusted?' · numerical tolerance resolved to exact endpoint':'')+('warning' in result&&typeof result.warning==='string'&&result.warning?' · '+result.warning:''));
  S({kind:mode==='support'?'support':'component',id:result.id});
 });
 const appendDirectPoint=(points:DirectPoint[],q:DirectPoint,exact=false)=>{
  const last=points[points.length-1]!;if(distance(last,q)<1e-6)return points;
  if(directOrtho&&!q.nodeId&&!exact){const axes=(view==='xy'?['x','y']:view==='xz'?['x','z']:['y','z']) as ('x'|'y'|'z')[];const a=axes[0]!,b=axes[1]!,copy={...q};if(Math.abs(q[a]-last[a])>=Math.abs(q[b]-last[b]))copy[b]=last[b];else copy[a]=last[a];q=copy;if(distance(last,q)<1e-6)return points}
  if(points.length>=2&&!last.nodeId){const prev=points[points.length-2]!,u=sub(last,prev),v=sub(q,last);const cross=Math.hypot(u.y*v.z-u.z*v.y,u.z*v.x-u.x*v.z,u.x*v.y-u.y*v.x);if(cross<=1e-7*Math.max(1,distance(prev,last)*distance(last,q))&&u.x*v.x+u.y*v.y+u.z*v.z>0)return [...points.slice(0,-1),q]}
  return [...points,q]
 };
 const applyExactSegmentLength=()=>tryChange(()=>{
  const len=num(exactSegLen,'segment length mm');if(len<=0)throw Error('Segment length must be positive');
  const startNode=selected?.kind==='node'?by.get(selected.id):draft.nodes[draft.nodes.length-1];
  if(!startNode)throw Error('Select or add a start joint first');
  const dir=view==='yz'?{x:0,y:1,z:0}:{x:1,y:0,z:0};
  const endPt=plus(startNode,scale(dir,len));
  const next=directRoute(draft,defaults,[{...startNode,nodeId:startNode.id},endPt]);
  commit(next,'Routed exact '+len+' mm pipe segment from '+startNode.id);
  ExactSegLen('');
 });

 const selectedComponent=selected?.kind==='component'?draft.components.find(c=>c.id===selected.id):undefined;
 const selectedNode=selected?.kind==='node'?by.get(selected.id):undefined;
 const cpConflicts=cornerSupportConflicts(draft),isLod=draft.components.length>400;

 // Build screen-space collision-filtered label set for top overlay layer (<g data-layer="labels">)
 const activeLabels=useMemo(()=>{
  if(!labels||labelFilter==='none')return new Set<string>();
  const cands:LabelCandidate[]=[];
  for(const c of draft.components){
   const a=by.get(c.from),b=by.get(c.to);if(!a||!b)continue;
   const m=p({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
   const isSel=selected?.kind==='component'&&selected.id===c.id;
   if(labelFilter==='selected'&&!isSel)continue;
   if(labelFilter==='critical'&&!isSel&&c.kind==='PIPE')continue;
   cands.push({id:'c:'+c.id,x:m.x,y:m.y-12*invScale,text:c.id,priority:isSel?120:c.kind==='PIPE'?30:55});
  }
  for(const s of draft.supports){
   const c=draft.components.find(q=>q.id===s.hostPipeId);if(!c)continue;
   const a=by.get(c.from),b=by.get(c.to);if(!a||!b)continue;
   const q=p(interpolate(a,b,s.stationMm));
   const isSel=selected?.kind==='support'&&selected.id===s.id;
   if(labelFilter==='selected'&&!isSel)continue;
   cands.push({id:'s:'+s.id,x:q.x,y:q.y+18*invScale,text:s.id,priority:isSel?125:65});
  }
  if(tab!=='direct'){
   for(const n of draft.nodes){
    const q=jointHandles.get(n.id)??p(n);
    const isSel=selected?.kind==='node'&&selected.id===n.id;
    if(labelFilter==='selected'&&!isSel)continue;
    if(labelFilter==='critical'&&!isSel&&(physicalDegree.get(n.id)??0)>1)continue;
    cands.push({id:'n:'+n.id,x:q.x,y:q.y-12*invScale,text:n.id,priority:isSel?115:18});
   }
  }
  return visibleLabels(cands,canvasView,canvasSize,12);
 },[labels,labelFilter,draft,tab,selected,canvasView,canvasSize,invScale,view,baseScale,cx,cy,separate]);

 const directProps:DirectToolsProps={
  draft,defaults,defaultSource,
  setDefaults:modelStore.getState().setDefaults,
  resetLineDefaults:modelStore.getState().resetLineDefaults,resetProjectDefaults:modelStore.getState().resetProjectDefaults,
  mode:directMode,
  setMode:(m,openPalette=true)=>{
   HoverStation(null);DirectMode(m);Place(false);
   if((m==='pipe'||m==='assembly'||m==='component'&&directPlacement.extend)&&view==='iso')preset('xy');
   if(m==='component'&&openPalette)setDock({paletteOpen:true,paletteTab:'components'});
   if(m==='support'&&openPalette)setDock({paletteOpen:true,paletteTab:'supports'});
  },
  precision,setPrecision:patch=>Precision(v=>({...v,...patch})),focusExact:point=>{const v=view==='iso'?'xy':view,q=projectFor(point,v);V(v);Plane(String(v==='xy'?point.z:v==='xz'?point.y:point.x));DirectFrame(f=>({...f,cx:q.x,cy:q.y}));SetCanvasView(INITIAL_VIEW);},
  focusRoutePreview:model=>{V('iso');DirectFrame(frameFor('iso',model));SetCanvasView(INITIAL_VIEW);},
  placement:directPlacement,setPlacement:p=>{DirectPlacement(p);if(p.extend&&view==='iso')preset('xy');},onInspectorTabChange:()=>HoverStation(null),selected,select:S,apply:commit,perform:tryChange,catalogue,loadCatalogue:activateCatalogue,
 };

 const reviewedRoute=activeRoutePreview(draft,defaults,precision);
 const anyDirectDockOpen=tab==='direct'&&(docks.paletteOpen||docks.inspectorOpen||docks.tableOpen);
 useCanvasWorkspaceBudget(canvasRef,'.cfdei-cad-workbench');
 const showLeftDock=(tab==='direct'&&docks.paletteOpen)||(tab!=='direct'&&!docks.focusMode);
 const showRightDock=(tab==='direct'&&docks.inspectorOpen)||(tab!=='direct'&&!docks.focusMode);
 const routeDiff=directStroke.length>=2?sub(directStroke[directStroke.length-1]!,directStroke[directStroke.length-2]!):null;
 const routeLen=directStroke.length>=2?distance(directStroke[directStroke.length-2]!,directStroke[directStroke.length-1]!):0;

 return <section className="authoring-workbench cfdei-cad-workbench" aria-label="Blank 3D piping authoring workspace"
  onPointerDownCapture={()=>tick('rawPointerDown')}
  onClickCapture={e=>{const el=e.target as Element;if(Date.now()-lastDrag.current<350&&el.closest('svg'))return;const control=el.closest('input,select,textarea')??el.closest('label')?.querySelector('input,select,textarea');if(!control)tick('clickDrag')}}
  onChangeCapture={e=>{const el=e.target as HTMLInputElement;if(el.tagName==='SELECT')tick('dropdown');else if(el.type==='checkbox')tick('checkbox');else if(el.tagName==='INPUT'||el.tagName==='TEXTAREA')dirty.current.add(el)}}
  onBlurCapture={e=>{const el=e.target as HTMLInputElement;if(dirty.current.has(el)){dirty.current.delete(el);tick('fieldEntries');if(el.tagName==='TEXTAREA'&&['Physical chain segment rows','Exact support schedule rows','Direct route coordinate rows'].includes(el.getAttribute('aria-label')??''))tick('scheduleCells',el.value.split(/\r?\n/).filter(x=>x.trim()).reduce((sum,x)=>sum+x.split(/[\t,]/).filter(v=>v.trim()).length,0))}}}
  onKeyDownCapture={()=>tick('keyDown')}>

  {/* Compact Unified CAD Header */}
  <header className="cfdei-cad-header">
   <div className="local-actions cfdei-cad-project-row">
    <div className="local-actions">
     <button aria-label="Return to FIT workspace" onClick={onClose}>Return to FIT</button>
     <h2>3D Piping Workbench</h2>
     <strong data-author-count title="Authored joints, components, supports, support rows and profiles" style={{fontSize:'11.5px',color:'#a5f3fc'}}>{draft.nodes.length} authored joints · {draft.components.length} components · {draft.supports.length} supports · {draft.supports.reduce((s,r)=>s+r.rows.length,0)} rows · {draft.profiles.length} profiles</strong>
    </div>
    <div className="local-actions cfdei-cad-project-fields" style={{fontSize:'11px'}}>
     <label style={{display:'inline-flex',alignItems:'center',gap:'4px',margin:0}}>Name<input aria-label="Authored model name" value={draft.name} onChange={e=>changeModel({name:e.target.value})} style={{width:'150px',padding:'3px 6px',fontSize:'11px'}}/></label>
     <label style={{display:'inline-flex',alignItems:'center',gap:'4px',margin:0}}>Basis<input aria-label="Authored model basis" value={draft.basis} onChange={e=>changeModel({basis:e.target.value})} style={{width:'180px',padding:'3px 6px',fontSize:'11px'}}/></label>
    </div>
   </div>
   <div className="cfdei-cad-toolbar">
    {((tab==='direct'&&!advancedTools?['direct','review']:['direct','profiles','joints','components','cad','supports','topofix','operating','review']) as Tab[]).map(t=>(
     <button key={t} aria-label={({direct:'Direct model',profiles:'Profiles',joints:'Draw joints',components:'Draw components',cad:'CAD tools',supports:'Place supports',topofix:'TopoFix drawing',operating:'Operating data',review:'Review / export'})[t]} aria-pressed={tab===t} onClick={()=>{
      HoverStation(null);Tab(t);
      if(t==='direct'){
       Place(false);DirectFrame(frameFor(view));SetCanvasView(INITIAL_VIEW);
       setDock({inspectorOpen:true});
      }else if(docks.focusMode){
       modelStore.getState().toggleFocusMode(false);
      }
     }}>{({direct:'Direct',profiles:'Profiles',joints:'Joints',components:'Components',cad:'CAD tools',supports:'Supports',topofix:'TopoFix',operating:'Operating',review:'Review / export'})[t]}</button>
    ))}
    {tab==='direct'&&<button aria-expanded={advancedTools} aria-label="Advanced authoring tools" onClick={()=>{advancedToolsTouched.current=true;AdvancedTools(v=>!v)}}>{advancedTools?'Less tools':'More tools'}</button>}
    <span className="cfdei-dock-sep"/>
    {tab==='direct'&&<>
     {(['select','pipe','component','support'] as const).map(m=>(
      <button key={m} aria-label={{select:'Select',pipe:'Draw pipe',component:'Place fitting',support:'Place support'}[m]} aria-pressed={directMode===m} onClick={()=>directProps.setMode(m)}>{{select:'Select',pipe:'Pipe',component:'Fitting',support:'Support'}[m]}</button>
     ))}
     <span className="cfdei-dock-sep"/>
     <button aria-pressed={docks.paletteOpen} onClick={()=>setDock({paletteOpen:!docks.paletteOpen})}>Palette</button>
     <button aria-label="Project setup" aria-pressed={docks.inspectorOpen} onClick={()=>{ChecksRequest(0);setDock({inspectorOpen:!docks.inspectorOpen})}}>Setup</button>
     <button aria-label="Model checks" onClick={()=>{setDock({inspectorOpen:true});ChecksRequest(v=>v+1)}}>Checks</button>
     <button aria-label="Master table" aria-pressed={docks.tableOpen} onClick={()=>setDock({tableOpen:!docks.tableOpen})}>Table</button>
     {anyDirectDockOpen&&<button onClick={()=>setDock({paletteOpen:false,inspectorOpen:false,tableOpen:false})}>Collapse docks</button>}
    </>}
    <span className="cfdei-dock-sep"/>
    <button aria-label="Undo authoring" disabled={!history.length} onClick={undo}>Undo</button>
    <button aria-label="Redo authoring" disabled={!future.length} onClick={redo}>Redo</button>
    <button aria-label="Save authoring draft JSON" onClick={()=>safeDownload('CFDEI-piping-authoring.json',JSON.stringify(draft,null,2))}>Save draft</button>
    <label className="local-file cfdei-restore-file" title="Restore a saved authoring draft JSON">Restore draft<input aria-label="Restore authoring draft JSON" type="file" accept=".json" style={{width:'155px',padding:'2px',fontSize:'10.5px'}} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void loadDraft(f)}}/></label>
    {tab==='direct'&&<button aria-pressed={showWorkTools} onClick={()=>ShowWorkTools(v=>!v)}>Options</button>}
   </div>
  </header>

  {legacyDraft&&<div role="status" className="catalogue-source"><p><strong>Legacy 25f7dcf8 catalogue draft: {legacyDraft.name}</strong> ({legacyDraft.nodes.length} joints, {legacyDraft.components.length} components)</p><div className="local-actions"><button onClick={migrateLegacy}>Migrate legacy 25f7dcf8 catalogue rows to 454dfc8c</button><button onClick={()=>{LegacyDraft(null);E('')}}>Cancel legacy migration</button></div></div>}

  <div className="authoring-controls" style={{padding:'2px 8px',background:'#101b2d',border:'1px solid #354c64',borderRadius:'5px',fontSize:'11px'}}>
   {tab==='direct'&&showWorkTools&&<><output aria-label="Direct modelling interaction receipt" data-direct-metrics={JSON.stringify(metric)}>Clicks/drags {metric.clickDrag} · dropdowns {metric.dropdown} · checks {metric.checkbox} · fields {metric.fieldEntries} · nonblank schedule cells {metric.scheduleCells}</output><label><input type="checkbox" checked={directOrtho} onChange={e=>DirectOrtho(e.target.checked)}/> Orthogonal routing</label><Field label="Direct station snap mm" value={stationSnap} onChange={StationSnap} type="number"/><label>Exact seg mm<input aria-label="Direct exact segment length mm" type="number" step="any" value={exactSegLen} onChange={e=>ExactSegLen(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')applyExactSegmentLength()}} style={{width:'76px'}}/></label></>}
   <label><input type="checkbox" checked={place} onChange={e=>{Place(e.target.checked);if(e.target.checked&&tab==='direct')Tab('joints')}}/> Place joint on workplane</label>
   <Field label="Workplane coordinate mm" value={plane} onChange={Plane} type="number"/>
   <Field label="Drawing snap mm" value={snap} onChange={Snap} type="number"/>
   <label><input type="checkbox" checked={separate} onChange={e=>Separate(e.target.checked)}/> Separate close drawing joints</label>
   <label><input type="checkbox" checked={labels} onChange={e=>{L(e.target.checked);LabelFilter(e.target.checked?'all':'none');}}/> Joint/component labels</label>
   {(tab!=='direct'||showWorkTools)&&<>
    <label>Labels<select aria-label="Authoring label density" value={labelFilter} onChange={e=>{const val=e.target.value as typeof labelFilter;LabelFilter(val);L(val!=='none');}}><option value="all">All</option><option value="selected">Selected</option><option value="critical">Critical</option><option value="none">None</option></select></label>
    <label><input type="checkbox" checked={compactJoints} onChange={e=>CompactJoints(e.target.checked)}/> Compact interior author joints</label>
   </>}
  </div>
  {tab==='direct'&&!showWorkTools&&<output aria-label="Direct modelling interaction receipt" data-direct-metrics={JSON.stringify(metric)} style={{position:'absolute',width:'1px',height:'1px',overflow:'hidden',clip:'rect(0,0,0,0)'}}>{metric.clickDrag}</output>}

  {(error||status)&&<div style={{padding:'2px 8px',fontSize:'12px'}}>{error&&<p role="alert" style={{margin:0}}>{error}</p>}{status&&!error&&<p role="status" style={{margin:0}}>{status}</p>}</div>}

  <div className={`cfdei-cad-body authoring-grid ${showLeftDock?'has-left':''} ${showRightDock?'has-right':''} ${docks.focusMode?'cfdei-authoring-focus':''}`}>
   {showLeftDock&&<aside className="cfdei-cad-dock-left authoring-explorer">
    {tab==='direct'
     ?<DirectPalettePanel key={projectSession} p={directProps} paletteTab={docks.paletteTab} onTabChange={t=>setDock({paletteTab:t})} search={authorSearch} onSearchChange={AuthorSearch}/>
     :<><h3>Authoring explorer</h3><Field label="Find authored object" value={authorSearch} onChange={AuthorSearch}/><small>{filteredNodes.length+filteredComponents.length+filteredSupports.length} matching objects; first 200 per list.</small><p>{draft.nodes.length} exact independent joints</p><div className="author-list">{filteredNodes.slice(0,200).map(n=><button key={n.id} aria-pressed={selected?.kind==='node'&&selected.id===n.id} onClick={()=>selectJoint(n.id)}>{n.id} · {fmt(n.x)}, {fmt(n.y)}, {fmt(n.z)}</button>)}</div><p>{draft.components.length} components</p><div className="author-list">{filteredComponents.slice(0,200).map(c=><button key={c.id} aria-pressed={selected?.kind==='component'&&selected.id===c.id} onClick={()=>selectMember(c.id)}>{c.id} · {c.kind}</button>)}</div><p>{draft.supports.length} support locations</p><div className="author-list">{filteredSupports.slice(0,200).map(s=><button key={s.id} aria-pressed={selected?.kind==='support'&&selected.id===s.id} onClick={()=>S({kind:'support',id:s.id})}>{s.id} · {s.rows.map(r=>r.kind).join('/')}</button>)}</div>{selected&&<button onClick={()=>tryChange(()=>{commit(removeAuthorObject(draft,selected.kind,selected.id),'Removed '+selected.id);S(null)})}>Remove selected object</button>}{selectedNode&&<p>{selectedNode.id} exact point {fmt(selectedNode.x)}, {fmt(selectedNode.y)}, {fmt(selectedNode.z)} mm.</p>}{selectedComponent&&<><p>{selectedComponent.id} · {selectedComponent.kind} · {selectedComponent.line}</p><button onClick={()=>beginReplacement(selectedComponent)}>Edit selected component</button></>}</>}
   </aside>}

   <div className="cfdei-cad-stage authoring-canvas cfdei-authoring-stage" ref={canvasRef}>
    <div className="cfdei-cad-stage-hud-top">
     {([['iso','Isometric XYZ'],['xy','Plan XY'],['xz','Elevation XZ'],['yz','Side YZ']] as [View,string][]).map(([v,n])=>(
      <button key={v} aria-pressed={view===v} onClick={()=>preset(v)}>{n}</button>
     ))}
     <button onClick={()=>SetCanvasView(v=>zoomCanvas(v,0.8))}>Zoom +</button>
     <button onClick={()=>SetCanvasView(v=>zoomCanvas(v,1.25))}>Zoom −</button>
     <button onClick={fit}>Fit drawing</button>
     {tab==='direct'&&directMode==='assembly'&&<small role="status" aria-label="Assembly canvas mode">Assembly: {precision.templateName} · drag from port · Esc to stop</small>}
     {activeMethod!=='DIRECT'&&<span className="cfdei-method-advisory" role="status" aria-label="Canvas calculation review status"
      data-method-scope={activeMethod} data-method-revision={methodOverlay?.modelRevision} data-method-epoch={methodOverlay?.computedAtEpoch}
      data-method-status={methodOverlay?.status??'refreshing'} title="Geometry warnings only; calculation inputs, solver results and engagement are separate. Amber marks model warnings, never utilization or failure.">
      {methodStatusLabel[activeMethod]} · {methodOverlay?.summary??'Refreshing model checks; no bound result'}
     </span>}
    </div>
    <div className="cfdei-cad-stage-hud-right">
     <button aria-pressed={docks.focusMode} onClick={()=>{const entering=!docks.focusMode;modelStore.getState().toggleFocusMode();if(entering)requestAnimationFrame(()=>canvasRef.current?.scrollIntoView({block:'start'}));}}>{docks.focusMode?'Restore authoring docks':'Focus drawing'}</button>
     <ViewportFullscreen target={canvasRef}/>
     <button onClick={fit}>Fit scene</button>
    </div>

    <SvgEngineeringCanvas svgRef={svgRef} workspace="direct" view={canvasView} onViewChange={SetCanvasView} onSize={onCanvasSize}
     panEnabled={tab!=='direct'||(directMode==='select'&&!place)}
     showCursorCoords
     triad={{orientation:viewToOrientation(view),onPreset:o=>preset(orientationToView(o))}}
     label="Blank piping drawing canvas"
     onKeyDown={e=>{if(e.key==='Escape'){if(directMode==='assembly')DirectMode('select');Place(false);S(null);Cad(null);EditTarget('');HoverStation(null);stroke.current=null;DirectStroke([])}if(e.key==='Home'){fit();e.preventDefault()}}}
     onPointerDownBackground={(pt,e)=>{
      if(tab==='direct'&&(directMode==='pipe'||directMode==='assembly'||directMode==='component'&&directPlacement.extend)){
       tryChange(()=>{const q=directPoint(pt,true);stroke.current={id:e.pointerId,points:[q]};DirectStroke([q]);e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();});
      }
     }}
     onPointerMoveCanvas={pt=>{
      const r=stroke.current;
      if(r){
       try{const q=directPoint(pt,false);if(directMode==='assembly'&&!r.move){const t=precision.templates.find(t=>t.name===precision.templateName),start=r.points[0]!;if(t&&distance(start,q)>1e-8){const end=plus(start,scale(unit(sub(q,start)),t.rows.reduce((n,row)=>n+row.length,0)));DirectStroke([start,end]);}return;}r.points=r.move?[r.points[0]!,q]:appendDirectPoint(r.points,q);DirectStroke(r.points);}catch{/* ignore */}
       return;
      }
      if(tab==='direct'&&(directMode==='support'||directMode==='component'&&!directPlacement.extend)){
       try{
        const h=findDirectHost(pt,directMode);
        const a=by.get(h.c.from)!,b=by.get(h.c.to)!;
        HoverStation({hostId:h.c.id,stationMm:h.stationMm,lengthMm:h.lengthMm,pt:interpolate(a,b,h.stationMm),kind:directMode==='support'?(defaults.supportPreset||'REST'):directPlacement.kind});
       }catch{HoverStation(null);}
      }else if(hoverStation)HoverStation(null);
     }}
     onPointerRelease={(pt,e)=>{
      const r=stroke.current;
      if(r?.id===e.pointerId){
       stroke.current=null;DirectStroke([]);lastDrag.current=Date.now();tick('clickDrag');
       if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
       tryChange(()=>{const q=directPoint(pt,!r.move);if(!r.move&&r.points.length===1&&distance(r.points[0]!,q)<1e-6&&r.points[0]!.nodeId){S({kind:'node',id:r.points[0]!.nodeId!});return;}if(r.move){commit(directEditPipeEnd(draft,r.move.id,r.move.side,q),'Moved exact pipe endpoint')}else if(directMode==='assembly'){const template=precision.templates.find(t=>t.name===precision.templateName);if(!template)throw Error('Select a reviewed assembly first');const placed=placeAssembly(draft,defaults,r.points[0]!,sub(q,r.points[0]!),template,precision.independent);commit(placed.draft,'Placed reviewed assembly '+template.name+' · '+placed.generated.length+' members');S({kind:'node',id:placed.endId});Precision(v=>({...v,startId:placed.endId,independent:false}));}else if(directMode==='component'&&directPlacement.extend){const start=r.points[0]!,dir=unit(sub(q,start)),end=plus(start,scale(dir,directPlacement.length));const target=q.nodeId&&distance(q,end)<1e-6?q:end;const placed=directStandaloneFitting(draft,defaults,start,target,directPlacement);commit(placed.draft,'Placed exact standalone fitting '+placed.id);S({kind:'node',id:placed.endId});Precision(v=>({...v,startId:placed.endId}));}else{const pts=appendDirectPoint(r.points,q,!!q.nodeId);if(pts.length<2)throw Error('Drag at least one snapped pipe segment');commit(directRoute(draft,defaults,pts),'Committed '+(pts.length-1)+' route segments from one gesture')}});
      }
     }}
     onPointerCancel={()=>{stroke.current=null;DirectStroke([]);HoverStation(null)}}
     onDragOver={e=>{
      if(tab==='direct'&&e.dataTransfer.types.includes('application/cfdei-placement')){
       e.preventDefault();e.dataTransfer.dropEffect='copy';
       if(svgRef.current){try{const pt=svgLocalPoint(svgRef.current,e.clientX,e.clientY);const h=findDirectHost(pt,'component');const a=by.get(h.c.from)!,b=by.get(h.c.to)!;HoverStation({hostId:h.c.id,stationMm:h.stationMm,lengthMm:h.lengthMm,pt:interpolate(a,b,h.stationMm),kind:directPlacement.kind});}catch{HoverStation(null);}}
      }
     }}
     onDragLeave={()=>HoverStation(null)}
     onDrop={e=>{
      if(tab!=='direct')return;
      const v=e.dataTransfer.getData('application/cfdei-placement');if(!v||!svgRef.current)return;
      e.preventDefault();tick('clickDrag');
      const [kind,value]=v.split(':');const pt=svgLocalPoint(svgRef.current,e.clientX,e.clientY);
      if(kind==='support'){placeDirect(pt,'support',value)}else if(kind==='component'){placeDirect(pt,'component',defaults.supportPreset,value as DirectInlineKind)}
     }}
     onPoint={(pt,e)=>{
      if(tab==='direct'&&(directMode==='assembly'||directMode==='component'&&directPlacement.extend))return;
      if(tab==='direct'&&(directMode==='support'||directMode==='component')){
       const g=(e.target as Element).closest('[data-author-entity]'),m=g?.getAttribute('aria-label')?.match(/^Drawn component (\S+) /);
       placeDirect(pt,directMode,defaults.supportPreset,directPlacement.kind,g?.getAttribute('data-host-pipe-id')??m?.[1]);return;
      }
      if(place&&!(e.target as Element).closest('[data-author-entity]'))previewPointAt(pt);
     }}>
     <defs><pattern id="author-cad-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0 L0 0 0 40" fill="none" stroke="#243547" strokeWidth={0.6*invScale}/></pattern></defs>
     <rect x={canvasView.x} y={canvasView.y} width={canvasView.width} height={canvasView.height} fill="url(#author-cad-grid)"/>

     <g data-layer="geometry">
      {(tab==='direct'?[...draft.components].sort((a,b)=>Number(a.kind!=='PIPE')-Number(b.kind!=='PIPE')):draft.components).map(c=>{
       const color=tab==='operating'&&opIds.includes(c.id)?'#4ade80':selected?.kind==='component'&&selected.id===c.id?'#fde047':c.kind==='PIPE'?'#38bdf8':c.kind==='ELBOW'?'#facc15':c.kind==='OLET'?'#f472b6':c.kind==='RIGID'?'#c084fc':specialtyKinds.includes(c.kind)?'#c4b5fd':'#fbbf24';
       const issue=advisory('component',c.id);
       const compStatus:GlyphStatus=c.kind==='ELBOW'&&!isTrueArcElbow(c)?'held':tab==='operating'&&opIds.includes(c.id)?'reviewed':'declared';
       return <PipingComponentSvg key={c.id} component={c} paths={componentPaths(c).map(path=>path.map(p))} color={color} isSelected={selected?.kind==='component'&&selected.id===c.id} lod={isLod} invScale={invScale} profile={draft.profiles.find(x=>x.id===c.profileId)} secondaryProfile={draft.profiles.find(x=>x.id===c.secondaryProfileId)} pxPerMm={pxPerMm} status={compStatus} advisoryLabel={issue?.label} onSelect={e=>{if(tab==='direct'&&(directMode==='support'||directMode==='component'||directMode==='assembly'))return;e.stopPropagation();selectMember(c.id,e)}}/>;
      })}

      {draft.supports.map(s=>{
       const c=draft.components.find(q=>q.id===s.hostPipeId&&(q.kind==='PIPE'||q.kind==='RIGID'));if(!c)return null;
       const a=by.get(c.from)!,b=by.get(c.to)!;const q=p(interpolate(a,b,s.stationMm));
       const A=p(a),B=p(b);const angleDeg=Math.hypot(B.x-A.x,B.y-A.y)>1e-3?Math.atan2(B.y-A.y,B.x-A.x)*180/Math.PI:0;
       const isSel=selected?.kind==='support'&&selected.id===s.id;
       return <ScreenSpaceSymbol key={s.id} x={q.x} y={q.y} invScale={invScale}
        kind={glyphKindForSupport(s.rows[0]?.kind??'UNKNOWN')} color="#a7f3d0" angleDeg={angleDeg}
        supportGraphic={{rows:authoredSupportGraphicRows(s.rows),start:a,end:b,odMm:draft.profiles.find(x=>x.id===c.profileId)?.odMm,orientation:viewToOrientation(view)}}
        selected={isSel} status="declared" badgeCount={s.rows.length} entityId={s.id}
        ariaLabel={'Drawn support '+s.id} dataAttributes={{'data-author-entity':'','data-host-pipe-id':s.hostPipeId,'data-method-advisory':advisory('support',s.id)?'warning':undefined}}
        onClick={ev=>{if(tab==='direct'&&(directMode==='support'||directMode==='component'||directMode==='assembly'))return;ev.stopPropagation();S({kind:'support',id:s.id});}}
        onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();S({kind:'support',id:s.id});}}}
        title={`${s.id} · ${s.rows.map(r=>r.kind).join(' + ')} @ ${s.hostPipeId} (${s.stationMm.toFixed(1)} mm)${advisory('support',s.id)?' · Model advisory: '+advisory('support',s.id)?.label:''}`}>{advisory('support',s.id)&&<text x={11} y={-11} fontSize={9} fill='#fbbf24' data-method-warning='true' pointerEvents='none'>!</text>}</ScreenSpaceSymbol>;
      })}

      {(tab!=='direct'||directMode==='pipe'||directMode==='assembly'||directMode==='component'&&directPlacement.extend?draft.nodes:[]).map(n=>{
       const actual=p(n),q=jointHandles.get(n.id)??actual,deg=physicalDegree.get(n.id)??0;
       const isSel=selected?.kind==='node'&&selected.id===n.id;
       const gKind=deg<=1?'NODE_ENDPOINT':'NODE_JUNCTION';
       return <g key={n.id}>
        {jointHandles.has(n.id)&&<line x1={actual.x} y1={actual.y} x2={q.x} y2={q.y} stroke="#fbbf24" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
        <ScreenSpaceSymbol x={q.x} y={q.y} invScale={invScale} kind={compactJoints&&deg>1&&!isSel?'NODE_JUNCTION':gKind}
         color="#7dd3fc" selected={isSel} status="declared" entityId={n.id}
         ariaLabel={'Authored joint '+n.id} dataAttributes={{'data-author-entity':'','data-method-advisory':advisory('node',n.id)?'warning':undefined}}
         onPointerDown={tab==='direct'&&(directMode==='pipe'||directMode==='assembly'||directMode==='component'&&directPlacement.extend)?e=>{if(e.button!==0||e.shiftKey)return;e.stopPropagation();e.preventDefault();const q={...n,nodeId:n.id};stroke.current={id:e.pointerId,points:[q]};DirectStroke([q]);svgRef.current?.setPointerCapture(e.pointerId);}:undefined}
         onClick={ev=>{ev.stopPropagation();selectJoint(n.id);}}
         onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();selectJoint(n.id);}}}
         title={`${n.id} (${fmt(n.x)}, ${fmt(n.y)}, ${fmt(n.z)}) mm${advisory('node',n.id)?' · Model advisory: '+advisory('node',n.id)?.label:''}`}>{advisory('node',n.id)&&<text x={9} y={-9} fontSize={9} fill='#fbbf24' data-method-warning='true' pointerEvents='none'>!</text>}</ScreenSpaceSymbol>
       </g>;
      })}

      {tab==='topofix'&&fixScan?.rows.map(r=>{const a=p(r.pointA),b=p(r.pointB),active=fixIds.includes(r.id),q={x:(a.x+b.x)/2,y:(a.y+b.y)/2};return <g key={r.id} data-author-entity role="button" tabIndex={0} aria-label={'TopoFix candidate '+r.keep+' to '+r.remove+' '+r.status} onClick={()=>{if(r.status==='ELIGIBLE')FixIds(v=>v.includes(r.id)?v.filter(x=>x!==r.id):[...v,r.id])}} onKeyDown={e=>{if(e.key==='Enter'&&r.status==='ELIGIBLE')FixIds(v=>v.includes(r.id)?v.filter(x=>x!==r.id):[...v,r.id])}}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={active?'#4ade80':r.status==='ELIGIBLE'?'#fbbf24':'#f87171'} strokeWidth="3" vectorEffect="non-scaling-stroke" strokeDasharray="4 2"/><circle cx={q.x} cy={q.y} r={13*invScale} fill="transparent" stroke={active?'#4ade80':r.status==='ELIGIBLE'?'#fbbf24':'#f87171'} strokeWidth="2" vectorEffect="non-scaling-stroke"/><title>{r.keep} → {r.remove}: {r.gapMm.toFixed(3)} mm · {r.reason}</title></g>})}

      {tab==='supports'&&support.hostPipeId&&support.stationMm.trim()&&(()=>{const c=pipes.find(x=>x.id===support.hostPipeId);if(!c)return null;const a=by.get(c.from)!,b=by.get(c.to)!,v=Number(support.stationMm);if(!Number.isFinite(v)||v<0||v>distance(a,b))return null;const q=p(interpolate(a,b,v));return <circle data-support-proposal cx={q.x} cy={q.y} r={11*invScale} stroke="#4ade80" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" strokeDasharray="4 3" pointerEvents="none"/>})()}
      {cad&&cad.revision===draft.revision&&<g data-cad-preview pointerEvents="none">{cad.paths.map((path,i)=><polyline key={i} points={path.map(p).map(q=>q.x+','+q.y).join(' ')} fill="none" stroke="#4ade80" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeDasharray="8 5"/>)}</g>}
      {tab==='direct'&&reviewedRoute&&(()=>{const nodes=new Map(reviewedRoute.draft.nodes.map(n=>[n.id,n]));return <g data-route-assembly-preview aria-label="Reviewed route ghost" pointerEvents="none">
       {reviewedRoute.addedComponents.map(c=>{const a=nodes.get(c.from),b=nodes.get(c.to),center=nodes.get(c.center);if(a&&b){const A=p(a),B=p(b);return <g key={c.id}><line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={c.kind==='PIPE'?'#4ade80':'#fbbf24'} strokeWidth="4" vectorEffect="non-scaling-stroke" strokeDasharray="7 4"/>{c.kind!=='PIPE'&&<ScreenSpaceSymbol x={(A.x+B.x)/2} y={(A.y+B.y)/2} invScale={invScale} kind={glyphKindForComponent(c.kind,{elbowRepresentation:c.elbowRepresentation,subtype:c.catalogue?.subtype})} color="#fbbf24" angleDeg={Math.atan2(B.y-A.y,B.x-A.x)*180/Math.PI} status="proposed" role="presentation" tabIndex={-1}/>}</g>}if(center){const q=p(center);return <circle key={c.id} cx={q.x} cy={q.y} r={7*invScale} fill="none" stroke="#fbbf24" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}return null})}
       {reviewedRoute.addedSupports.map(s=>{const c=reviewedRoute.draft.components.find(c=>c.id===s.hostPipeId)!,a=nodes.get(c.from)!,b=nodes.get(c.to)!,q=p(interpolate(a,b,s.stationMm));return <ScreenSpaceSymbol key={s.id} x={q.x} y={q.y} invScale={invScale} kind={glyphKindForSupport(s.rows[0]?.kind??'UNKNOWN')} color="#4ade80" status="proposed" role="presentation" tabIndex={-1} badgeCount={s.rows.length} supportGraphic={{rows:authoredSupportGraphicRows(s.rows),start:a,end:b,odMm:reviewedRoute.draft.profiles.find(x=>x.id===c.profileId)?.odMm,orientation:viewToOrientation(view)}}/>})}
      </g>})()}
      {tab==='direct'&&directStroke.length>1&&<polyline data-direct-route-preview points={directStroke.map(p).map(q=>q.x+','+q.y).join(' ')} fill="none" stroke="#4ade80" strokeWidth="3.5" vectorEffect="non-scaling-stroke" strokeDasharray="6 4" pointerEvents="none"/>}
      {hoverStation&&(()=>{const supRows=hoverStation.kind.split('+');const firstSup=glyphKindForSupport(supRows[0]!);const gk=firstSup!=='UNKNOWN'?firstSup:(hoverStation.kind as any);return <ScreenSpaceSymbol x={p(hoverStation.pt).x} y={p(hoverStation.pt).y} invScale={invScale} kind={gk} badgeCount={supRows.length>1?supRows.length:undefined} color="#4ade80" status="proposed" role="presentation" tabIndex={-1}/>;})()}

      {tab==='direct'&&directMode==='select'&&selectedComponent?.kind==='PIPE'&&(['from','to'] as const).map(side=>{
       const q=p(by.get(selectedComponent[side])!);
       return <circle key={side} data-direct-end={side} aria-label={'Drag selected pipe '+side} cx={q.x} cy={q.y} r={7*invScale} stroke="#facc15" strokeWidth={2*invScale} fill="#103049"
        onPointerDown={e=>{e.stopPropagation();stroke.current={id:e.pointerId,points:[by.get(selectedComponent[side])!],move:{id:selectedComponent.id,side}};svgRef.current?.setPointerCapture(e.pointerId);e.preventDefault();}}/>;
      })}
     </g>

     {/* Separate non-interactive screen-space label overlay */}
     <g data-layer="labels" pointerEvents="none">
      {draft.components.map(c=>{
       if(!activeLabels.has('c:'+c.id))return null;
       const a=by.get(c.from),b=by.get(c.to);if(!a||!b)return null;
       const q=p({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
       return <ScreenSpaceLabel key={'lc:'+c.id} x={q.x} y={q.y} invScale={invScale} dyPx={c.kind==='PIPE'?-10:-18} fill="#e2e8f0">{c.id}</ScreenSpaceLabel>;
      })}
      {draft.supports.map(s=>{
       if(!activeLabels.has('s:'+s.id))return null;
       const c=draft.components.find(q=>q.id===s.hostPipeId);if(!c)return null;
       const a=by.get(c.from),b=by.get(c.to);if(!a||!b)return null;
       const q=p(interpolate(a,b,s.stationMm));
       return <ScreenSpaceLabel key={'ls:'+s.id} x={q.x} y={q.y} invScale={invScale} dyPx={20} fill="#a7f3d0">{s.id}</ScreenSpaceLabel>;
      })}
      {tab!=='direct'&&draft.nodes.map(n=>{
       if(!activeLabels.has('n:'+n.id))return null;
       const q=jointHandles.get(n.id)??p(n);
       return <ScreenSpaceLabel key={'ln:'+n.id} x={q.x} y={q.y} invScale={invScale} dyPx={-12} fill="#cbd5e1">{n.id}</ScreenSpaceLabel>;
      })}
      {!draft.nodes.length&&!reviewedRoute&&<g transform={`translate(${canvasView.x+canvasView.width/2},${canvasView.y+canvasView.height/2}) scale(${invScale})`} pointerEvents="none">
       <text x={0} y={0} textAnchor="middle" fill="#9fb4c9" fontSize={14}>{tab==='direct'?'Blank CAD viewport — open Project setup to set profile, or Draw pipe on XY/XZ/YZ':'Blank piping model — add an exact joint or propose a workplane point'}</text>
      </g>}
     </g>
    </SvgEngineeringCanvas>

    {tab==='direct'&&routeDiff&&<div className="cfdei-route-pill">L = {routeLen.toFixed(1)} mm · ΔX {routeDiff.x>=0?'+':''}{Math.round(routeDiff.x)} · ΔY {routeDiff.y>=0?'+':''}{Math.round(routeDiff.y)} · ΔZ {routeDiff.z>=0?'+':''}{Math.round(routeDiff.z)} · Workplane {plane} mm</div>}
    {tab==='direct'&&hoverStation&&!routeDiff&&<div className="cfdei-route-pill">Host {hoverStation.hostId} · Station {hoverStation.stationMm.toFixed(1)} / {hoverStation.lengthMm.toFixed(1)} mm · Place {hoverStation.kind}</div>}
   </div>

   {showRightDock&&<aside className="cfdei-cad-dock-right authoring-inspector">
    {tab==='direct'&&<DirectInspectorSetupPanel key={projectSession} p={directProps} checksRequest={checksRequest} checks={<AuthoringChecksPanel draft={draft} reportOverride={methodReview?.report} method={activeMethod} onMethodChange={modelStore.getState().setActiveMethod} onLocate={target=>{if(target.kind==='profile'){ReviewProfileId(target.id??'');Tab('profiles');return}if(target.id&&(target.kind==='node'||target.kind==='component'||target.kind==='support')){const selection:Exclude<DirectSelection,null>={kind:target.kind,id:target.id};S(selection);focusEntityOnCanvas(selection)}}}/>}/>}
    {tab==='profiles'&&<>{reviewProfileId&&(()=>{const q=draft.profiles.find(x=>x.id===reviewProfileId);return q?<section aria-label="Selected profile for review" className="catalogue-source"><strong>Review profile {q.id}</strong><small>OD {q.odMm} mm · wall {q.wallMm} mm · nominal bore {q.nominalBoreMm} mm</small><small>Material: {q.material||'not stated'} · temperature: {q.geometryUnknownOperating?'not stated':q.temperatureC} °C · pressure: {q.geometryUnknownOperating?'not stated':q.pressureKPa} kPa</small><small>Existing profile shown read-only. Use an explicitly reviewed assignment or create a new profile for changes.</small><button onClick={()=>ReviewProfileId('')}>Close profile review</button></section>:null})()}<h3>New pipe / fitting profile</h3>{!catalogue?<button onClick={activateCatalogue}>Load published component catalogue</button>:<details open><summary>Exact published pipe schedules ({pipeCatalogueRows.length})</summary><div className="local-actions"><label>NPS<select aria-label="Filter profile NPS" value={npsFilter} onChange={e=>{NpsFilter(e.target.value);SchFilter('');ProfileChoice('')}}><option value="">All NPS</option>{uniquePipeNps.map(n=><option key={n}>{n}</option>)}</select></label><label>Schedule<select aria-label="Filter profile schedule" value={schFilter} onChange={e=>{SchFilter(e.target.value);ProfileChoice('')}}><option value="">All Sch</option>{uniquePipeSch.map(s=><option key={s}>{s}</option>)}</select></label></div><Field label="Search pipe catalogue" value={catalogueFilter} onChange={v=>{CatFilter(v);ProfileChoice('')}}/><label>Pipe catalogue row<select aria-label="Pipe catalogue row" value={profileChoice} onChange={e=>ProfileChoice(e.target.value)}><option value="">Choose exact NPS/schedule…</option>{visiblePipeRows.map(r=><option key={r.id} value={r.id}>{rowLabel(r)}</option>)}</select></label><button onClick={applyProfileCatalogue}>Apply exact pipe dimensions</button></details>}{profile.catalogue&&<><CatalogueDetails row={profile.catalogue}/><button onClick={()=>Profile(v=>{const {catalogue,...custom}=v;return {...custom,description:'Custom dimensions — detached '+catalogue?.id}})}>Detach pipe catalogue (custom)</button></>}<Field label="Profile ID" value={profile.id} onChange={id=>Profile(v=>({...v,id}))}/><Field label="Profile description" value={profile.description} onChange={description=>Profile(v=>({...v,description}))}/><label><input type="checkbox" aria-label="Geometry-only profile" checked={!!profile.geometryOnly} onChange={e=>Profile(v=>({...v,geometryOnly:e.target.checked,...(e.target.checked?{material:'',metalDensity:''}:{})}))}/> Geometry-only profile; material and metal density unqualified</label><Field label="Material" disabled={profile.geometryOnly} value={profile.material} onChange={material=>Profile(v=>({...v,material}))}/><div className="local-actions"><label>Pressure class<select aria-label="Profile pressure class" value={profile.pressureClass} onChange={e=>Profile(v=>({...v,pressureClass:e.target.value}))}><option value="">Unfiltered / all</option>{['150','300','400','600','900','1500','2500'].map(c=><option key={c} value={c}>CL{c}</option>)}</select></label><label>Flange facing<select aria-label="Profile facing" value={profile.facing} onChange={e=>Profile(v=>({...v,facing:e.target.value}))}><option value="">All facings</option>{['RF','RTJ','FF','BW'].map(f=><option key={f}>{f}</option>)}</select></label></div>{profileFields.map(([k,label])=><Field key={k} label={label} type="number" disabled={k==='metalDensity'&&profile.geometryOnly} value={profile[k]} onChange={val=>Profile(v=>({...v,[k]:val}))}/>)}<button onClick={addProfile}>Add explicit profile</button><p>Catalogue dimensions or explicit custom profiles. No nearest match; material and operating properties are always entered explicitly.</p></>}
    {tab==='joints'&&<><h3>Draw exact joint</h3><Field label="Joint ID" value={joint.id} onChange={id=>Joint(v=>({...v,id}))}/><Field label="Joint X mm" type="number" value={joint.x} onChange={x=>Joint(v=>({...v,x}))}/><Field label="Joint Y mm" type="number" value={joint.y} onChange={y=>Joint(v=>({...v,y}))}/><Field label="Joint Z mm" type="number" value={joint.z} onChange={z=>Joint(v=>({...v,z}))}/><button onClick={addJoint}>Add exact joint</button><details><summary>Chain exact signed-axis length</summary>{nodeSelect('Axis start joint',axisStart,AxisStart)}<label>Signed axis<select aria-label="Drawing signed axis" value={axisDir} onChange={e=>AxisDir(e.target.value)}>{['X+','X-','Y+','Y-','Z+','Z-'].map(x=><option key={x}>{x}</option>)}</select></label><Field label="Exact axis length mm" value={axisLength} onChange={AxisLength} type="number"/><button onClick={proposeAxisPoint}>Propose exact axis endpoint</button></details><p>Independent coincident joints remain separate; connect by choosing an existing joint ID. Click the plane in Place mode or type XYZ.</p></>}
    {tab==='components'&&<><h3>Draw component</h3><Field label="Component ID" value={component.id} onChange={id=>Component(v=>({...v,id}))}/><label>Component type<select aria-label="Author component type" value={component.kind} onChange={e=>{const kind=e.target.value as ComponentKind;Component(v=>({...blankComp(kind),id:v.id,line:v.line,profileId:v.profileId,from:v.from,...(editTarget?{to:v.to,center:v.center,branch:v.branch,branchOpposite:v.branchOpposite,secondaryProfileId:v.secondaryProfileId,hostPipeId:v.hostPipeId,hostStationMm:v.hostStationMm}:{})}));Role(kind==='ELBOW'?'center':'from');FitClass('');FitFacing('');FitSubtype('');FitSearch('');FittingChoice('')}}>{componentKinds.map(k=><option key={k}>{k}</option>)}</select></label><Field label="Line reference" value={component.line} onChange={line=>Component(v=>({...v,line}))}/>{profileSelect('Component primary profile',component.profileId,profileId=>Component(v=>({...v,profileId})))}
    {['TEE','REDUCER','ECCENTRIC_REDUCER','CROSS'].includes(component.kind)?profileSelect('Component secondary profile',component.secondaryProfileId,secondaryProfileId=>Component(v=>({...v,secondaryProfileId}))):null}
    {component.kind!=='PIPE'&&component.kind!=='EQUIPMENT'&&component.kind!=='NOZZLE'&&<>{!catalogue?<button onClick={activateCatalogue}>Load published component catalogue</button>:<details open><summary>Exact compatible catalogue fittings ({eligibleFittings.length})</summary><div className="local-actions">{fitClasses.length>0&&<label>Class<select aria-label="Filter fitting class" value={fitClass} onChange={e=>{FitClass(e.target.value);FittingChoice('')}}><option value="">All</option>{fitClasses.map(c=><option key={c} value={c}>CL{c}</option>)}</select></label>}{fitFacings.length>0&&<label>Facing<select aria-label="Filter fitting facing" value={fitFacing} onChange={e=>{FitFacing(e.target.value);FittingChoice('')}}><option value="">All</option>{fitFacings.map(f=><option key={f}>{f}</option>)}</select></label>}{fitSubtypes.length>0&&<label>Subtype<select aria-label="Filter fitting subtype" value={fitSubtype} onChange={e=>{FitSubtype(e.target.value);FittingChoice('')}}><option value="">All</option>{fitSubtypes.map(s=><option key={s}>{s}</option>)}</select></label>}</div><Field label="Search fitting catalogue" value={fitSearch} onChange={v=>{FitSearch(v);FittingChoice('')}}/><label>Fitting catalogue row<select aria-label="Fitting catalogue row" value={fittingChoice} onChange={e=>FittingChoice(e.target.value)}><option value="">Choose exact variant/rating…</option>{eligibleFittings.map(r=><option key={r.id} value={r.id}>{rowLabel(r)}</option>)}</select></label><button onClick={applyFittingCatalogue} disabled={!eligibleFittings.length}>Apply exact fitting dimensions</button>{!eligibleFittings.length&&<small>No exact published row for selected profile and class/facing filters; detach catalogue or widen filters, never substitute nearest sizes.</small>}</details>}{component.catalogue&&<><CatalogueDetails row={component.catalogue}/><button onClick={()=>Component(v=>{const {catalogue,...custom}=v;return custom})}>Detach fitting catalogue (custom)</button></>}</>}
    {component.kind==='ELBOW'&&<label>Elbow geometry mode<select aria-label="Elbow geometry mode" value={component.elbowRepresentation??'visual-corner'} onChange={e=>{const mode=e.target.value as 'visual-corner'|'true-arc';Component(v=>({...v,elbowRepresentation:mode}));Role(mode==='true-arc'?'from':'center')}}><option value="visual-corner">Visual corner (CP only)</option><option value="true-arc">True arc (EP1 / CP / EP2)</option></select></label>}
    {component.kind==='EQUIPMENT'&&<><Field label="Equipment tag" value={component.equipmentMeta?.tag??''} onChange={tag=>Component(v=>({...v,equipmentMeta:{equipmentType:v.equipmentMeta?.equipmentType??'VESSEL',orientation:v.equipmentMeta?.orientation??'VERTICAL',tag}}))}/><label>Equipment type<select aria-label="Equipment type" value={component.equipmentMeta?.equipmentType??'VESSEL'} onChange={e=>Component(v=>({...v,equipmentMeta:{equipmentType:e.target.value as EquipmentMeta['equipmentType'],orientation:v.equipmentMeta?.orientation??'VERTICAL',tag:v.equipmentMeta?.tag??''}}))}>{['VESSEL','HEAT_EXCHANGER','PUMP','COMPRESSOR','TANK'].map(k=><option key={k}>{k}</option>)}</select></label><label>Equipment orientation<select aria-label="Equipment orientation" value={component.equipmentMeta?.orientation??'VERTICAL'} onChange={e=>Component(v=>({...v,equipmentMeta:{equipmentType:v.equipmentMeta?.equipmentType??'VESSEL',orientation:e.target.value as EquipmentMeta['orientation'],tag:v.equipmentMeta?.tag??''}}))}><option>VERTICAL</option><option>HORIZONTAL</option></select></label></>}
    {component.kind==='NOZZLE'&&<><label>Host equipment<select aria-label="Nozzle host equipment" value={component.nozzleMeta?.equipmentId??''} onChange={e=>Component(v=>({...v,nozzleMeta:{equipmentId:e.target.value,nozzleTag:v.nozzleMeta?.nozzleTag??''}}))}><option value="">Choose equipment…</option>{equipments.map(eq=><option key={eq.id} value={eq.id}>{eq.id} · {eq.equipmentMeta?.tag}</option>)}</select></label><Field label="Nozzle tag" value={component.nozzleMeta?.nozzleTag??''} onChange={nozzleTag=>Component(v=>({...v,nozzleMeta:{equipmentId:v.nozzleMeta?.equipmentId??'',nozzleTag}}))}/></>}
    {(component.kind!=='ELBOW'||component.elbowRepresentation==='true-arc')&&nodeSelect('Component from joint',component.from,from=>Component(v=>({...v,from})))}{(component.kind==='ELBOW'||component.kind==='TEE'||component.kind==='CROSS')&&nodeSelect('Component center joint',component.center,center=>Component(v=>({...v,center})))}{(component.kind!=='ELBOW'||component.elbowRepresentation==='true-arc')&&nodeSelect(terminalKinds.includes(component.kind)?'Terminal crown joint (not a port)':'Component to joint',component.to,to=>Component(v=>({...v,to})))}{(component.kind==='TEE'||component.kind==='CROSS')&&nodeSelect('Component branch joint',component.branch,branch=>Component(v=>({...v,branch})))}{component.kind==='CROSS'&&nodeSelect('Component opposite branch joint',component.branchOpposite??'',branchOpposite=>Component(v=>({...v,branchOpposite})))}
    <label>Canvas click fills<select aria-label="Component active graphical port" value={role} onChange={e=>Role(e.target.value as Role)}>{(component.kind==='ELBOW'?(component.elbowRepresentation==='true-arc'?['from','center','to']:['center']):component.kind==='TEE'?['from','center','to','branch']:component.kind==='CROSS'?['from','center','to','branch','branchOpposite']:['from','to']).map(x=><option key={x}>{x}</option>)}</select></label>
    {component.kind==='ELBOW'&&<><Field label="Elbow radius mm" type="number" value={component.radiusMm} onChange={radiusMm=>Component(v=>({...v,radiusMm}))}/><Field label="Elbow angle degrees" type="number" value={component.angleDeg} onChange={angleDeg=>Component(v=>({...v,angleDeg}))}/><small>Exact corner or true-arc EP1/CP/EP2 identity, angle and radius verified at model validation.</small></>}
    {component.kind==='OLET'&&<>{pipeSelect('OLET host pipe',component.hostPipeId,hostPipeId=>Component(v=>({...v,hostPipeId})))}<Field label="OLET host station mm" type="number" value={component.hostStationMm} onChange={hostStationMm=>Component(v=>({...v,hostStationMm}))}/></>}
    {component.kind!=='PIPE'&&(component.kind!=='ELBOW'||!!component.catalogue)&&<Field label="Declared fitting dry mass kg (optional)" type="number" value={component.dryMassKg} onChange={dryMassKg=>Component(v=>({...v,dryMassKg}))}/>}
    {(fittingDimensions[component.kind]??[]).map(k=><Field key={k} label={k} type="number" value={component.dimensions[k]??''} onChange={v=>Component(c=>({...c,dimensions:{...c.dimensions,[k]:v}}))}/>)}
    {component.kind==='FLANGE'&&<label>Flange mating face<select aria-label="Flange mating face" value={component.matingFace} onChange={e=>Component(v=>({...v,matingFace:e.target.value}))}><option value="">Not stated</option><option>EP1</option><option>EP2</option></select></label>}
    {(specialtyKinds.includes(component.kind)||component.kind==='RIGID')&&<p>Specialty geometry only; new component is retained in UXML but full-network modal stiffness is not qualified. {terminalKinds.includes(component.kind)?'The crown is a closed terminal, never a connection port.':''}</p>}<button onClick={addComponent}>{editTarget?'Preview component replacement':'Add component to drawing'}</button>{editTarget&&<button onClick={()=>{EditTarget('');Component(blankComp(component.kind));Cad(null)}}>Cancel replacement</button>}</>}
    {tab==='cad'&&<><h3>Exact CAD tools</h3><div className="local-actions">{(['route','branch','move','equipment'] as const).map(k=><button key={k} aria-pressed={cadMode===k} onClick={()=>CadMode(k)}>{({route:'Route pipe',branch:'Insert tee branch',move:'Edit joint XYZ',equipment:'Equipment & Nozzle'})[k]}</button>)}<button onClick={()=>tryChange(()=>{Cad(previewConvertVisualElbowsToTrueArc(draft));E('');T('Review visual-corner → true-arc EP1/CP/EP2 conversion')})}>Convert visual elbows → True Arc</button></div>
    {cadMode==='route'&&<><Field label="Route pipe ID" value={route.id} onChange={id=>Route(v=>({...v,id}))}/><Field label="Route line" value={route.line} onChange={line=>Route(v=>({...v,line}))}/>{profileSelect('Route pipe profile',route.profileId,profileId=>Route(v=>({...v,profileId})))}<label><input type="checkbox" checked={route.autoElbow} onChange={e=>Route(v=>({...v,autoElbow:e.target.checked,bendRadius:e.target.checked&&!v.bendRadius?String((draft.profiles.find(p=>p.id===v.profileId)?.nominalBoreMm??100)*1.5):v.bendRadius}))}/> Auto-insert true-arc elbow on turn (EP1/CP/EP2)</label>{route.autoElbow&&<Field label="Auto-elbow radius mm" type="number" value={route.bendRadius} onChange={bendRadius=>Route(v=>({...v,bendRadius}))}/>}{nodeSelect('Route start joint',route.startId,startId=>Route(v=>({...v,startId})))}<label>Canvas click selects<select aria-label="Route canvas pick" value={route.pick} onChange={e=>Route(v=>({...v,pick:e.target.value as 'start'|'end'}))}><option value="start">Start joint</option><option value="end">Existing end joint</option></select></label><label>Endpoint method<select aria-label="Route endpoint method" value={route.mode} onChange={e=>Route(v=>({...v,mode:e.target.value as typeof route.mode}))}><option value="axis">Signed axis + exact length</option><option value="point">Exact XYZ / workplane snap</option><option value="existing">Existing exact joint</option></select></label>{route.mode==='existing'?nodeSelect('Route end joint',route.endId,endId=>Route(v=>({...v,endId}))):<><Field label="New route endpoint ID" value={route.endId} onChange={endId=>Route(v=>({...v,endId}))}/>{route.mode==='axis'?<>{axisSelect('Route signed axis',route.axis,axis=>Route(v=>({...v,axis})))}<Field label="Route length mm" value={route.length} onChange={length=>Route(v=>({...v,length}))} type="number"/></>:<>{(['x','y','z'] as const).map(k=><Field key={k} label={'Route '+k.toUpperCase()+' mm'} value={route[k]} onChange={val=>Route(v=>({...v,[k]:val}))} type="number"/>)}<small>Use workplane Place mode to snap exact proposal, or type XYZ.</small></>}</>}<button onClick={previewRoute}>Preview routed pipe</button></>}
    {cadMode==='branch'&&<>{pipeSelect('Branch host pipe',branchPlan.hostId,hostId=>BranchPlan(v=>({...v,hostId,row:''})))}<Field label="Branch transaction prefix" value={branchPlan.prefix} onChange={prefix=>BranchPlan(v=>({...v,prefix}))}/><Field label="Tee center station mm" value={branchPlan.station} onChange={station=>BranchPlan(v=>({...v,station}))} type="number"/>{profileSelect('Tee branch profile',branchPlan.secondary,secondary=>BranchPlan(v=>({...v,secondary,row:''})))}{axisSelect('Tee branch signed axis',branchPlan.axis,axis=>BranchPlan(v=>({...v,axis})))}{catalogue?<label>Exact tee catalogue<select aria-label="Exact tee catalogue" value={branchPlan.row} onChange={e=>chooseBranchRow(e.target.value)}><option value="">Explicit custom tee</option>{branchCatalogue.map(r=><option key={r.id} value={r.id}>{rowLabel(r)}</option>)}</select></label>:<button onClick={activateCatalogue}>Load published component catalogue</button>}<Field label="Tee run center-to-end mm" value={branchPlan.run} onChange={run=>BranchPlan(v=>({...v,run}))} type="number"/><Field label="Tee branch center-to-end mm" value={branchPlan.branch} onChange={branch=>BranchPlan(v=>({...v,branch}))} type="number"/><Field label="Tee dry mass kg (optional)" value={branchPlan.mass} onChange={mass=>BranchPlan(v=>({...v,mass}))} type="number"/><button onClick={previewBranch}>Preview tee insertion</button></>}
    {cadMode==='move'&&<>{nodeSelect('Joint to edit',move.id,id=>{const n=by.get(id);if(n)Move({id,x:String(n.x),y:String(n.y),z:String(n.z)})})}{(['x','y','z'] as const).map(k=><Field key={k} label={'Edit joint '+k.toUpperCase()+' mm'} value={move[k]} onChange={val=>Move(v=>({...v,[k]:val}))} type="number"/>)}<button onClick={previewMove}>Preview joint dimension edit</button></>}
    {cadMode==='equipment'&&<><h4>Place vessel / equipment boundary</h4><Field label="Equipment ID" value={eqForm.id} onChange={id=>EqForm(v=>({...v,id}))}/><Field label="Equipment tag" value={eqForm.tag} onChange={tag=>EqForm(v=>({...v,tag}))}/><Field label="Equipment line / unit" value={eqForm.line} onChange={line=>EqForm(v=>({...v,line}))}/>{profileSelect('Equipment reference profile',eqForm.profileId,profileId=>EqForm(v=>({...v,profileId})))}<div className="local-actions"><label>Kind<select aria-label="CAD equipment type" value={eqForm.equipmentType} onChange={e=>EqForm(v=>({...v,equipmentType:e.target.value as EquipmentMeta['equipmentType']}))}>{['VESSEL','HEAT_EXCHANGER','PUMP','COMPRESSOR','TANK'].map(k=><option key={k}>{k}</option>)}</select></label><label>Orientation<select aria-label="CAD equipment orientation" value={eqForm.orientation} onChange={e=>EqForm(v=>({...v,orientation:e.target.value as EquipmentMeta['orientation']}))}><option>VERTICAL</option><option>HORIZONTAL</option></select></label></div><div className="local-actions"><Field label="Shell diameter mm" type="number" value={eqForm.diameterMm} onChange={diameterMm=>EqForm(v=>({...v,diameterMm}))}/><Field label="Shell length mm" type="number" value={eqForm.lengthMm} onChange={lengthMm=>EqForm(v=>({...v,lengthMm}))}/></div><div className="local-actions">{(['x','y','z'] as const).map(k=><Field key={k} label={'Equipment '+k.toUpperCase()+' mm'} type="number" value={eqForm[k]} onChange={val=>EqForm(v=>({...v,[k]:val}))}/>)}</div><button onClick={()=>tryChange(()=>{Cad(previewAddEquipment(draft,{id:eqForm.id.trim(),line:eqForm.line,profileId:eqForm.profileId,basePoint:{x:num(eqForm.x,'X'),y:num(eqForm.y,'Y'),z:num(eqForm.z,'Z')},diameterMm:num(eqForm.diameterMm,'diameter'),lengthMm:num(eqForm.lengthMm,'length'),meta:{equipmentType:eqForm.equipmentType,orientation:eqForm.orientation,tag:eqForm.tag}}));E('');T('Review equipment shell boundary preview')})}>Preview add equipment</button><hr/><h4>Attach piping nozzle to equipment</h4><Field label="Nozzle component ID" value={eqForm.nozzleId} onChange={nozzleId=>EqForm(v=>({...v,nozzleId}))}/><Field label="Nozzle tag" value={eqForm.nozzleTag} onChange={nozzleTag=>EqForm(v=>({...v,nozzleTag}))}/>{nodeSelect('Piping nozzle joint',eqForm.pipeJointId,pipeJointId=>EqForm(v=>({...v,pipeJointId})))}<label>Target equipment<select aria-label="Target equipment" value={eqForm.id} onChange={e=>EqForm(v=>({...v,id:e.target.value}))}><option value="">Choose equipment…</option>{equipments.map(eq=><option key={eq.id} value={eq.id}>{eq.id} · {eq.equipmentMeta?.tag}</option>)}</select></label><Field label="Nozzle projection mm (optional)" type="number" value={eqForm.projectionMm} onChange={projectionMm=>EqForm(v=>({...v,projectionMm}))}/><button onClick={()=>tryChange(()=>{const meta:NozzleMeta={equipmentId:eqForm.id.trim(),nozzleTag:eqForm.nozzleTag.trim()};Cad(previewAttachNozzle(draft,{id:eqForm.nozzleId.trim(),line:eqForm.line,profileId:eqForm.profileId,pipeJointId:eqForm.pipeJointId,equipmentId:eqForm.id.trim(),projectionMm:optional(eqForm.projectionMm,'projection')??undefined,meta}));E('');T('Review nozzle connection preview')})}>Preview attach nozzle</button></>}
    </>}
    {(tab==='cad'||(tab==='components'&&editTarget))&&cad&&<section aria-label="CAD transaction preview" className="catalogue-source"><strong>{cad.summary}</strong><small>Green dashed geometry is a proposal only. One commit, one undo step.</small><button onClick={applyCAD}>Apply CAD transaction</button><button onClick={()=>Cad(null)}>Cancel CAD preview</button></section>}
    {tab==='supports'&&<><h3>Place support at exact station</h3>{cpConflicts.length>0&&<div role="alert" className="catalogue-source"><strong>{cpConflicts.length} support(s) sit on a visual-corner elbow CP:</strong>{cpConflicts.map(x=><small key={x.supportId}>{x.supportId} at {x.cornerJointId} ({x.elbowId}) — shift off {x.end} by &ge; {x.setbackMm.toFixed(1)} mm or convert elbows to true-arc EP1/CP/EP2.</small>)}<button onClick={()=>tryChange(()=>{const c=previewConvertVisualElbowsToTrueArc(draft);commit(c.draft,c.summary)})}>Convert corner elbows to True Arc (EP1/CP/EP2)</button></div>}<label><input type="checkbox" checked={supportPick} onChange={e=>SupportPick(e.target.checked)}/> Click pipe to propose exact station</label>{supportPick&&<Field label="Support station snap mm" type="number" value={stationSnap} onChange={StationSnap}/>}<Field label="Support ID" value={support.id} onChange={id=>Support(v=>({...v,id}))}/><label>Support host<select aria-label="Support host pipe" value={support.hostPipeId} onChange={e=>Support(v=>({...v,hostPipeId:e.target.value}))}><option value="">Choose straight pipe or rigid endpoint anchor.</option>{draft.components.filter(c=>c.kind==='PIPE'||c.kind==='RIGID').map(c=><option key={c.id} value={c.id}>{c.id}{c.kind==='RIGID'?' (rigid endpoint evidence only)':''}</option>)}</select></label><Field label="Support station mm" type="number" value={support.stationMm} onChange={stationMm=>Support(v=>({...v,stationMm}))}/><label>Support kind<select aria-label="Author support kind" value={support.kind} onChange={e=>Support(v=>{const {template,...rest}=v;return {...rest,kind:e.target.value as SupportKind,orientation:'default',travel:'',coldLoad:'',springRateNPerMm:''}})}>{supportKinds.map(x=><option key={x}>{x}</option>)}</select></label><label>Support geometry template<select aria-label="Support geometry template" value={support.template?.id??''} onChange={e=>Support(v=>{const {template,...rest}=v;const t=supportTemplates.find(r=>r.id===e.target.value);return t?{...rest,template:structuredClone(t),kind:t.kind,orientation:'default'}:rest})}><option value="">Custom support / no template</option>{supportTemplates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>{support.template&&<div className="catalogue-source"><strong>{support.template.name} · project geometry only</strong><small>{support.template.version} · {support.template.source}</small><small>{Object.entries(support.template.geometry).map(([k,v])=>k+': '+v+' mm').join(' · ')}</small>{support.template.nominalGapMm!==null&&<button onClick={()=>Support(v=>({...v,gapMm:String(v.template!.nominalGapMm)}))}>Use stated template nominal gap {support.template.nominalGapMm} mm</button>}<small>No stiffness or engagement adopted.</small></div>}
    <label>Source orientation<select aria-label="Support source orientation" value={support.orientation} onChange={e=>Support(v=>({...v,orientation:e.target.value,...(e.target.value.endsWith('+')||e.target.value.endsWith('-')?{unilateral:true}:e.target.value!=='CUSTOM'&&e.target.value!=='default'?{unilateral:false}:{})}))}><option value="default">Family default (source direction only)</option>{(support.kind==='GUIDE'?['LATERAL','LATERAL_2']:['LINESTOP','LIMITSTOP'].includes(support.kind)?['AXIAL','AXIAL+','AXIAL-']:support.kind==='RESTRAINT'?['X','Y','Z','X+','Y+','Z+','X-','Y-','Z-','CUSTOM']:support.kind==='ANCHOR'?[]:['Z']).map(v=><option key={v}>{v}</option>)}</select></label>{support.orientation==='CUSTOM'&&<>{(['vx','vy','vz'] as const).map(k=><Field key={k} label={'Support direction '+k[1]!.toUpperCase()} value={support[k]} onChange={val=>Support(v=>({...v,[k]:val}))} type="number"/>)}</>}
    <label><input type="checkbox" checked={support.unilateral} onChange={e=>Support(v=>({...v,unilateral:e.target.checked}))}/> Source one-way restraint</label><Field label="Source friction coefficient (optional)" type="number" value={support.frictionCoefficient} onChange={frictionCoefficient=>Support(v=>({...v,frictionCoefficient}))}/><Field label="Support gap mm (optional)" type="number" value={support.gapMm} onChange={gapMm=>Support(v=>({...v,gapMm}))}/><Field label="Support stiffness N/mm (optional)" type="number" value={support.stiffnessNPerMm} onChange={stiffnessNPerMm=>Support(v=>({...v,stiffnessNPerMm}))}/>{['SPRING','SPRINGHANGER'].includes(support.kind)&&<><Field label="Spring rate N/mm (optional)" type="number" value={support.springRateNPerMm} onChange={springRateNPerMm=>Support(v=>({...v,springRateNPerMm}))}/><Field label="Spring travel mm (optional)" type="number" value={support.travel} onChange={travel=>Support(v=>({...v,travel}))}/><Field label="Spring cold load N (optional)" type="number" value={support.coldLoad} onChange={coldLoad=>Support(v=>({...v,coldLoad}))}/></>}<button onClick={addSupport}>Place support row</button></>}
    {tab==='topofix'&&<><h3>TopoFix — editable authored drawing</h3><Field label="Author TopoFix tolerance mm (0–7)" type="number" value={fixTol} onChange={FixTol}/><button onClick={scanFix}>Scan authored connectivity</button>{fixScan&&<><p role="status"><strong>{fixScan.groups} connected groups · {fixScan.terminals} terminals · {fixScan.rows.filter(r=>r.status==='ELIGIBLE').length} eligible · {fixScan.protectedTerminals} protected</strong></p>{fixScan.rows.map(r=><div key={r.id} className="catalogue-source"><label><input type="checkbox" aria-label={'Select authored repair '+r.keep+' to '+r.remove} disabled={r.status!=='ELIGIBLE'} checked={fixIds.includes(r.id)} onChange={e=>FixIds(v=>e.target.checked?[...v,r.id]:v.filter(x=>x!==r.id))}/>{r.keep} → {r.remove} · {r.gapMm.toFixed(3)} mm · {r.status}</label><small>{r.reason}</small><small>{r.pipeB}: length Δ {r.deltaMm.toFixed(3)} mm. {r.stationChanges.map(s=>s.id+': '+s.oldMm.toFixed(3)+' → '+s.newMm.toFixed(3)+' mm station; absolute location preserved').join('; ')}</small></div>)}{fixScan.duplicates.length>0&&<p>{fixScan.duplicates.length} duplicate geometry candidate(s); no automatic deletion.</p>}<Field label="Authored repair review basis" value={fixReason} onChange={FixReason}/><button disabled={!fixIds.length||!fixReason.trim()} onClick={previewFix}>Preview selected authored repairs</button></>}{cad&&<section aria-label="Authored TopoFix preview" className="catalogue-source"><strong>{cad.summary}</strong><button onClick={applyCAD}>Apply selected authored repairs</button><button onClick={()=>Cad(null)}>Cancel repair preview</button></section>}<p>{draft.topologyRepairs?.length??0} applied authored repair(s) retained in draft and export.</p></>}
    {tab==='operating'&&<><h3>Operating data by line or selection</h3><label>Line filter<select aria-label="Operating line filter" value={opLine} onChange={e=>OpLine(e.target.value)}><option value="">All lines</option>{[...new Set(draft.components.map(c=>c.line))].map(l=><option key={l} value={l}>{l}</option>)}</select></label><div className="local-actions"><button onClick={()=>OpIds(draft.components.filter(c=>!opLine||c.line===opLine).map(c=>c.id))}>Select filtered line / all</button><button onClick={()=>OpIds([])}>Clear operating selection</button></div><Field label="Find operating component" value={opSearch} onChange={OpSearch}/><strong>{opIds.length} selected component(s)</strong><div className="author-list">{draft.components.filter(c=>(!opLine||c.line===opLine)&&[c.id,c.line,c.kind].join(' ').toLowerCase().includes(opSearch.toLowerCase())).slice(0,100).map(c=>{const p=draft.profiles.find(p=>p.id===c.profileId);return <label key={c.id}><input type="checkbox" aria-label={'Select operating component '+c.id} checked={opIds.includes(c.id)} onChange={e=>OpIds(v=>e.target.checked?[...v,c.id]:v.filter(x=>x!==c.id))}/>{c.id} · {c.line} · {p?.material} · {p?.temperatureC}°C · {p?.pressureKPa} kPa</label>})}</div>
    {operatingFields.map(k=><Field key={k} label={'Operating '+opLabels[k]} value={opValues[k]} type={k==='material'?'text':'number'} onChange={v=>OpValues(o=>({...o,[k]:v}))}/>)}<label>Pressure reference<select aria-label="Operating pressure reference" value={opRef} onChange={e=>OpRef(e.target.value)}><option value="">Not changing pressure</option><option value="absolute">Absolute</option><option value="gauge">Gauge</option></select></label><Field label="Operating assignment review basis" value={opBasis} onChange={OpBasis}/><button onClick={previewOperating}>Preview operating assignment</button>{cad&&<section aria-label="Operating assignment preview" className="catalogue-source"><strong>{cad.summary}</strong><button onClick={applyCAD}>Apply operating assignment</button><button onClick={()=>Cad(null)}>Cancel operating assignment</button></section>}</>}
    {tab==='review'&&<><h3>Validate / export new model</h3><p>Validate connected port identities, sections, component dimensions, outlet host geometry and support stations.</p><button onClick={()=>validate(false)}>Validate authored piping model</button><button onClick={()=>validate(true)}>Validate geometry-only export</button>{preview&&<>{preview.geometry.graph.adapter.geometryOnly===true&&<p className="catalogue-source"><strong>GEOMETRY ONLY — engineering qualification held</strong></p>}<p role="status"><strong>{preview.topology.nodes.length} working nodes · {preview.topology.edges.length} members · {preview.topology.groups.length} connected group(s)</strong> · {preview.topology.sourceLinks} exact reciprocal links</p>{preview.topology.issues.filter(x=>x.startsWith('HELD elbow')).map(x=><p key={x} role="status">{x}</p>)}{preview.topology.issues.length>0&&<details><summary>{preview.topology.issues.length} source / qualification issues (click to inspect)</summary>{preview.topology.issues.map((s,i)=><p key={i}>{s}</p>)}</details>}<div className="local-actions"><button onClick={()=>safeDownload(preview.fileName,preview.xml,'application/xml')}>Export newly authored UXML</button><button onClick={()=>ExportModal({title:'Authored UXML Preview / Copy Fallback',fileName:preview.fileName,content:preview.xml})}>View / Copy Authored UXML</button></div><button onClick={()=>onAdopt(new File([preview.xml],preview.fileName,{type:'application/xml'}))}>Open authored model for review</button></>}{exportTextModal&&<section aria-label="Inline text export" className="catalogue-source"><strong>{exportTextModal.title} ({exportTextModal.fileName}, {exportTextModal.content.length} chars)</strong><textarea readOnly rows={8} aria-label="Exported text preview" value={exportTextModal.content} style={{width:'100%',fontFamily:'monospace',fontSize:'11px'}}/><div className="local-actions"><button onClick={()=>{void navigator.clipboard?.writeText(exportTextModal.content).then(()=>T('Copied '+exportTextModal.fileName+' to clipboard')).catch(()=>T('Select and copy text manually above'))}}>Copy to clipboard</button><button onClick={()=>ExportModal(null)}>Close export viewer</button></div></section>}</>}
   </aside>}
  </div>

  {tab==='direct'&&docks.tableOpen&&!docks.focusMode&&<section className="cfdei-cad-dock-bottom">
   <DirectMasterTablePanel key={projectSession} p={directProps} onFocusEntity={focusEntityOnCanvas}/>
  </section>}
 </section>;
}
