// Validate the generated stress model through the real authoring/export pipeline.
import assert from 'node:assert/strict';
import {authoredExport, validateAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {makeSyntheticDraft} from './pr52-scale-fixture.mjs';
for (const count of [100, 500, 1000]) {
  const draft = makeSyntheticDraft(count);
  assert.equal(draft.nodes.length, count);
  assert.equal(draft.components.length, count-1);
  validateAuthorDraft(draft, true);
  const out = authoredExport(draft, true);
  assert.equal(out.geometry.engineeringQualified, false);
  assert.ok(out.topology.nodes.length >= count);
  assert.equal(out.topology.groups.length, 1);
  assert.throws(() => authoredExport(draft, false), /geometry-only/);
  console.log(JSON.stringify({nodes:count, exportedComponents:out.geometry.components.length, spatialNodes:out.topology.nodes.length, groups:out.topology.groups.length}));
}
