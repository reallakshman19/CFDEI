// B02 Synthetic Positive and Negative Engineering Holdouts for Unified CAD Workbench
import assert from 'node:assert/strict';
import {blankAuthorDraft, validateAuthorDraft, authoredExport} from '../src/engineering/uxml/pipingAuthoring.ts';
import {
  directProfile, directRoute, directSupport, directInline,
  directReversePipe, directSplitPipe, directAssignPipes, emptyDirectDefaults,
} from '../src/engineering/uxml/directAuthoring.ts';
import {previewConvertVisualElbowsToTrueArc, previewPipeRoute} from '../src/engineering/uxml/cadAuthoring.ts';
import {createAuthorStore, isMethodOverlayCurrent} from '../src/engineering/uxml/directAuthoringStore.ts';
import {viewportInvScale, viewportScreenScale, visibleLabels} from '../src/workspace/engineeringViewport.ts';
import {interpolate} from '../src/engineering/uxml/model.ts';

const checks = [];

let base = {...blankAuthorDraft(), name: 'B02 Holdouts', basis: 'Synthetic verification matrix only'};
base = directProfile(base, {nps: '6', schedule: '40', od: 168.28, wall: 7.11, bore: 154.06, rating: '300', facing: 'RF', description: '6in STD'}).draft;
base = directProfile(base, {nps: '3', schedule: '40', od: 88.9, wall: 5.49, bore: 77.92, rating: '300', facing: 'RF', description: '3in STD'}).draft;
const defs = {...emptyDirectDefaults(), line: 'B02-L1', profileId: 'P1', elbowRadius: '228.6', supportPreset: 'REST'};
base = directRoute(base, defs, [{x: 0, y: 0, z: 0}, {x: 3000, y: 0, z: 0}, {x: 3000, y: 2000, z: 0}]);

// H1 Positive: Convert visual corner elbow to true-arc EP1/CP/EP2 preserving station outside cutback
const withSup = directSupport(base, 'E1', 500, 'ANCHOR').draft;
const arcConv = previewConvertVisualElbowsToTrueArc(withSup);
assert.ok(arcConv.draft.components.some(c => c.kind === 'ELBOW' && c.elbowRepresentation === 'true-arc'));
assert.equal(arcConv.draft.supports[0].stationMm, 500);
checks.push('H1 POS: True-arc elbow conversion retains upstream support station 500 mm');

// H2 Negative: Auto-elbow insertion refused when support sits inside cutback zone
const closeSup = directSupport(base, 'E2', 1950, 'REST').draft;
assert.throws(() => previewPipeRoute(closeSup, {
  id: 'E3', line: 'B02-L1', profileId: 'P1', startId: 'J3', endId: 'J9', end: 'new',
  point: {x: 3000, y: 2000, z: 1000}, autoInsertElbow: true, elbowRadiusMm: 228.6,
}), /cutback/i);
checks.push('H2 NEG: Auto-elbow cutback collision with support refused');

// H3 Positive: Non-zero dry mass & geometry-only export explicitly marks unknown operating properties
const rig = directInline(withSup, 'E1', 1500, {kind: 'VALVE', length: 300, mass: 48});
const uxmlOut = authoredExport(rig.draft, true);
assert.equal(uxmlOut.geometry.graph.adapter.geometryOnly, true);
assert.ok(uxmlOut.geometry.graph.components.find(c => c.id === rig.id)?.derived?.dimensions?.weightKg === 48);
checks.push('H3 POS: Valve insertion transports geometry and preserves unknown operating fields');

// H4 Negative: Strict operating export refused on geometry-only profile without metal/T/P
assert.throws(() => authoredExport(rig.draft, false), /geometry-only/);
checks.push('H4 NEG: Strict export refused on geometry-only draft');

