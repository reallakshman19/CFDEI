// B03 Synthetic 100 / 500 / 1,000-Node CAD Canvas & Spatial Verification
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const base = process.env.CFDEI_TEST_URL ?? 'http://127.0.0.1:8845/CFDEI/';
const out = resolve(process.env.CFDEI_BROWSER_EVIDENCE ?? 'D:/cfdei-tmp/evidence-p09');
await mkdir(out, {recursive: true});

const quantile = (arr, q) => {
  const s = [...arr].sort((a, b) => a - b);
  return s.length ? Number(s[Math.max(0, Math.min(s.length - 1, Math.ceil(q * s.length) - 1))].toFixed(2)) : 0;
};

function makeSyntheticDraft(nodeCount) {
  const nodes = [];
  const components = [];
  const supports = [];
  const cols = Math.ceil(Math.sqrt(nodeCount));
  for (let i = 0; i < nodeCount; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    nodes.push({id: `J${i + 1}`, x: col * 1000, y: row * 1000, z: 0});
  }
  const prof = {
    id: 'P1', geometryOnly: true, geometryUnknownOperating: true,
    description: 'Synthetic 4in stress profile', material: '', metalDensity: 0,
    nps: '4', schedule: '40', odMm: 114.3, wallMm: 6.02, nominalBoreMm: 102,
    temperatureC: 0, pressureKPa: 0, fluidDensity: 0, insulationMm: 0, insulationDensity: 0, corrosionMm: 0,
  };
  // Connect a single continuous snake/serpentine path (degree <= 2 at every joint, alternating XYZ orthogonal bends)
  const ordered = [];
  for (let i = 0; i < nodeCount; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const xCol = row % 2 === 0 ? col : (cols - 1 - col);
    ordered.push({id: `J${i + 1}`, x: xCol * 1000, y: row * 1000, z: 0});
  }
  nodes.splice(0, nodes.length, ...ordered);
  for (let i = 0; i < nodeCount - 1; i++) {
    const id = `E${i + 1}`;
    components.push({
      id, kind: 'PIPE', line: 'STRESS-L1', profileId: 'P1', secondaryProfileId: '',
      from: `J${i + 1}`, center: '', to: `J${i + 2}`, branch: '',
      radiusMm: null, angleDeg: null, dryMassKg: null, hostPipeId: '', hostStationMm: null,
      dimensions: {}, matingFace: '',
    });
    if ((i + 1) % 10 === 0) {
      supports.push({
        id: `S${supports.length + 1}`, hostPipeId: id, stationMm: 500,
        rows: [{kind: 'REST', unilateral: false, gapMm: null, stiffnessNPerMm: null, springRateNPerMm: null}],
      });
    }
  }
  return {
    schema: 'CFDEI-piping-authoring/1',
    name: `Stress-${nodeCount}`,
    basis: 'Synthetic B03 benchmark',
    revision: 1,
    nodes, profiles: [prof], components, supports,
  };
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, serviceWorkers: 'block'});
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
const report = {benchmarks: {}, errors};

try {
  await p.goto(base);
  await p.getByRole('button', {name: 'Desktop model workspace', exact: true}).click();
  await p.getByRole('tab', {name: 'FIT', exact: true}).click();
  await p.getByRole('button', {name: 'Open FIT network modal editor', exact: true}).click();
  await p.getByRole('button', {name: 'Draw new 3D piping model', exact: true}).click();
  const workbench = p.getByRole('region', {name: 'Blank 3D piping authoring workspace'});
  const svg = workbench.locator('svg[data-direct-canvas="true"]');
  await svg.waitFor();

  for (const count of [100, 500, 1000]) {
    const draft = makeSyntheticDraft(count);
    const tLoad0 = performance.now();
    await workbench.getByLabel('Restore authoring draft JSON', {exact: true}).setInputFiles({
      name: `stress-${count}.json`,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(draft)),
    });
    await p.waitForFunction(n => document.querySelector('[data-author-count]')?.textContent?.includes(`${n} authored joints`), count);
    const loadMs = Number((performance.now() - tLoad0).toFixed(1));
    await workbench.getByRole('button', {name: 'Collapse docks', exact: true}).click().catch(() => {});

    // 20 zoom + pan interactions
    const sbox = await svg.boundingBox();
    await p.mouse.move(sbox.x + sbox.width / 2, sbox.y + sbox.height / 2);
    const samples = [];
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now();
      await p.mouse.wheel(0, i % 2 === 0 ? -150 : 150);
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      samples.push(performance.now() - t0);
    }
    const labelCount = await svg.locator('[data-layer="labels"] text').count();
    const p50 = quantile(samples, 0.5), p95 = quantile(samples, 0.95);
    assert.ok(p95 <= 200, `${count}-node p95=${p95}ms > 200ms`);
    const renderMode = await svg.locator('[data-author-entity-wrap]').first().getAttribute('data-render-mode');
    assert.equal(renderMode, count - 1 > 400 ? 'simplified' : 'full');
    report.benchmarks[`nodes_${count}`] = {loadMs, p50Ms: p50, p95Ms: p95, renderedLabels: labelCount, renderMode};
    if (count === 1000) await p.screenshot({path: join(out, 'direct-1000-nodes.png')});
  }

  // Replay the 1,000-node authored model in the actual SpatialNetworkPanel.
  await workbench.getByRole('button', {name: 'Review / export', exact: true}).click();
  await workbench.getByRole('button', {name: 'Validate geometry-only export', exact: true}).click();
  await workbench.getByRole('button', {name: 'Open authored model for review', exact: true}).click({timeout: 60000});
  const fit = p.locator('[data-v15-fit]');
  await fit.getByRole('button', {name: 'Confirm modal replacement', exact: true}).click({timeout: 60000});
  await fit.getByRole('button', {name: 'Open full 3D source network', exact: true}).click({timeout: 60000});
  const spatial = fit.getByRole('region', {name: 'Full UXML spatial network graph'});
  const spSvg = spatial.locator('svg[data-spatial-canvas="true"]');
  await spSvg.waitFor({timeout: 60000});
  const renderedNodes = await spSvg.locator('[data-layer="nodes"] [data-spatial-entity]').count();
  assert.ok(renderedNodes >= 1000, `Spatial view rendered only ${renderedNodes} nodes`);
  const spBox = await spSvg.boundingBox();
  await p.mouse.move(spBox.x + spBox.width / 2, spBox.y + spBox.height / 2);
  const spatialSamples = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    await p.mouse.wheel(0, i % 2 === 0 ? -150 : 150);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    spatialSamples.push(performance.now() - t0);
  }
  const spatialP95 = quantile(spatialSamples, 0.95);
  assert.ok(spatialP95 <= 200, `1000-node spatial wheel p95=${spatialP95}ms > 200ms`);
  report.benchmarks.spatial_1000 = {renderedNodes, p50Ms: quantile(spatialSamples, 0.5), p95Ms: spatialP95};
  await p.screenshot({path: join(out, 'spatial-1000-nodes.png')});

  assert.deepEqual(errors, []);
  await writeFile(join(out, 'scale-benchmark.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
