// Optional real-source replay. The owner UXML and decoded graph remain local.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {normalizeGraph} from '../src/engineering/uxml/model.ts';
import {mapSourceSupports} from '../src/engineering/geometry/supportMapping.ts';
import {sourceSupportGraphic} from '../src/engineering/graphicMapping/sourceSupportGraphic.ts';
import {compileCfdeiSupportGraphic} from '../src/engineering/graphicMapping/cfdeiSupportGraphic.ts';
const [graphPath,sourcePath]=process.argv.slice(2);if(!graphPath||!sourcePath)throw Error('Supply decoded graph JSON and the original owner UXML path');
const hash=b=>createHash('sha256').update(b).digest('hex');const bytes=await readFile(sourcePath),fixture=JSON.parse(await readFile(graphPath,'utf8'));const meta=fixture._audit_source;delete fixture._audit_source;assert.equal(meta.sha256,hash(bytes));
const d=normalizeGraph(fixture,meta,'support-graphic-review'),snapshot=JSON.stringify(d),rows=mapSourceSupports(d);let accepted=0,unaccepted=0,rendered=0,warnings=0;
for(const r of rows){
 for(const view of ['iso','plan','front','side']){
  const graphic=sourceSupportGraphic([r],view);
  if(!r.host){assert.equal(graphic,null);continue}
  assert.ok(graphic);assert.equal(graphic.odMm,r.host.odMm);assert.deepEqual(graphic.end,r.host.tangent);assert.equal(graphic.rows[0].gapMm,r.gap.state==='zero'||r.gap.state==='value'?r.gap.mm??null:null);
  const out=compileCfdeiSupportGraphic(graphic);assert.ok(out);assert.ok(Number.isFinite(out.scale)&&out.scale>0);if(!r.sourceDirectionQualified)assert.ok(out.warnings.length);if(!['zero','value'].includes(r.gap.state))assert.ok(out.warnings.some(s=>s.includes('gap')));if(out.svgInner)assert.match(out.svgInner,/data-kind="SUPPORT"/);
  rendered+=Number(!!out.svgInner);warnings+=Number(!!out.warnings.length);
 }
 if(r.host)accepted++;else unaccepted++;
}
assert.equal(JSON.stringify(d),snapshot);assert.equal(hash(await readFile(sourcePath)),hash(bytes));
console.log(JSON.stringify({sourceSha256:hash(bytes),rows:rows.length,accepted,unaccepted,views:4,rendered,warningViews:warnings,sourceAndGraphUnchanged:true}));