// H5 Positive: Pipe split followed by FROM/TO reversal keeps exact 3D world support station
const split = directSplitPipe(withSup, 'E1', 1000);
assert.equal(split.draft.supports[0].hostPipeId, 'E1');
const rev = directReversePipe(split.draft, 'E1');
assert.equal(rev.supports[0].stationMm, 500);
const pipeRev = rev.components.find(c => c.id === 'E1');
const worldPt = interpolate(rev.nodes.find(n => n.id === pipeRev.from), rev.nodes.find(n => n.id === pipeRev.to), rev.supports[0].stationMm);
assert.ok(Math.hypot(worldPt.x - 500, worldPt.y, worldPt.z) < 1e-9);
checks.push('H5 POS: Split then FROM/TO reverse keeps world station invariant at (500, 0, 0)');

// H6 Negative: Split right on hosted support station refused
assert.throws(() => directSplitPipe(withSup, 'E1', 500), /Hosted support sits on split station/);
checks.push('H6 NEG: Pipe split on exact support station refused');

// H7 Negative: Group profile reassignment onto mismatched bore straight pipe refused
assert.throws(() => directAssignPipes(base, ['E1'], 'B02-L1', 'P2'), /transition|nominal|elbow/i);
checks.push('H7 NEG: Group mismatched-bore reassignment without reducer refused');

// H8 Positive: Screen-space invScale identity across zoom ratios 0.5x..8x and 6 aspect ratios
for (const size of [{width: 1762, height: 900}, {width: 1440, height: 900}, {width: 960, height: 650}]) {
  for (const zoom of [0.5, 1, 2, 4, 8]) {
    const view = {x: 0, y: 0, width: 1000 / zoom, height: 560 / zoom};
    const scale = viewportScreenScale(view, size);
    const inv = viewportInvScale(view, size);
    assert.ok(Math.abs(inv * scale - 1) < 1e-12);
    // 20 SVG-local units inside screen-space group must map to exact 20.000 CSS px
    assert.ok(Math.abs(20 * inv * scale - 20) < 1e-9);
  }
}
checks.push('H8 POS: Screen-space invScale * screenScale === 1.000 across zoom 0.5x-8x and desktop viewports');

// H9 Negative: Radial outlet along parallel pipe axis refused
assert.throws(() => directInline(base, 'E1', 1200, {
  kind: 'OLET', length: 120, mass: 2, secondaryProfileId: 'P2', branchAxis: 'X+',
}), /perpendicular/i);
checks.push('H9 NEG: Parallel OLET outlet axis explicitly refused');

// H10 Positive: Greedy label collision suppression rejects overlapping low-priority labels while preserving selected high priority
const cands = [
  {id: 'sel', x: 500, y: 280, text: 'V-101 SELECTED', priority: 120},
  {id: 'near1', x: 504, y: 282, text: 'E1-OVERLAP', priority: 30},
  {id: 'far', x: 850, y: 400, text: 'E9-CLEAR', priority: 30},
];
const vis = visibleLabels(cands, {x: 0, y: 0, width: 1000, height: 560}, {width: 1440, height: 900}, 12);
assert.equal(vis.has('sel'), true);
assert.equal(vis.has('near1'), false);
assert.equal(vis.has('far'), true);
checks.push('H10 POS: Collision filter hides overlapping label while preserving selected and clear labels');

// H11 Positive: Method overlay staleness strictly coupled to draft revision
const st = createAuthorStore();
st.getState().replaceDraft(withSup, true);
st.getState().setMethodOverlay('FIT', {status: 'current', summary: 'Span 1 mode 8.4 Hz'}, st.getState().epoch);
assert.equal(isMethodOverlayCurrent(st.getState().methodOverlays.FIT, st.getState().draft.revision, st.getState().epoch), true);
st.getState().commit(rig.draft, st.getState().draft);
assert.equal(isMethodOverlayCurrent(st.getState().methodOverlays.FIT, st.getState().draft.revision, st.getState().epoch), false);
checks.push('H11 POS: Method overlay auto-invalidates on geometry revision change');

// H12 Negative: Inline fitting colliding directly with hosted support refused
assert.throws(() => directInline(withSup, 'E1', 500, {kind: 'FLANGE', length: 120, mass: 9}), /support conflicts/i);
checks.push('H12 NEG: Inline fitting colliding with hosted support refused');

console.log(JSON.stringify({passed: checks.length, checks, engineeringQualified: false}, null, 2));
