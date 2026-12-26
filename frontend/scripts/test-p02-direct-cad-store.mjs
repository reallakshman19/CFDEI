import assert from 'node:assert/strict';
import {blankAuthorDraft, validateAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {
  directProfile, directRoute, directSupport, directInline,
  directReversePipe, directSplitPipe, directReplaceComponent, directDeleteObject,
  emptyDirectDefaults,
} from '../src/engineering/uxml/directAuthoring.ts';
import {
  createAuthorStore, isMethodOverlayCurrent,
} from '../src/engineering/uxml/directAuthoringStore.ts';
import {interpolate} from '../src/engineering/uxml/model.ts';

const checks = [];

// 1. D01/D04/D11: Single store, no-op commit guard, revision-bound overlays, line default reset
const store = createAuthorStore();
store.getState().setDefaults({profileId: 'P1', rating: '300', line: ''});
assert.equal(store.getState().defaultSource, 'Project setup');
store.getState().setDefaults({line: 'L-100'});
assert.equal(store.getState().defaultSource, 'Project setup inherited');
assert.equal(store.getState().defaults.rating, '300');
store.getState().setDefaults({rating: '600'});
assert.equal(store.getState().defaultSource, 'Line preference / override');
assert.equal(store.getState().defaults.rating, '600');
store.getState().resetLineDefaults('L-100');
assert.equal(store.getState().defaults.rating, '300');
assert.equal(store.getState().defaultSource, 'Project setup inherited');
checks.push('Project -> Line override -> Reset inheritance verified');

let d = {...blankAuthorDraft(), name: 'P02 CAD Store Verification', basis: 'Synthetic direct CAD fixture'};
d = directProfile(d, {nps: '4', schedule: 'STD', od: 114.3, wall: 6.02, bore: 100, rating: '300', facing: 'RF', description: '4in carbon synthetic'}).draft;
d = directProfile(d, {nps: '2', schedule: 'STD', od: 60.3, wall: 3.91, bore: 50, rating: '300', facing: 'RF', description: '2in branch synthetic'}).draft;
const defs = {...emptyDirectDefaults(), line: 'L-100', profileId: 'P1', elbowRadius: '152.4', supportPreset: 'REST'};
d = directRoute(d, defs, [{x: 0, y: 0, z: 0}, {x: 2000, y: 0, z: 0}]);

store.getState().replaceDraft(d, true);
const revAfterLoad = store.getState().draft.revision;
const epochAfterLoad = store.getState().epoch;
store.getState().setActiveMethod('AIV');
store.getState().setMethodOverlay('AIV', {
  status: 'current',
  summary: 'Mock screen overlay bound to exact revision',
  edgeStatus: {E1: {label: 'LOF 0.42', severity: 'caution'}},
}, store.getState().epoch);
assert.equal(isMethodOverlayCurrent(store.getState().methodOverlays.AIV, store.getState().draft.revision, store.getState().epoch), true);

// No-op commit with identical structural content must NOT advance revision or epoch or stale overlays
const clonedNoOp = structuredClone(store.getState().draft);
store.getState().commit(clonedNoOp, store.getState().draft);
assert.equal(store.getState().draft.revision, revAfterLoad);
assert.equal(store.getState().epoch, epochAfterLoad);
assert.equal(isMethodOverlayCurrent(store.getState().methodOverlays.AIV, store.getState().draft.revision, store.getState().epoch), true);
checks.push('No-op store commit guard preserves revision, epoch, history, and current overlays');

// 2. D03: FROM/TO reversal preserves exact world coordinates for hosted support + OLET outlet
let dHost = directSupport(store.getState().draft, 'E1', 600, 'REST+GUIDE', {...defs, supportFriction: '0.25', restDirection: 'Z', restUnilateral: true}).draft;
const olet = directInline(dHost, 'E1', 1350, {kind: 'OLET', length: 120, mass: 3.5, secondaryProfileId: 'P2', branchAxis: 'Z+'});
dHost = olet.draft;
const beforePipe = dHost.components.find(c => c.id === 'E1');
assert.ok(beforePipe);
const beforeSupPt = interpolate(
  dHost.nodes.find(n => n.id === beforePipe.from),
  dHost.nodes.find(n => n.id === beforePipe.to),
  dHost.supports[0].stationMm,
);
const beforeOletComp = dHost.components.find(c => c.id === olet.id);
const beforeOletPt = interpolate(
  dHost.nodes.find(n => n.id === beforePipe.from),
  dHost.nodes.find(n => n.id === beforePipe.to),
  beforeOletComp.hostStationMm,
);
const reversed = directReversePipe(dHost, 'E1');
const afterPipe = reversed.components.find(c => c.id === 'E1');
assert.equal(afterPipe.from, beforePipe.to);
assert.equal(afterPipe.to, beforePipe.from);
const afterSupPt = interpolate(
  reversed.nodes.find(n => n.id === afterPipe.from),
  reversed.nodes.find(n => n.id === afterPipe.to),
  reversed.supports[0].stationMm,
);
const afterOletComp = reversed.components.find(c => c.id === olet.id);
const afterOletPt = interpolate(
  reversed.nodes.find(n => n.id === afterPipe.from),
  reversed.nodes.find(n => n.id === afterPipe.to),
  afterOletComp.hostStationMm,
);
assert.ok(Math.hypot(afterSupPt.x - beforeSupPt.x, afterSupPt.y - beforeSupPt.y, afterSupPt.z - beforeSupPt.z) < 1e-9);
assert.ok(Math.hypot(afterOletPt.x - beforeOletPt.x, afterOletPt.y - beforeOletPt.y, afterOletPt.z - beforeOletPt.z) < 1e-9);
assert.equal(reversed.supports[0].stationMm, 1400);
assert.equal(afterOletComp.hostStationMm, 650);
validateAuthorDraft(reversed, true);
checks.push('FROM/TO reversal preserves exact world coordinates of supports and hosted OLET outlets');

// Signed pipe-frame direction must refuse silent reversal
const signedD = directSupport(store.getState().draft, 'E1', 500, 'LINESTOP').draft;
for (const direction of ['AXIAL+', 'AXIAL-']) {
  const signedModified = {
    ...signedD,
    supports: signedD.supports.map(s => ({
      ...s,
      rows: s.rows.map(r => ({...r, unilateral: true, orientation: {frame: 'PIPE', direction}})),
    })),
  };
  validateAuthorDraft(signedModified, true);
  assert.throws(() => directReversePipe(signedModified, 'E1'), /Signed pipe-frame/);
}
checks.push('Valid signed pipe-frame directions refuse silent host reversal');

// 3. Pipe split transports upstream and downstream supports & outlets while refusing split directly on station
assert.throws(() => directSplitPipe(dHost, 'E1', 600), /Hosted support sits on split station/);
const split = directSplitPipe(dHost, 'E1', 1000);
const sUp = split.draft.supports.find(s => s.hostPipeId === 'E1');
const oletDown = split.draft.components.find(c => c.id === olet.id);
assert.equal(sUp?.stationMm, 600);
assert.equal(oletDown.hostPipeId, split.tailPipeId);
assert.equal(oletDown.hostStationMm, 350);
validateAuthorDraft(split.draft, true);
checks.push('Pipe split transports upstream/downstream supports and outlets cleanly at exact world stations');

// 4. Component replacement & deletion bounds + store commit/undo/redo + overlay invalidation
const inlineValve = directInline(store.getState().draft, 'E1', 1000, {kind: 'VALVE', length: 200, mass: 18});
const replaced = directReplaceComponent(inlineValve.draft, inlineValve.id, {kind: 'STRAINER', dryMassKg: 22});
assert.equal(replaced.components.find(c => c.id === inlineValve.id)?.kind, 'STRAINER');
assert.equal(replaced.components.find(c => c.id === inlineValve.id)?.dryMassKg, 22);
assert.throws(() => directDeleteObject(dHost, {kind: 'component', id: 'E1'}), /Remove hosted restraints/);
const delSup = directDeleteObject(dHost, {kind: 'support', id: dHost.supports[0].id});
assert.equal(delSup.supports.length, 0);

const snapBeforeCommit = store.getState().draft;
store.getState().commit(replaced, snapBeforeCommit);
assert.equal(isMethodOverlayCurrent(store.getState().methodOverlays.AIV, store.getState().draft.revision, store.getState().epoch), false);
store.getState().undo();
assert.equal(store.getState().draft, snapBeforeCommit);
store.getState().redo();
assert.equal(store.getState().draft, replaced);
checks.push('Inline component replacement, safe deletion bounds, store commit/undo/redo, and overlay staleness verified');


// History branches and equal-revision replacements must never revive stale results.
const branchStore = createAuthorStore();
const initial = branchStore.getState().draft;
branchStore.getState().commit({...initial, name: 'Branch A'}, initial);
const branchEpoch = branchStore.getState().epoch;
branchStore.getState().setMethodOverlay('FIT', {status: 'current', summary: 'First branch'}, branchEpoch);
const staleOverlay = branchStore.getState().methodOverlays.FIT;
const branchRevision = branchStore.getState().draft.revision;
branchStore.getState().undo();
const alternateBase = branchStore.getState().draft;
branchStore.getState().commit({...alternateBase, name: 'Branch B'}, alternateBase);
assert.equal(branchStore.getState().draft.revision, branchRevision);
assert.equal(isMethodOverlayCurrent(staleOverlay, branchRevision, branchStore.getState().epoch), false);
assert.equal(branchStore.getState().methodOverlays.FIT, undefined);
branchStore.getState().setMethodOverlay('FIT', {status: 'current', summary: 'Late result'}, branchEpoch);
assert.equal(branchStore.getState().methodOverlays.FIT, undefined);
const currentEpoch = branchStore.getState().epoch;
branchStore.getState().setMethodOverlay('FIT', {status: 'current', summary: 'Second branch'}, currentEpoch);
const preReplacement = branchStore.getState().methodOverlays.FIT;
branchStore.getState().replaceDraft({...branchStore.getState().draft, name: 'Equal revision import'});
assert.equal(isMethodOverlayCurrent(preReplacement, branchRevision, branchStore.getState().epoch), false);
assert.equal(branchStore.getState().methodOverlays.FIT, undefined);
branchStore.getState().undo();
branchStore.getState().redo();
assert.equal(branchStore.getState().draft.name, 'Equal revision import');
assert.equal(branchStore.getState().methodOverlays.FIT, undefined);
checks.push('Epoch invalidates overlays across branches, delayed results, equal-revision import and history traversal');

// Focus mode restores the exact dock arrangement rather than a hard-coded layout.
const dockStore = createAuthorStore();
dockStore.getState().setDockState({paletteOpen:true, paletteTab:'supports', inspectorOpen:false, tableOpen:true, tableHeightPx:300});
const initialDocks = {...dockStore.getState().docks};
dockStore.getState().toggleFocusMode(true);
assert.equal(dockStore.getState().docks.paletteOpen, false);
assert.equal(dockStore.getState().docks.tableOpen, false);
dockStore.getState().toggleFocusMode(true);
dockStore.getState().toggleFocusMode(false);
assert.deepEqual(dockStore.getState().docks, initialDocks);
checks.push('Focus mode restores previous palette, inspector, table, tab and size');

console.log(JSON.stringify({passed: checks.length, checks, engineeringQualified: false}, null, 2));
