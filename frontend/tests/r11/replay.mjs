import {readFileSync,writeFileSync} from 'node:fs';
import {reviewedAcoustic} from '../../src/engineering/r11Acoustic.ts';
const input=JSON.parse(readFileSync(new URL('./inputs.json',import.meta.url),'utf8'));
const make=(r,mode)=>({...input.common,...structuredClone(r),mode,nodes:r.nodes.map(n=>Array.isArray(n)?{id:n[0],kind:n[1]}:structuredClone(n))});
const rows=[...input.modal_cases.map(r=>make(r,'modal')),...input.forced_cases.map(r=>make(r,'forced'))];
const run=r=>{const out=reviewedAcoustic(r);return out.status==='COMPUTED'?{id:r.id,status:out.status,...(r.mode==='modal'?out.engineering_result:{expected:out.engineering_result})}:{id:r.id,...out}};
const negatives=input.negative_cases.map(n=>{
 const r=structuredClone(rows.find(r=>r.id===n.base));r.id=n.id;
 switch(n.mutation){
 case 'negative_area':r.edges[0][4]=-1;break;
 case 'zero_length':r.edges[0][3]=0;break;
 case 'missing_density':r.edges[0][5]=null;break;
 case 'negative_sound_speed':r.edges[0][6]=-360;break;
 case 'disconnected_nodes':r.nodes.push({id:'C',kind:'open'},{id:'D',kind:'rigid'});r.edges.push(['SECOND','C','D',1,.01,1.2,360]);break;
 case 'unreviewed_boundary':r.boundary_reviewed=false;break;
 case 'unreviewed_geometry':r.geometry_reviewed=false;break;
 case 'multiphase':r.phase='multiphase';break;
 case 'unqualified_mean_flow':r.mean_flow_m_s=10;break;
 case 'unqualified_loss':r.loss_model='unreviewed eta';break;
 case 'active_negative_impedance':r.nodes[1].impedance=[-43200,0];break;
 case 'missing_impedance':delete r.nodes[1].impedance;break;
 case 'missing_source_phase':r.nodes[1].QIn=[.002];break;
 case 'zero_frequency':r.frequency_hz=0;break;
 case 'exact_lossless_resonance':r.frequency_hz=r.edges[0][6]/(4*r.edges[0][3]);break;
 case 'invalid_mode_count':r.positive_modes=0;break;
 case 'no_authorized_source':r.property_basis='';break;
 default:throw Error(n.mutation);
 }
 return run(r);
});
const result={modal_cases:rows.filter(r=>r.mode==='modal').map(run),forced_cases:rows.filter(r=>r.mode==='forced').map(run),negative_cases:negatives};
const text=JSON.stringify(result,null,2);if(process.argv[2])writeFileSync(process.argv[2],text);else console.log(text);
if(result.modal_cases.concat(result.forced_cases).some(r=>r.status!=='COMPUTED')||negatives.some((r,j)=>r.status!==input.negative_cases[j].expected||r.engineering_result!==null))process.exitCode=1;
