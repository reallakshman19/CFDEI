// Comprehensive CAD Workbench Verification (G01-G12, D01-D12, B03-B04)
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readdir,stat,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const base = process.env.CFDEI_TEST_URL ?? 'http://127.0.0.1:8845/CFDEI/';
const out = resolve(process.env.CFDEI_BROWSER_EVIDENCE ?? 'D:/cfdei-tmp/evidence-p09');
await mkdir(out, {recursive: true});

// Verify initial JS bundle size strictly < 500,000 bytes (B04)
const assetFiles = await readdir(resolve('dist/assets'));
const indexJsName = assetFiles.find(f => /^index-.*\.js$/.test(f));
assert.ok(indexJsName, 'Missing dist/assets/index-*.js bundle');
const indexJsBytes = (await stat(resolve('dist/assets', indexJsName))).size;
assert.ok(indexJsBytes < 500_000, `Initial bundle ${indexJsName} is ${indexJsBytes} bytes >= 500000`);

const viewports = [
  {width: 1762, height: 900},
  {width: 1440, height: 900},
  {width: 1366, height: 768},
  {width: 1280, height: 800},
  {width: 1024, height: 768},
  {width: 960, height: 650},
];

const quantile = (arr, q) => {
  const s = [...arr].sort((a, b) => a - b);
  if (!s.length) return 0;
  const idx = Math.min(s.length - 1, Math.ceil(q * s.length) - 1);
  return Number(s[Math.max(0, idx)].toFixed(2));
};

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const report = {
  indexJsName,
  indexJsBytes,
  coldStartsMs: [],
  modalDemandLoading: null,
  viewportOccupancies: [],
  zoomInvariance: [],
  focusChecks: [],
  directChecks: [],
  benchmarksMs: {},
  errors: [],
  external: [],
};

