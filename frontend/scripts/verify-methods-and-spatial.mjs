// G12 & Method Overlay Browser Verification:
// SpatialNetworkPanel + FIT / FIP / TW / AIV / TRANS / CAV_FLASH / SBC shared SVG symbol checks
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const base = process.env.CFDEI_TEST_URL ?? 'http://127.0.0.1:8845/CFDEI/';
const out = resolve(process.env.CFDEI_BROWSER_EVIDENCE ?? 'D:/cfdei-tmp/evidence-p09');
await mkdir(out, {recursive: true});

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, serviceWorkers: 'block', acceptDownloads: true});
const p = await ctx.newPage();
const errors = [];
const external = [];
p.on('pageerror', e => errors.push(e.message));
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  return u.origin === new URL(base).origin && u.pathname.startsWith('/CFDEI/') && !u.pathname.includes('/api/')
    ? r.continue()
    : (external.push(u.href), r.abort());
});

const report = {spatial: null, methods: [], errors, external};

try {
  await p.goto(base);
  await p.getByRole('button', {name: 'Desktop model workspace', exact: true}).click();

  // 1. Author a minimal 3D model, export geometry-only UXML, adopt into review, and inspect SpatialNetworkPanel
  await p.getByRole('tab', {name: 'FIT', exact: true}).click();
  await p.getByRole('button', {name: 'Open FIT network modal editor', exact: true}).click();
  await p.getByRole('button', {name: 'Draw new 3D piping model', exact: true}).click();
  const workbench = p.getByRole('region', {name: 'Blank 3D piping authoring workspace'});
  const lbl = n => workbench.getByLabel(n, {exact: true});
  const btn = n => workbench.getByRole('button', {name: n, exact: true});

  await lbl('Authored model name').fill('Spatial-Glyph-Check');
  await lbl('Authored model basis').fill('Synthetic spatial verification');
  await btn('Project setup').click();
  await lbl('Active line name').fill('L1');
  await lbl('Project NPS').fill('4');
  await lbl('Project OD mm').fill('114.3');
  await lbl('Project wall mm').fill('6.02');
  await lbl('Project bore mm').fill('102');
  await lbl('Profile dimension source').fill('Synthetic check');
  await lbl('Project elbow radius mm').fill('152.4');
  await btn('Create and activate profile').click();
  await workbench.getByRole('tab',{name:'Support',exact:true}).click();
  await lbl('Project default support').selectOption('REST+GUIDE');

  await btn('Draw pipe').click();
  const directSvg = workbench.locator('svg[data-direct-canvas="true"]');
  const xy = async (x, y) => directSvg.evaluate((el, pt) => {
    const q = new DOMPoint(pt.x, pt.y).matrixTransform(el.getScreenCTM());
    return {x: q.x, y: q.y};
  }, {x, y});
  const a1 = await xy(260, 260), a2 = await xy(620, 260);
  await p.mouse.move(a1.x, a1.y);
  await p.mouse.down();
  await p.mouse.move(a2.x, a2.y, {steps: 8});
  await p.mouse.up();
  await btn('Master table').click();
  await btn('Master row E1').waitFor();

  await btn('Place support').click();
  const e1Box = await workbench.getByRole('button', {name: 'Drawn component E1 PIPE', exact: true}).boundingBox();
  await btn('REST+GUIDE').dragTo(directSvg, {
    targetPosition: {x: e1Box.x + e1Box.width * 0.5 - (await directSvg.boundingBox()).x, y: e1Box.y + e1Box.height * 0.5 - (await directSvg.boundingBox()).y},
  });
  await btn('Master row S1').waitFor();

  await btn('Review / export').click();
  await btn('Validate geometry-only export').click();
  await btn('Open authored model for review').click();
  const fitContainer = p.locator('[data-v15-fit]');
  await fitContainer.getByRole('button', {name: 'Confirm modal replacement', exact: true}).click();
  await fitContainer.getByRole('button', {name: 'Open full 3D source network', exact: true}).click();

  const spatial = fitContainer.getByRole('region', {name: 'Full UXML spatial network graph'});
  await spatial.waitFor();
  const spSvg = spatial.locator('svg[data-spatial-canvas="true"]');
  await spSvg.waitFor();

  const measureSpatial = async () => spSvg.evaluate(svg => {
    const glyphs = [...svg.querySelectorAll('[data-spatial-entity]')];
    const sup = glyphs.find(g => g.textContent?.includes('+2'));
    const terminal = glyphs.find(g => g.getAttribute('aria-label')?.includes('terminal'));
    const label = svg.querySelector('[data-layer="labels"] text');
    return {
      glyphCount: svg.querySelectorAll('.cfdei-screen-glyph').length,
      supRect: sup ? {
        w: Number((sup.querySelector('[data-glyph-kind] .cfdei-glyph-shape') || sup.querySelector('.cfdei-glyph-shape')).getBoundingClientRect().width.toFixed(2)),
        hitW: Number(sup.querySelector('[data-hit-target]').getBoundingClientRect().width.toFixed(2)),
        outlineWidth: getComputedStyle(sup).outlineWidth,
      } : null,
      termRect: terminal ? {
        w: Number(terminal.querySelector('.cfdei-glyph-shape').getBoundingClientRect().width.toFixed(2)),
        hitW: Number(terminal.querySelector('[data-hit-target]').getBoundingClientRect().width.toFixed(2)),
      } : null,
      hasTriad: !!svg.querySelector('.cfdei-axis-triad'),
      labelCount: svg.querySelectorAll('[data-layer="labels"] text').length,
      sampleLabelFontPx: label ? Number((parseFloat(getComputedStyle(label).fontSize) * (label.getScreenCTM()?.a ?? 1)).toFixed(2)) : null,
    };
  });

  const spFit = await measureSpatial();
  assert.ok(spFit.hasTriad, 'Spatial axis triad missing');
  assert.ok(spFit.termRect && spFit.termRect.w >= 6 && spFit.termRect.w <= 16, `Spatial terminal w=${spFit.termRect?.w}`);
  assert.ok(spFit.supRect && spFit.supRect.w >= 14 && spFit.supRect.w <= 24, `Spatial support w=${spFit.supRect?.w}`);
  assert.ok(spFit.supRect && spFit.supRect.hitW >= 24 && spFit.supRect.hitW <= 32, `Spatial support hitW=${spFit.supRect?.hitW}`);
  // An unfocused SVG element can report the browser's default outline width
  // even when its outline style is none. Test the active keyboard state instead.
  const focusedSupport = spSvg.locator('[data-spatial-entity]').filter({hasText: '+2'}).first();
  await p.keyboard.press('Tab');
  await focusedSupport.focus();
  await p.waitForTimeout(150);
  const focus = await focusedSupport.evaluate(el => ({
    active: document.activeElement === el,
    focusVisible: el.matches(':focus-visible'),
    outlineWidth: getComputedStyle(el).outlineWidth,
    ringOpacity: Number(getComputedStyle(el.querySelector(':scope > .cfdei-focus-ring')).opacity),
  }));
  assert.equal(focus.active, true);
  assert.equal(focus.focusVisible, true);
  assert.equal(focus.outlineWidth, '0px');
  assert.equal(focus.ringOpacity, 1, 'Spatial support keyboard ring must be visible');
  const xAxis = spSvg.getByRole('button', {name: 'X axis view', exact: true});
  await xAxis.focus();
  await xAxis.press('Enter');
  assert.equal(await spatial.getByRole('button', {name: 'Elevation XZ', exact: true}).getAttribute('aria-pressed'), 'true');
  await spSvg.getByRole('button', {name: 'Z axis view', exact: true}).click();
  assert.equal(await spatial.getByRole('button', {name: 'Plan XY', exact: true}).getAttribute('aria-pressed'), 'true');
  await spatial.getByRole('button', {name: 'Isometric XYZ', exact: true}).click();

  await spatial.getByRole('button', {name: 'Zoom +', exact: true}).click();
  await spatial.getByRole('button', {name: 'Zoom +', exact: true}).click();
  await spatial.getByRole('button', {name: 'Zoom +', exact: true}).click();
  const spZoomed = await measureSpatial();
  assert.ok(spZoomed.supRect.w >= 14 && spZoomed.supRect.w <= 24, `Zoomed spatial support w=${spZoomed.supRect.w}`);
  await p.screenshot({path: join(out, 'spatial-after-zoomed.png')});

  // Test Source repair floating popup inside Spatial view
  await spatial.getByRole('button', {name: 'Source repair', exact: true}).click();
  const spDialog = spatial.getByRole('dialog', {name: 'Source repair'});
  await spDialog.waitFor();
  await p.keyboard.press('Escape');
  await spDialog.waitFor({state: 'detached'});
  report.spatial = {fit: spFit, zoomed: spZoomed, popupEscClosed: true};

  await spatial.getByRole('button', {name: 'Return to straight-span editor', exact: true}).click();

  // 2. Method-switching check (AIV, FIP, SBC, TRANS, CAV_FLASH, TW, FIT)
  const tabsToCheck = [
    {tab: 'AIV', openBtn: 'Open flare network editor', rootSel: '[data-v2-graph-editor]'},
    {tab: 'FIP', openBtn: 'Open FIP acoustic network editor', rootSel: '[data-v5-graph-editor]'},
    {tab: 'SBC', openBtn: 'Open SBC topology editor', rootSel: '[data-v7-graph-editor]'},
    {tab: 'TRANS', openBtn: 'Open transient reach editor', rootSel: '[data-v8-graph-editor]'},
    {tab: 'CAV/FLASH', openBtn: 'Open cavitation device network', rootSel: '[data-v9-graph-editor]'},
    {tab: 'TW', openBtn: null, rootSel: null},
    {tab: 'FIT', openBtn: null, rootSel: '[data-v15-graph-editor]'},
  ];

  for (const cfg of tabsToCheck) {
    await p.getByRole('tab', {name: cfg.tab, exact: true}).click();
    if (cfg.openBtn) {
      await p.getByRole('button', {name: cfg.openBtn, exact: true}).click();
    }
    if (cfg.rootSel) {
      const ed = p.locator(cfg.rootSel);
      const svg = ed.locator('svg.v0-svg-canvas');
      await svg.waitFor();
      const info = await svg.evaluate(el => ({
        hasGrid: !!el.querySelector('rect'),
        entityCount: el.querySelectorAll('[data-network-entity]').length,
        glyphCount: el.querySelectorAll('.cfdei-screen-glyph').length,
      }));
      report.methods.push({tab: cfg.tab, ...info});
    } else {
      const vis = await p.getByRole('tabpanel').isVisible();
      assert.equal(vis, true);
      report.methods.push({tab: cfg.tab, panelVisible: vis});
    }
  }

  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.external, []);
  await writeFile(join(out, 'methods-spatial-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
