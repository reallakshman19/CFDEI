import type {Draft,Device,Edge} from './cavitationNetwork.ts';
import type {SupportRow} from './transientReach.ts';
import type {Selection} from './networkDocument.ts';
type Row=Device|Edge|SupportRow;
export type CavIntent={id:string;label:string;patch:Partial<Row>};
// Contextual drafts do not assign physical state or accept source data.
// Roles are limited to explicit existing directed topology.
export function cavContext(d:Draft,s:Selection):CavIntent[]{
 if(s.kind==='node'){
  const n=d.nodes.find(x=>x.id===s.id);if(!n)return [];
  const incoming=d.graph.edges.filter(e=>e.to===s.id),outgoing=d.graph.edges.filter(e=>e.from===s.id),roles:Device['role'][]=[];
  if(incoming.length===1&&outgoing.length===1)roles.push('valve','restriction');
  if(incoming.length&&outgoing.length)roles.push('junction');
  if((incoming.length&&!outgoing.length)||(!incoming.length&&outgoing.length))roles.push('boundary');
  return roles.filter(role=>role!==n.role).map(role=>({
   id:'cav-role-'+role,label:'Draft '+role+' role',patch:{role,basis:'',confirmed:false,fl:'',valveType:'',flSource:''}
  }));
 }
 if(s.kind==='edge')return [];
 const g=d.graph.attachments.find(x=>x.id===s.id),n=d.supports.find(x=>x.id===s.id);
 if(!n||g?.kind!=='support-reference')return [];
 return [...(['partial','full','spring','constant-load','other'] as const).filter(kind=>kind!==n.kind).map(kind=>({id:'cav-support-'+kind,label:'Draft '+kind+' support',patch:{kind,engagement:'',basis:''}})),...(n.kind?(['engaged','not-engaged'] as const).filter(engagement=>engagement!==n.engagement).map(engagement=>({id:'cav-engagement-'+engagement,label:'Draft '+engagement+' support',patch:{engagement,basis:''}})):[])];
}
