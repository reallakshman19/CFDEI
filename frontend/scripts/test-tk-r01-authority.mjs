// Independent boundary expectations: matched canonical requests, no change to
// the EI equations, and read-only declared-mass/weight custody.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exampleFip,prepareFip,reviewedFipEiFlow} from '../src/workspace/fipNetwork.ts';
import {eiFip} from '../src/engineering/eiFip.ts';
import {checkFipNetwork} from '../src/workspace/networkInputChecks.ts';
import {normalizeGraph} from '../src/engineering/uxml/model.ts';
import {writeEditedUxml} from '../src/engineering/uxml/write.ts';
import {buildSourceSpatialTopology} from '../src/workspace/sourceSpatialTopology.ts';
import {checkSourceReadiness} from '../src/workspace/sourceReadiness.ts';
import {checkCalculationInputs} from '../src/engineering/calculationInputChecks.ts';
import {profiles} from '../src/engineering/profiles.ts';
const rows=[],test=(name,fn)=>{const detail=fn();rows.push({name,status:'PASS',...(detail?{detail}:{})});console.log('PASS '+name)},has=(r,code)=>r.some(w=>w.code===code);
const base=()=>exampleFip('R01-boundary'),eps=1e-10;
for(const basis of ['velocity','mass']){
 for(const u of [0,339,340,341]){
  if(basis==='mass'&&u===0)continue;
  test(basis+' declared '+u+' m/s against 340 m/s',()=>{
   const d=base(),m=d.edges.find(x=>x.id===d.settings.mainEdge);
   // Independent expected value from fixture geometry, explicit rho and declared flow.
   const A=Math.PI*Number(m.idM)**2/4, rho=Number(m.density), sonic=Number(m.sound);
   assert.ok(Math.abs(A-.01)<1e-14);assert.equal(rho,1.2);assert.equal(sonic,340);
   const effectiveArea=Math.PI*Number(m.idM)*Number(m.idM)/4;
   const q=(rho*effectiveArea)*u;d.settings.flowBasis=basis;
   d.settings.velocity=basis==='velocity'?String(u):'';d.settings.mass=basis==='mass'?String(q):'';
   const before=JSON.stringify(d),flow=reviewedFipEiFlow(d),w=checkFipNetwork(d,'FIP_EI');
   assert.equal(flow.mainEdge,'ML');assert.equal(flow.soundMps,340);assert.ok(Math.abs(flow.velocityMps-u)<eps);
   if(u>=sonic){assert.ok(has(w,'FIP_FLOW_REGIME'));assert.throws(()=>prepareFip(d,'FIP_EI'),/at\/above sound speed/);assert.throws(()=>eiFip({...profiles.FIP_EI.reference,velocity_m_s:u,sound_m_s:340}),/at\/above sound speed/);}
   else{assert.ok(!has(w,'FIP_FLOW_REGIME'));const request=prepareFip(d,'FIP_EI');assert.equal(flow.velocityMps,request.values.velocity_m_s);assert.equal(request.values.sound_m_s,sonic);assert.ok(Number.isFinite(eiFip(request.values).values.lof))}
   assert.equal(JSON.stringify(d),before);
   const scalar={...profiles.FIP_EI.reference,velocity_m_s:u,sound_m_s:sonic};assert.equal(has(checkCalculationInputs('FIP_EI',profiles.FIP_EI.fields,scalar,scalar),'FIP_FLOW_REGIME'),u>=sonic);
   d.settings.reviewed=false;assert.equal(has(checkFipNetwork(d,'FIP_EI'),'FIP_FLOW_REGIME'),u>=sonic);assert.throws(()=>prepareFip(d,'FIP_EI'),/review required/);
   return {expectedU:u,actualU:flow.velocityMps,sound:flow.soundMps,flowBasis:basis,declaredMassKgS:basis==='mass'?q:undefined};
  });
 }
}
test('ambiguous governing basis cannot manufacture a velocity',()=>{const d=base();d.settings.velocity='341';d.settings.mass='4.092';assert.equal(reviewedFipEiFlow(d),null);const w=checkFipNetwork(d,'FIP_EI');assert.ok(has(w,'FLOW_CONFLICT'));assert.ok(!has(w,'FIP_FLOW_REGIME'));assert.throws(()=>prepareFip(d,'FIP_EI'),/one flow basis/)});
test('unreviewed or non-incident main cannot qualify advisory',()=>{for(const mode of ['unreviewed','nonincident','wrong-role','missing-sound']){const d=base();d.settings.velocity='341';const m=d.edges.find(x=>x.id==='ML');if(mode==='unreviewed')m.reviewed=false;if(mode==='nonincident')d.settings.mainEdge='absent';if(mode==='wrong-role')m.role='branch';if(mode==='missing-sound')m.sound='';assert.equal(reviewedFipEiFlow(d),null);assert.ok(!has(checkFipNetwork(d,'FIP_EI'),'FIP_FLOW_REGIME'));assert.throws(()=>prepareFip(d,'FIP_EI'))}});
test('selected main gas state, not unrelated edge, controls sonic comparison',()=>{const d=base();d.settings.velocity='350';d.edges.find(x=>x.id==='MR').sound='1000';assert.ok(has(checkFipNetwork(d,'FIP_EI'),'FIP_FLOW_REGIME'));assert.throws(()=>prepareFip(d,'FIP_EI'),/at\/above sound speed/);assert.ok(!has(checkFipNetwork(d,'FIP'),'FIP_FLOW_REGIME'));assert.ok(!has(checkFipNetwork(d,'BRANCH_ACOUSTIC'),'FIP_FLOW_REGIME'))});
const template=JSON.parse(readFileSync(new URL('../tests/fixtures/uxml/synthetic-straight.json',import.meta.url),'utf8'));
function pipe(attrs={},derived={},unit='KG'){
 const raw=structuredClone(template);raw.units.weight=unit;Object.assign(raw.components[0].rawAttributes,{'MATERIAL-DENSITY-KG-M3':7850,...attrs});Object.assign(raw.components[0].derived,derived);
 const d=normalizeGraph(raw,{fileName:'synthetic',sizeBytes:1000,sha256:'a'.repeat(64),profile:'UXML-TOPOLOGY-FULL',assumptions:[],unknownXml:[],synthetic:true},'R01-native'),t=buildSourceSpatialTopology(d);
 const original=JSON.stringify([d,t]),xml=writeEditedUxml(d),issues=checkSourceReadiness(d,t,'DIRECT').issues.filter(i=>i.sourceId==='P1');
 assert.equal(JSON.stringify([d,t]),original);assert.equal(writeEditedUxml(d),xml);
 for(const i of issues)assert.ok(i.target?.kind==='edge'&&t.edges.some(e=>e.id===i.target.id&&e.componentId==='P1'));
 return issues;
}
test('plain pipe and blank optional declared dry mass are not blanket missing warnings',()=>{for(const a of [{},{'DRY-MASS-KG':''},{'DRY-MASS-KG':null}])assert.ok(!has(pipe(a),'DRY_MASS_NOT_DECLARED'));assert.ok(!has(pipe({'DRY-MASS-KG':12}),'DRY_MASS_INVALID'))});
test('numeric and text zero declared dry mass are explicit warnings, not absent',()=>{for(const mass of [0,'0','0.00']){const r=pipe({'DRY-MASS-KG':mass});assert.ok(has(r,'DRY_MASS_ZERO'));assert.ok(!has(r,'DRY_MASS_NOT_DECLARED'))}});
test('invalid explicit dry mass (negative, malformed, boolean) warns',()=>{for(const mass of [-2,'bad',true])assert.ok(has(pipe({'DRY-MASS-KG':mass}),'DRY_MASS_INVALID'))});
test('raw and structured explicit mass conflict, matching records preserve separate WEIGHT',()=>{assert.ok(has(pipe({'DRY-MASS-KG':12},{engineeringAttributes:{'DRY-MASS-KG':13}}),'DRY_MASS_CONFLICT'));const r=pipe({'DRY-MASS-KG':12,WEIGHT:99},{engineeringAttributes:{'DRY-MASS-KG':12}});assert.ok(!has(r,'DRY_MASS_CONFLICT'));assert.ok(!has(r,'DRY_MASS_NOT_DECLARED'))});
test('raw KG WEIGHT and typed weightKg alone are not adopted dry mass',()=>{assert.match(pipe({WEIGHT:20}).find(i=>i.code==='DRY_MASS_NOT_DECLARED').message,/basis is not established/);const d=structuredClone(template.components[0].derived.dimensions);d.weightKg=20;assert.match(pipe({},{dimensions:d}).find(i=>i.code==='DRY_MASS_NOT_DECLARED').message,/basis is not established/)});
test('non-KG or absent unit remains explicit regardless of typed weight',()=>{for(const unit of ['LB','']){const d=structuredClone(template.components[0].derived.dimensions);d.weightKg=12;const r=pipe({WEIGHT:20},{dimensions:d},unit);assert.match(r.find(i=>i.code==='DRY_MASS_NOT_DECLARED').message,/without a confirmed KG unit/);assert.ok(has(pipe({WEIGHT:20,'DRY-MASS-KG':12},{},unit),'SOURCE_WEIGHT_UNIT_UNCONFIRMED'))}});
test('invalid source weight and CII force are separately disclosed, no conversion',()=>{for(const v of [-5,'malformed'])assert.ok(has(pipe({WEIGHT:v}),'SOURCE_WEIGHT_INVALID'));const r=pipe({'CII-RIGID-WEIGHT-N':98});assert.match(r.find(i=>i.code==='DRY_MASS_NOT_DECLARED').message,/force value in N.*not converted/)});
test('declared pipe mass does not fill missing density',()=>{const r=pipe({'DRY-MASS-KG':12,'MATERIAL-DENSITY-KG-M3':null});assert.ok(has(r,'PIPE_MATERIAL_DENSITY_UNDECLARED'));assert.ok(!has(r,'DRY_MASS_NOT_DECLARED'))});
console.log(JSON.stringify({passed:rows.length,rows},null,2));
