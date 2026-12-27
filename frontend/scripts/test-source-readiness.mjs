import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeGraph} from '../src/engineering/uxml/model.ts';
import {buildSourceSpatialTopology} from '../src/workspace/sourceSpatialTopology.ts';
import {checkSourceReadiness} from '../src/workspace/sourceReadiness.ts';
import {calculationMethodChecks} from '../src/engineering/uxml/calculationCheckCatalog.ts';
const raw=JSON.parse(await readFile(new URL('../tests/fixtures/uxml/synthetic-straight.json',import.meta.url),'utf8'));
const source={fileName:'fixture',sha256:'a'.repeat(64),sizeBytes:1000,profile:'UXML-TOPOLOGY-FULL',assumptions:[],unknownXml:[],synthetic:true};
const original=normalizeGraph(raw,source,'SOURCE-CHECK'),base=buildSourceSpatialTopology(original);
function fitting(attrs={},derived={}){
 const d=structuredClone(original),t=structuredClone(base),c=structuredClone(d.components[0]),edge=structuredClone(t.edges[0]);
 c.id='FITTING-TEST';c.kind='VALVE';c.raw={...c.raw,rawAttributes:attrs,derived};d.components.push(c);
 edge.id='M-FITTING';edge.componentId=c.id;edge.structural='fitting-review';t.edges.push(edge);
 return {d,t};
}
const get=(d,t,method='DIRECT')=>checkSourceReadiness(d,t,method),has=(report,code)=>report.issues.some(i=>i.code===code),checks=[];
{
 const {d,t}=fitting(),r=get(d,t);assert.ok(has(r,'DRY_MASS_NOT_DECLARED'));assert.deepEqual(r.issues.find(i=>i.code==='DRY_MASS_NOT_DECLARED').target,{kind:'edge',id:'M-FITTING'});checks.push('Missing explicit mass remains a warning with exact graph edge target');
}
{
 const {d,t}=fitting({WEIGHT:14});d.graph.units.weight='KG';const issue=get(d,t).issues.find(i=>i.code==='DRY_MASS_NOT_DECLARED');assert.match(issue.message,/source weight is recorded.*basis is not established/);checks.push('A WEIGHT kg value is not assumed to be dry mass');
}
{
 const {d,t}=fitting({'CII-RIGID-WEIGHT-N':98});const issue=get(d,t).issues.find(i=>i.code==='DRY_MASS_NOT_DECLARED');assert.match(issue.message,/force value in N.*not converted/);checks.push('Force in newtons is not converted to mass');
}
{
 const {d,t}=fitting({'DRY-MASS-KG':12,WEIGHT:99});const r=get(d,t);assert.ok(!has(r,'DRY_MASS_CONFLICT'));assert.ok(!has(r,'DRY_MASS_NOT_DECLARED'));checks.push('Weight and explicitly named dry mass are not silently treated as equivalent or conflicting');
}
{
 const {d,t}=fitting({'DRY-MASS-KG':12},{engineeringAttributes:{'DRY-MASS-KG':13}});assert.ok(has(get(d,t),'DRY_MASS_CONFLICT'));checks.push('Conflicting explicit dry-mass records remain a warning');
}
{
 const {d,t}=fitting({'DRY-MASS-KG':-1});assert.ok(has(get(d,t),'DRY_MASS_INVALID'));const q=fitting({'DRY-MASS-KG':'bad'});assert.ok(has(get(q.d,q.t),'DRY_MASS_INVALID'));checks.push('Negative and malformed mass values are flagged');
}
{
 const {d,t}=fitting({'DRY-MASS-KG':0});assert.ok(has(get(d,t),'DRY_MASS_ZERO'));checks.push('Explicit zero mass requires review rather than being silently treated as missing');
}
{
 const {d,t}=fitting({WEIGHT:12});d.graph.units.weight='LB';assert.match(get(d,t).issues.find(i=>i.code==='DRY_MASS_NOT_DECLARED').message,/without a confirmed KG unit/);checks.push('Unknown or non-KG WEIGHT units are not interpreted as kilograms');
}
{
 const d=structuredClone(original),t=structuredClone(base);d.components[0].raw.rawAttributes={};assert.ok(has(get(d,t),'PIPE_MATERIAL_DENSITY_UNDECLARED'));d.components[0].raw.rawAttributes={'MATERIAL-DENSITY-KG-M3':7850};assert.ok(!has(get(d,t),'PIPE_MATERIAL_DENSITY_UNDECLARED'));checks.push('Pipe density remains unknown unless positive source density is stated');
}
{
 const {d,t}=fitting();t.issues=['Current working issue'];t.groups=[t.groups[0],['extra']];t.issueOwners=[{message:'Current working issue',nodeIds:[],componentIds:['FITTING-TEST']}];const r=get(d,t,'FIT');assert.equal(r.connectedGroups,2);assert.ok(has(r,'MULTIPLE_WORKING_GROUPS'));assert.deepEqual(r.issues.find(i=>i.message==='Current working issue').target,{kind:'edge',id:'M-FITTING'});assert.deepEqual(r.methodChecks,calculationMethodChecks('FIT'));assert.ok(r.methodChecks.every(i=>i.status==='not_assessed'));checks.push('Current working topology and the shared FIT checklist are reported without inferred connections or inputs');
}
{
 const {d,t}=fitting();t.sourceSha256='b'.repeat(64);assert.ok(has(get(d,t),'SOURCE_ID_MISMATCH'));t.edges=t.edges.filter(e=>e.componentId!=='FITTING-TEST');assert.equal(get(d,t).issues.find(i=>i.code==='DRY_MASS_NOT_DECLARED').target,undefined);checks.push('Digest mismatch is visible and unrepresented source objects do not claim a graph location');
}
{
 const {d,t}=fitting({'DRY-MASS-KG':1});const before=JSON.stringify([d,t]);get(d,t,'AIV');assert.equal(JSON.stringify([d,t]),before);checks.push('General: checks never mutate source or topology');
 for(const method of ['DIRECT','FIT','FIP','AIV','TW','SBC','TRANS','CAV_FLASH'])assert.deepEqual(get(d,t,method).methodChecks,calculationMethodChecks(method));checks.push('General: all method lists are the same unassessed catalog used by authoring');
}
console.log(JSON.stringify({passed:checks.length,checks},null,2));
