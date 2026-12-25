import assert from 'node:assert/strict';
import {desktopEntityRows,desktopResultRows,selectionKey,stepSelection} from '../src/workspace/desktopPresentation.ts';
import {exampleFitNetwork,makeFitNetworkReceipt,adoptFitNetworkGraph} from '../src/workspace/fitNetworkCandidate.ts';
import {fitNetworkRows} from '../src/workspace/fitNetworkInventory.ts';
import {exampleSlug,makeSlugReceipt} from '../src/workspace/slugCandidate.ts';
import {slugRows} from '../src/workspace/slugInventory.ts';
import {makeReport,compareRows} from '../src/workspace/resultInventory.ts';
const checks=[],test=(name,fn)=>{fn();checks.push(name)};
const d={...exampleFitNetwork('UXG-FIT'),reviewed:true},r=await makeFitNetworkReceipt(d);
const bundle=fitNetworkRows(d,r,true,false,true,''),row=bundle.rows[0];
test('Current distinct modal receipt with actual first mode; no LOF',()=>{
 assert.equal(row.family,'FIT_NETWORK');assert.equal(row.method,'FIT_NETWORK_MODAL');assert.equal(row.status,'CURRENT');assert.equal(row.receiptStatus,'CURRENT');
 assert.equal(row.quantities.find(x=>x.key==='modeHz').value,r.result.solution.modeHz);
 assert.equal(row.quantities.find(x=>x.key==='engineering_lof').value,null);
 assert.equal(row.series[0].yUnit,'1');
});
test('Drawing-only move preserves receipt identity and currentness',()=>{
 const g=structuredClone(d.graph);g.presentationRevision++;g.nodes[0].position.x+=23;
 const next=fitNetworkRows(adoptFitNetworkGraph(d,g),r,true,false,true,'').rows[0];
 assert.equal(next.key,row.key);assert.equal(next.status,'CURRENT');assert.equal(next.inputSha256,r.inputSha256);
});
test('Physical edit is stale even when UI claims current',()=>{
 const next=fitNetworkRows({...d,reviewed:false},r,true,false,false,'').rows[0];
 assert.equal(next.status,'STALE');assert.equal(next.receiptStatus,'HISTORICAL');assert.equal(compareRows(row,next).changes[0].delta,null);
});
test('Different case never adopts historical result as new case',()=>{
 const next=fitNetworkRows({...d,caseId:'OTHER'},r,true,false,false,'').rows[0];
 assert.equal(next.status,'UNASSESSED');assert.equal(next.raw,null);assert.notEqual(next.key,row.key);
});
test('Malformed intermediate values are not a rendering failure or current evidence',()=>{
 const next=fitNetworkRows({...d,caseId:'x'.repeat(501)},r,true,false,false,'bad draft').rows[0];
 assert.equal(next.status,'INVALID');assert.equal(next.raw,null);
});
const report=await makeReport([bundle],[row],'FULL_GRAPH',[]);
test('Exact inventory report binds actual canonical SHA and no engineering approval',()=>{
 assert.equal(report.payload.rows[0].inputSha256,r.inputSha256);
 assert.equal(report.payload.engineeringQualified,false);assert.equal(report.payload.aggregateLof,null);
});
test('Model explorer selection uses typed identity and bounded filtering',()=>{
 const rows=desktopEntityRows(d.graph,'','');assert.equal(rows.length,d.graph.nodes.length+d.graph.edges.length+d.graph.attachments.length);
 assert.equal(new Set(rows.map(x=>selectionKey(x.selection))).size,rows.length);assert.equal(desktopEntityRows(d.graph,'E1','edge')[0].selection.id,'E1');
 assert.deepEqual(stepSelection(rows,null,1),rows[0].selection);assert.deepEqual(stepSelection(rows,null,-1),rows.at(-1).selection);
 assert.equal(stepSelection([],null,1),null);
});
test('FIV and continuous modal result stay distinct but grouped by FIT',()=>{
 assert.equal(desktopResultRows([bundle],'FIT','CURRENT','').length,1);
 assert.equal(desktopResultRows([bundle],'FIT','STALE','').length,0);
 assert.equal(desktopResultRows([bundle],'AIV','','').length,0);
});
const s={...exampleSlug('UXG-SLUG'),reviewed:true,historyReviewed:true},sr=await makeSlugReceipt(s,'static'),hr=await makeSlugReceipt(s,'history');
const bs=slugRows(s,'static',sr,true,false,true,''),bh=slugRows(s,'history',hr,true,false,true,'');
test('Static and history slug receipts retain separate signed axes and identities',()=>{
 assert.ok(bs.rows.length>0);assert.equal(bs.rows[0].method,'SLUG_static');assert.equal(bh.rows[0].method,'SLUG_history');
 assert.notEqual(bs.rows[0].key,bh.rows[0].key);assert.equal(bs.rows[0].series.length,0);assert.equal(bh.rows[0].series.length,3);
 assert.deepEqual(bs.rows[0].quantities.slice(0,3).map(x=>x.value),sr.result.bends[0].forceN);
 assert.equal(bh.rows[0].quantities.at(-1).value,null);
 assert.equal(desktopResultRows([bs,bh],'TRANS','CURRENT','').length,bs.rows.length+bh.rows.length);
});
test('Slug currentness rejects wrong receipt mode or changed physical input',()=>{
 assert.equal(slugRows(s,'history',sr,true,false,false,'').rows[0].raw,null);
 assert.equal(slugRows({...s,reviewed:false},'static',sr,true,false,false,'').rows[0].status,'STALE');
});

// Plant source row identity: same bytes/sheet/row/method vs explicit different rows.
const {plantWorkingCaseContext}=await import('../src/workspace/plantCaseIdentity.ts');
const plant={id:'CASE-A',row:3,lineId:'L-1',method:'FIT',inputs:{od_m:0.1},propertySource:'test',notes:[]},source={filename:'synthetic.csv',format:'csv',sha256:'a'.repeat(64),bytes:99};
const p1=await plantWorkingCaseContext(plant,source),p2=await plantWorkingCaseContext(plant,source);
assert.equal(p1.id,p2.id);assert.notEqual(p1.id,(await plantWorkingCaseContext({...plant,row:4},source)).id);assert.notEqual(p1.id,(await plantWorkingCaseContext(plant,{...source,sheet:'OTHER'})).id);assert.notEqual(p1.id,(await plantWorkingCaseContext({...plant,method:'AIV'},source)).id);

const {projectNormalizedMode}=await import('../src/workspace/desktopPresentation.ts');
const shape=r.result.solution.mesh.at(-1);
test('Normalized drawing projection uses actual modal station samples and leaves physical data unchanged',()=>{const before=JSON.stringify(d.graph),over={stations:r.result.stations,stationM:shape.nodesM,normalized:shape.normalizedDisplacement};const points=projectNormalizedMode(d.graph,over);assert.equal(points.length,shape.nodesM.length);assert.equal(JSON.stringify(d.graph),before);assert.deepEqual(projectNormalizedMode(d.graph,{...over,normalized:[]}),[]);});
checks.push("Plant exact source case identity stable across reopen and distinct across sheets, rows or methods");
console.log(JSON.stringify({passed:checks.length,checks,fitHz:r.result.solution.modeHz,slugStaticBends:bs.rows.length,slugHistoryBends:bh.rows.length},null,2));
