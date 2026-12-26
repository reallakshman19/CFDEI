import {cavFlash,transient,sbc,aiv} from './src/engineering/localEiScreening.ts';
import {graphModes} from './src/engineering/branchedAcoustic.ts';
import {fit} from './src/engineering/fit.ts';
import {eiFip} from './src/engineering/eiFip.ts';
import {eiTw} from './src/engineering/eiTw.ts';
import {beam} from './src/engineering/beam.ts';
import {aivFatigueLof} from './src/engineering/aivFatigueLof.ts';
import {prepareSharedFiv} from './src/workspace/sharedFiv.ts';
const out=[];
function test(id,input,actual,expected,conclusion){out.push({id,input,actual,expected,conclusion});}
let cav={p_up_abs_pa:1e6,p_down_abs_pa:990000,p_vapor_pa:100000,p_local_abs_pa:90000,valve_fl:.9};
test('CAV-01',cav,cavFlash(cav),'Local pressure below vapor pressure with recovered downstream pressure must flag physical cavitation, irrespective of candidate score.','Physical disposition REVIEW_REQUIRED; historical zero non-governing and generic LOF null.');
cav={p_up_abs_pa:200000,p_down_abs_pa:99000,p_vapor_pa:100000,valve_fl:1};
test('CAV-02',cav,cavFlash(cav),'Outlet below Pv: flashing possibility even below empirical choking threshold.','Physical flashing disposition REVIEW_REQUIRED; historical zero non-governing and generic LOF null.');
const graph={nodes:[{id:'L',condition:'open'},{id:'R',condition:'rigid'}],edges:[{from:'L',to:'R',length_m:1,area_m2:.01,density_kg_m3:1.2,sound_m_s:360,elements:32}]};
const good=graphModes(graph,1,1e-12,50),bad=graphModes(graph,1,.01,50);
test('FIP-01',{graph,tolerance:.01,sweeps:50},bad,{analyticHz:90,refined:good.values},'Solver-owned tolerance and independent mesh checks prevent loose-tolerance false frequency.');
const fp={density_kg_m3:10,velocity_m_s:30,viscosity_pa_s:1e-5,sound_m_s:350,main_id_m:.1,diameter_m:.3,length_m:1};
let domain;try{eiFip(fp);throw Error('Unexpected domain acceptance')}catch(e){if(!String(e).includes('OUT_OF_DOMAIN'))throw e;domain={status:'OUT_OF_DOMAIN',reason:e.message};}
test('FIP-02',fp,domain,'Branch/main ID ratio 3: scope should be unassessed until independently justified.','Out-of-domain case refused before LOF.');
const tw={length_m:.15,root_od_m:.02,tip_od_m:.02,bore_m:.008,young_pa:200e9,solid_density:7850,density_kg_m3:1,viscosity_pa_s:1e-5,velocity_m_s:1e-20,shape:'straight',parent_schedule:'80–159',gussets:'no'};
const refused=(fn,code)=>{try{fn();throw Error('Unexpected acceptance')}catch(e){if(!String(e).includes(code))throw e;return {status:code,reason:e.message}}};
test('TW-01',tw,refused(()=>eiTw(tw),'OUT_OF_DOMAIN'),'Nonnegative shedding frequency; extremely low Re outside empirical correlation.','Out-of-domain wake correlation refused before negative frequency/LOF.');
const b={length_m:.3,root_od_m:.025,tip_od_m:.012,bore_m:.008,young_pa:190e9,solid_density:7800,sensor_mass_kg_m:.1,added_mass_kg_m:.15,elements:10,tolerance:1e-12,iterations:2,geometry:'tapered',mounting:'fixed',velocity_m_s:10,strouhal:.2};
test('TW-02',b,refused(()=>beam(b),'NUMERICAL_INVALID'),'Independent tapered oracle preserved in R04 benchmark pack; nonconverged result refused.','Nonconverged dry/wet eigenmode cannot be used for frequency/risk ratio.');
const tr={density_kg_m3:1000,wave_speed_m_s:1000,delta_velocity_m_s:-.09,event:'reservoir_ramp',reach_m:100,ramp_s:.01,duration_s:.5,initial_p_abs_pa:100000,pipe_id_m:.1};
test('TRANS-01',tr,transient(tr),'For illustrative vapor pressure 20 kPa absolute, minimum 10 kPa is two-phase risk.','Missing phase/Pv/datum now diagnostic only, governing force withheld; explicit Pv falsifier separately tested.');
const sv={od_m:.0334,id_m:.0266,length_m:.5,young_pa:200e9,density_kg_m3:7850,tip_mass_kg:1,tip_force_n:100};
test('SBC-01',sv,sbc(sv),'Nominal static load and Rayleigh estimate; not a cyclic stress or fatigue life.','Scope baseline (not a calculation defect).');
const a={pwlDb:154.99,mainOdMm:600,mainWallMm:600/95.6,branchOdMm:60,weldolet:true,duplex:true};
test('AIV-01',a,{below:aivFatigueLof(a),at:aivFatigueLof({...a,pwlDb:155})},'Report both sides and uncertainty, do not silently smooth standard step.','Method cutoff sensitivity; existing implementation reports at-cutoff comparator.');
let fv={units:'SI',phase:'liquid',od_m:.1683,wall_m:.00711,span_m:2,density_kg_m3:800,velocity_m_s:10,source:'synthetic'};
test('FIT-01',fv,fit(fv),'Independent frozen stated LOF 2.1832632874','Reproduced candidate screening baseline; not validation of empirical authority.');
let reach={id:'U-E-1',componentId:'P1',kind:'PIPE_AXIS',line:'L1',material:'CS',odM:'.1683',wallM:'.00711',lengthM:5,basis:'fixture'};
let edge={id:'U-E-1',label:'unrelated source edge',from:'unrelated-A',to:'unrelated-B',lengthM:5,source:{sha256:'b'.repeat(64),locator:'Component unrelated',revision:'2'}},graph2={schema:'CFDEI-network-document/1',documentId:'D',engineeringRevision:1,presentationRevision:0,nodes:[{id:'unrelated-A',kind:'junction',label:'A',position:{x:0,y:0}},{id:'unrelated-B',kind:'junction',label:'B',position:{x:1,y:1}}],edges:[edge],attachments:[]};
let d={phase:'liquid',density:'800',velocity:'10',viscosity:'',span:'2',basis:'fixture',reviewed:true};
let fivRefusal;try{prepareSharedFiv(graph2,edge,reach,d);throw Error('Unexpected acceptance')}catch(e){if(!String(e).includes('unchanged exact shared straight-pipe reach'))throw e;fivRefusal={status:'SOURCE_BINDING_INVALID',reason:e.message}}
test('FIV-01',{graph:graph2,edge,reach,d},fivRefusal,'Reject mismatched original source identity and endpoint association.','Immutable adapter binding and reviewed orientation required; mismatched same ID/length refused.');
console.log(JSON.stringify(out,null,2));