try {
  // 1. B04: 5 Cold Starts + Zero external requests + Zero console/page errors
  for (let i = 0; i < 5; i++) {
    const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, serviceWorkers: 'block'});
    const p = await ctx.newPage();
    p.on('pageerror', e => report.errors.push(e.message));
    await ctx.route('**/*', r => {
      const u = new URL(r.request().url());
      return u.origin === new URL(base).origin && u.pathname.startsWith('/CFDEI/') && !u.pathname.includes('/api/')
        ? r.continue()
        : (report.external.push(u.href), r.abort());
    });
    const t0 = performance.now();
    await p.goto(base, {waitUntil: 'domcontentloaded'});
    await p.getByRole('button', {name: 'Desktop model workspace', exact: true}).waitFor();
    report.coldStartsMs.push(Number((performance.now() - t0).toFixed(1)));
    await ctx.close();
  }

  // The modal solver is optional: cold FIT must not fetch its UI, but opening
  // it must render the same editable fields and retain them on collapse.
  {
    const ctx = await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
    const p = await ctx.newPage();
    const modalRequests=[];
    p.on('request',r=>{if(/\/FitModalPanel-[^/]+\.js$/.test(new URL(r.url()).pathname))modalRequests.push(r.url());});
    p.on('pageerror',e=>report.errors.push(e.message));
    await ctx.route('**/*',r=>{
      const u=new URL(r.request().url());
      return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')
        ?r.continue():(report.external.push(u.href),r.abort());
    });
    await p.goto(base);
    const section=p.locator('details[aria-label="FIT pipe-span modal solver"]');
    await section.waitFor();
    await p.getByRole('button',{name:'Calculate locally',exact:true}).waitFor();
    assert.equal(modalRequests.length,0,'Cold FIT must not fetch optional modal UI');
    const summary=section.locator(':scope > summary');
    await summary.click();
    const young=p.getByLabel('Modal Young modulus Pa',{exact:true});
    await young.waitFor();
    assert.equal(modalRequests.length,1,'Opening modal must load its own chunk exactly once');
    await young.fill('201000000000');
    await summary.click();
    await summary.click();
    assert.equal(await young.inputValue(),'201000000000','Collapse must preserve edited modal fields');
    assert.equal(modalRequests.length,1,'Reopen must not refetch optional modal UI');
    report.modalDemandLoading={coldRequests:0,afterOpen:1,reopenPreservesInput:true};
    await ctx.close();
  }

  // Main interactive context at 1440x900
  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, serviceWorkers: 'block', acceptDownloads: true});
  const p = await ctx.newPage();
  p.on('pageerror', e => report.errors.push(e.message));
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    return u.origin === new URL(base).origin && u.pathname.startsWith('/CFDEI/') && !u.pathname.includes('/api/')
      ? r.continue()
      : (report.external.push(u.href), r.abort());
  });

  await p.goto(base);
  await p.getByRole('button', {name: 'Desktop model workspace', exact: true}).click();
  await p.getByRole('tab', {name: 'FIT', exact: true}).click();
  await p.getByRole('button', {name: 'Open FIT network modal editor', exact: true}).click();
  await p.getByRole('button', {name: 'Load synthetic two-span modal route', exact: true}).click();
  await p.getByRole('button', {name: 'Confirm modal replacement', exact: true}).click();

  // 2. FIT-modal: Zoom-tier invariance (0.5x, Fit, 2x, 4x, 8x) + Keyboard Focus Isolation
  const fitRoot = p.locator('[data-v15-graph-editor]');
  const fitSvg = fitRoot.locator('svg.v0-svg-canvas');
  await fitSvg.locator('[data-layer="attachments"] [data-network-entity]').first().waitFor();
  // Ensure inspector/explorer collapsed before occupancy check
  const hideInsp = fitRoot.getByRole('button', {name: 'Hide inspector', exact: true});
  if (await hideInsp.count()) await hideInsp.click();
  await p.screenshot({path: join(out, 'fit-after-fit.png')});

  const measureFitSvg = async () => fitSvg.evaluate(svg => {
    const att = svg.querySelector('[data-layer="attachments"] [data-network-entity]');
    const boundary = svg.querySelector('[data-layer="nodes"] [data-glyph-kind="NODE_BOUNDARY"]');
    const junction = svg.querySelector('[data-layer="nodes"] [data-glyph-kind="NODE_JUNCTION"]');
    const label = svg.querySelector('[data-layer="labels"] text');
    const edgeHit = svg.querySelector('[data-layer="edges"] line[stroke="transparent"]');
    const rectOf = el => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {w: Number(r.width.toFixed(2)), h: Number(r.height.toFixed(2))};
    };
    return {
      invScale: Number(svg.getAttribute('data-inv-scale')),
      attGlyph: rectOf(att?.querySelector('.cfdei-glyph-shape')),
      attHit: rectOf(att?.querySelector('[data-hit-target]')),
      attFocusBox: rectOf(att),
      boundaryGlyph: rectOf(boundary?.querySelector('.cfdei-glyph-shape')),
      junctionGlyph: rectOf(junction?.querySelector('.cfdei-glyph-shape')),
      junctionHit: rectOf(junction?.querySelector('[data-hit-target]')),
      labelFontCss: label ? parseFloat(getComputedStyle(label).fontSize) * (label.getScreenCTM()?.a ?? 1) : null,
      edgeVectorEffect: edgeHit?.getAttribute('vector-effect'),
    };
  });

  const fitBaseline = await measureFitSvg();
  assert.ok(fitBaseline.attGlyph && fitBaseline.attGlyph.w >= 15 && fitBaseline.attGlyph.w <= 24, `attGlyph ${JSON.stringify(fitBaseline.attGlyph)}`);
  assert.ok(fitBaseline.attHit && fitBaseline.attHit.w >= 24 && fitBaseline.attHit.w <= 32, `attHit ${JSON.stringify(fitBaseline.attHit)}`);
  assert.ok(fitBaseline.boundaryGlyph && fitBaseline.boundaryGlyph.w >= 15 && fitBaseline.boundaryGlyph.w <= 24, `boundaryGlyph ${JSON.stringify(fitBaseline.boundaryGlyph)}`);
  if (fitBaseline.junctionGlyph) {
    assert.ok(fitBaseline.junctionGlyph.w >= 6 && fitBaseline.junctionGlyph.w <= 12, `junctionGlyph ${JSON.stringify(fitBaseline.junctionGlyph)}`);
  }
  assert.equal(fitBaseline.edgeVectorEffect, 'non-scaling-stroke');
  report.zoomInvariance.push({scene: 'fit-modal', tier: 'Fit', ...fitBaseline});

  // Zoom in via wheel (~2x, 4x, 8x) and zoom out (~0.5x)
  const box = await fitSvg.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (const [tier, steps] of [['2x', -3], ['4x', -3], ['8x', -3]]) {
    for (let k = 0; k < Math.abs(steps); k++) await p.mouse.wheel(0, -240);
    await p.waitForTimeout(80);
    const m = await measureFitSvg();
    assert.ok(m.attGlyph.w >= 15 && m.attGlyph.w <= 24, `${tier} attGlyph=${m.attGlyph.w}`);
    assert.ok(m.attHit.w >= 24 && m.attHit.w <= 32, `${tier} attHit=${m.attHit.w}`);
    assert.ok(m.labelFontCss <= 15, `${tier} label bloated ${m.labelFontCss}`);
    report.zoomInvariance.push({scene: 'fit-modal', tier, ...m});
  }
  await p.screenshot({path: join(out, 'fit-after-zoomed-in.png')});
  await fitRoot.getByRole('button', {name: 'Fit graph', exact: true}).click();
  for (let k = 0; k < 3; k++) await p.mouse.wheel(0, 240);
  await p.waitForTimeout(80);
  const fitOut = await measureFitSvg();
  assert.ok(fitOut.attGlyph.w >= 15 && fitOut.attGlyph.w <= 24, `0.5x attGlyph=${fitOut.attGlyph.w}`);
  report.zoomInvariance.push({scene: 'fit-modal', tier: '0.5x', ...fitOut});
  await fitRoot.getByRole('button', {name: 'Fit graph', exact: true}).click();

  // Select & Keyboard Focus Isolation Check (G07: no white box enclosing labels, crisp focus ring)
  const firstAtt = fitSvg.locator('[data-layer="attachments"] [data-network-entity]').first();
  await firstAtt.focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Tab'); // establish keyboard focus modality
  await firstAtt.focus();
  await p.waitForTimeout(150);
  const focusMetrics = await fitSvg.evaluate(svg => {
    const a1 = svg.querySelector('[data-layer="attachments"] [data-network-entity]');
    const cs = getComputedStyle(a1);
    const br = a1.getBoundingClientRect();
    const selShape = a1.querySelector('.cfdei-glyph-shape').getBoundingClientRect();
    return {
      outlineStyle: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
      focusRingOpacity: Number(getComputedStyle(a1.querySelector('.cfdei-focus-ring')).opacity),
      focused: document.activeElement === a1,
      focusVisible: a1.matches(':focus-visible'),
      entityBbox: {w: Number(br.width.toFixed(2)), h: Number(br.height.toFixed(2))},
      selectedGlyphShape: {w: Number(selShape.width.toFixed(2)), h: Number(selShape.height.toFixed(2))},
    };
  });
  assert.equal(focusMetrics.focused, true, 'Attachment must receive keyboard focus');
  assert.equal(focusMetrics.focusVisible, true, 'Attachment must match :focus-visible');
  assert.equal(focusMetrics.outlineWidth, '0px');
  assert.equal(focusMetrics.focusRingOpacity, 1, 'Keyboard focus must show a visible replacement ring');
  assert.ok(focusMetrics.entityBbox.w <= 36 && focusMetrics.entityBbox.h <= 36, `Focus box too large: ${JSON.stringify(focusMetrics.entityBbox)}`);
  report.focusChecks.push({scene: 'fit-modal-A1', ...focusMetrics});
  await p.screenshot({path: join(out, 'fit-after-selected-focus.png')});

  // 3. Direct Authoring Workbench: Occupancy across 6 desktop viewports + Fullscreen + Direct CAD workflow
  const fitContainer = p.locator('[data-v15-fit]');
  await fitContainer.getByRole('button', {name: 'Draw new 3D piping model', exact: true}).click();
  const workbench = fitContainer.getByRole('region', {name: 'Blank 3D piping authoring workspace'});
  await workbench.waitFor();
  const directSvg = workbench.locator('svg[data-direct-canvas="true"]');
  await directSvg.waitFor();

  for (const vp of viewports) {
    await p.setViewportSize(vp);
    await directSvg.scrollIntoViewIfNeeded();
    await p.waitForTimeout(80);
    const metrics = await directSvg.evaluate((el, v) => {
      const r = el.getBoundingClientRect();
      const visW = Math.max(0, Math.min(v.width, r.right) - Math.max(0, r.left));
      const visH = Math.max(0, Math.min(v.height, r.bottom) - Math.max(0, r.top));
      return {
        w: Number(r.width.toFixed(1)),
        h: Number(r.height.toFixed(1)),
        top: Number(r.top.toFixed(1)),
        boxRatio: Number(((r.width * r.height) / (v.width * v.height)).toFixed(4)),
        visibleRatio: Number(((visW * visH) / (v.width * v.height)).toFixed(4)),
      };
    }, vp);
    assert.ok(metrics.visibleRatio > 0, `Viewport ${vp.width}x${vp.height}: canvas is not visible`);
    assert.ok(metrics.boxRatio >= 0.70, `Viewport ${vp.width}x${vp.height} box occupancy ${(metrics.boxRatio * 100).toFixed(1)}% < 70% (${metrics.w}x${metrics.h})`);
    report.viewportOccupancies.push({viewport: `${vp.width}x${vp.height}`, ...metrics});
    if (vp.width === 1440) await p.screenshot({path: join(out, 'direct-collapsed-1440.png')});
    if (vp.width === 960) await p.screenshot({path: join(out, 'direct-collapsed-960.png')});
  }
  await p.setViewportSize({width: 1440, height: 900});

  // Fullscreen / maximize check (>= 90% occupancy + Escape restore)
  await workbench.getByRole('button', {name: 'Full screen canvas', exact: true}).click();
  await p.waitForTimeout(100);
  const fullRect = await directSvg.boundingBox();
  const fullRatio = (fullRect.width * fullRect.height) / (1440 * 900);
  assert.ok(fullRatio >= 0.90, `Fullscreen ratio ${(fullRatio * 100).toFixed(1)}% < 90%`);
  report.viewportOccupancies.push({viewport: 'fullscreen-1440x900', ratio: Number(fullRatio.toFixed(4))});
  await p.screenshot({path: join(out, 'direct-fullscreen.png')});
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.fullscreenElement && !document.querySelector('.cfdei-cad-stage.cfdei-fullscreen-fallback'));
  await p.waitForFunction(() => document.querySelector('.cfdei-cad-stage .cfdei-fullscreen-button')?.getAttribute('aria-pressed') === 'false');

  // Fullscreen must expand and restore while each dock is open.
  for (const dock of ['Palette', 'Project setup', 'Master table']) {
    await workbench.locator('.cfdei-cad-toolbar').getByRole('button', {name: dock, exact: true}).click();
    await workbench.getByRole('button', {name: 'Full screen canvas', exact: true}).click();
    await p.waitForTimeout(100);
    const r = await directSvg.boundingBox();
    assert.ok(r.width * r.height / (1440 * 900) >= 0.90, `${dock}: fullscreen canvas too small`);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.fullscreenElement && !document.querySelector('.cfdei-cad-stage.cfdei-fullscreen-fallback'));
    await workbench.locator('.cfdei-cad-toolbar').getByRole('button', {name: dock, exact: true}).click();
  }

  // Full D02-D12 direct workflow inside redesigned workbench
  const lbl = n => workbench.getByLabel(n, {exact: true});
  const btn = n => workbench.getByRole('button', {name: n, exact: true});
  await btn('Project setup').click();
  await lbl('Active line name').fill('LINE-CAD');
  await lbl('Project NPS').fill('4');
  await lbl('Project OD mm').fill('114.3');
  await lbl('Project wall mm').fill('6.02');
  await lbl('Project bore mm').fill('102');
  await lbl('Profile dimension source').fill('Synthetic CAD check');
  await lbl('Project elbow radius mm').fill('152.4');
  await btn('Create and activate profile').click();
  await workbench.getByRole('tab',{name:'Support',exact:true}).click();
  await lbl('Project default support').selectOption('REST+GUIDE');

  await btn('Draw pipe').click();
  const xy = async (x, y) => directSvg.evaluate((el, pt) => {
    const q = new DOMPoint(pt.x, pt.y).matrixTransform(el.getScreenCTM());
    return {x: q.x, y: q.y};
  }, {x, y});
  const p1 = await xy(260, 280), p2 = await xy(640, 280);
  await p.mouse.move(p1.x, p1.y);
  await p.mouse.down();
  await p.mouse.move(p2.x, p2.y, {steps: 10});
  // Verify live route preview pill appeared during drag!
  const pillVisible = await workbench.locator('.cfdei-route-pill').isVisible();
  assert.equal(pillVisible, true, 'Live route length pill missing during drag');
  await p.mouse.up();
  await btn('Master table').click();
  await btn('Master row E1').waitFor();

  // Drag & drop support REST+GUIDE and VALVE onto pipe E1
  await btn('Place support').click();
  const e1Box = await workbench.getByRole('button', {name: 'Drawn component E1 PIPE', exact: true}).boundingBox();
  await btn('REST+GUIDE').dragTo(directSvg, {
    targetPosition: {x: e1Box.x + e1Box.width * 0.75 - (await directSvg.boundingBox()).x, y: e1Box.y + e1Box.height * 0.5 - (await directSvg.boundingBox()).y},
  });
  await btn('Master row S1').waitFor();

  await btn('Place fitting').click();
  await lbl('Fitting length mm').fill('250');
  await lbl('Declared dry mass kg').fill('14');
  const fitE1Box = await workbench.getByRole('button', {name: 'Drawn component E1 PIPE', exact: true}).boundingBox();
  const fitSvgBox = await directSvg.boundingBox();
  await btn('VALVE').dragTo(directSvg, {
    targetPosition: {x: fitE1Box.x + fitE1Box.width * 0.35 - fitSvgBox.x, y: fitE1Box.y + fitE1Box.height * 0.5 - fitSvgBox.y},
  });
  await btn('Master row F1').waitFor();

  // Verify glyph metrics in Direct SVG across Zoom + & keyboard focus
  await btn('Select').click();
  await btn('Zoom +').click();
  await btn('Zoom +').click();
  const directMetrics = await directSvg.evaluate(svg => {
    const sup = svg.querySelector('[aria-label="Drawn support S1"]');
    const badge = sup?.textContent;
    const supShape = sup?.querySelector('.cfdei-glyph-shape')?.getBoundingClientRect();
    const valve = svg.querySelector('[aria-label="Drawn component F1 VALVE"]');
    const valveGlyph = valve?.querySelector('.cfdei-glyph-shape')?.getBoundingClientRect();
    return {
      supBadge: badge,
      supW: supShape ? Number(supShape.width.toFixed(2)) : 0,
      valveW: valveGlyph ? Number(valveGlyph.width.toFixed(2)) : 0,
      invScale: Number(svg.getAttribute('data-inv-scale')),
    };
  });
  assert.match(directMetrics.supBadge, /\+2/);
  assert.ok(directMetrics.supW >= 15 && directMetrics.supW <= 24, `Direct support glyph width=${directMetrics.supW}`);
  assert.ok(directMetrics.valveW >= 15 && directMetrics.valveW <= 24, `Direct valve glyph width=${directMetrics.valveW}`);
  report.directChecks.push(directMetrics);
  await p.screenshot({path: join(out, 'direct-after-workbench.png')});

  // Verify Collapse docks restores >= 70% occupancy even after authoring!
  await btn('Collapse docks').click();
  await p.waitForTimeout(60);
  const collapsedRect = await directSvg.boundingBox();
  const collapsedRatio = (collapsedRect.width * collapsedRect.height) / (1440 * 900);
  assert.ok(collapsedRatio >= 0.70, `Collapsed-after-authoring ratio ${(collapsedRatio * 100).toFixed(1)}% < 70%`);
  report.viewportOccupancies.push({viewport: 'post-edit-collapsed-1440x900', ratio: Number(collapsedRatio.toFixed(4))});

  // 4. B03 Interactive Pan/Zoom/Select Latency Benchmark (20 iterations on FIT SVG)
  await btn('Return to FIT workspace').click();
  const measurePerf = async (name) => {
    const samples = [];
    const targetSvg = p.locator('[data-v15-graph-editor] svg.v0-svg-canvas');
    await targetSvg.waitFor();
    const sbox = await targetSvg.boundingBox();
    await p.mouse.move(sbox.x + sbox.width / 2, sbox.y + sbox.height / 2);
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now();
      await p.mouse.wheel(0, i % 2 === 0 ? -120 : 120);
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      samples.push(performance.now() - t0);
    }
    const p50 = quantile(samples, 0.5), p95 = quantile(samples, 0.95);
    assert.ok(p95 <= 200, `${name} p95=${p95}ms > 200ms`);
    report.benchmarksMs[name] = {samples: samples.length, p50, p95};
  };
  await measurePerf('fit_zoom_interaction');

  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.external, []);
  await writeFile(join(out, 'verify-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
