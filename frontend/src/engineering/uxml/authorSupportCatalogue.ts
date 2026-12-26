// Published PipeComponentData support inventory contains project geometry
// templates, not qualified commercial support products or restraint stiffness.
import type {AuthorSupportRow,SupportKind} from './pipingAuthoring.ts';
import {norm,type PointMm} from './model.ts';
export const supportCatalogueCommit='25f7dcf8f389dc99db9e5b8813c8c0c6e2f88232';
export const supportCatalogueSourceSha='a5849d30f2e67bd80db65fe1b0c0baa92353d4d914e10b3fb9edaf65249e4d49';
export type SupportTemplate={id:string;kind:SupportKind;name:string;geometry:Record<string,number>;nominalGapMm:number|null;source:string;version:string;commit:string;sourceSha:string;basis:'PROJECT_DEFAULT'};
const common={version:'pipedata-db/2026.06.dbphase10',commit:supportCatalogueCommit,sourceSha:supportCatalogueSourceSha,basis:'PROJECT_DEFAULT' as const};
export const supportTemplates:SupportTemplate[]=[
 {...common,id:'SUPPORT|SHOE',kind:'REST',name:'Pipe shoe (project template)',geometry:{shoeHeightMm:150,baseLengthMm:300,baseWidthMm:120},nominalGapMm:null,source:'adapter-default:support-shoe'},
 {...common,id:'SUPPORT|GUIDE',kind:'GUIDE',name:'Pipe guide (project template)',geometry:{guidePlateHeightMm:180},nominalGapMm:5,source:'adapter-default:support-guide'}
];
export type SupportOrientation={frame:'GLOBAL'|'PIPE';direction:string|null;vector?:PointMm};
export function validateSupportMetadata(row:AuthorSupportRow){
 if(row.template){const r=supportTemplates.find(x=>x.id===row.template!.id);if(!r||r.kind!==row.kind||JSON.stringify(r)!==JSON.stringify(row.template))throw Error('Support catalogue template source/type changed; detach before custom use')}
 const o=row.orientation;if(o){const dir=o.direction;
  if(row.kind==='ANCHOR'){if(o.frame!=='GLOBAL'||dir!==null)throw Error('Anchor requires explicit global six-DOF review, not a directional source row')}
  else if(['REST','HOLDDOWN','SPRING','SPRINGHANGER'].includes(row.kind)){if(o.frame!=='GLOBAL'||dir!=='Z')throw Error('Vertical support family requires global Z; use explicit directional restraint for other axes')}
  else if(row.kind==='GUIDE'){if(o.frame!=='PIPE'||!['LATERAL','LATERAL_2'].includes(dir??'')||row.unilateral)throw Error('Guide requires an explicit bilateral pipe-lateral orientation')}
  else if(['LINESTOP','LIMITSTOP'].includes(row.kind)){if(o.frame!=='PIPE'||!['AXIAL','AXIAL+','AXIAL-'].includes(dir??'')||row.unilateral!==(dir!=='AXIAL'))throw Error('Signed axial stop requires one-way; unsigned axial stop requires two-way')}
  else if(row.kind==='RESTRAINT'){if(o.frame!=='GLOBAL'||!['X','Y','Z','X+','Y+','Z+','X-','Y-','Z-','CUSTOM'].includes(dir??'')||dir==='CUSTOM'&&(!o.vector||![o.vector.x,o.vector.y,o.vector.z].every(Number.isFinite)||norm(o.vector)<1e-8)||dir!=='CUSTOM'&&row.unilateral!==Boolean(dir?.endsWith('+')||dir?.endsWith('-')))throw Error('Explicit global signed/unsigned or nonzero custom restraint direction required')}
 }else if(row.kind==='RESTRAINT'||(['LINESTOP','LIMITSTOP'].includes(row.kind)&&row.unilateral))throw Error('Choose an explicit signed or directional restraint axis');
 if((row.travelMm!==undefined||row.coldLoadN!==undefined)&&!['SPRING','SPRINGHANGER'].includes(row.kind))throw Error('Spring travel and cold load only apply to a spring');
 for(const v of [row.travelMm,row.coldLoadN])if(v!==undefined&&(!Number.isFinite(v)||v<0))throw Error('Spring travel and cold load must be finite nonnegative magnitudes');
}
