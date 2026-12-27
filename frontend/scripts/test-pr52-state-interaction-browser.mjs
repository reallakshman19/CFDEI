// PR52 regressions: actual browser interactions against a source-linked repository
// geometry fixture. Set CFDEI_AUTHOR_DRAFT to replay an authorized authored JSON.
// The default fixture is controlled test geometry, not a real-project benchmark.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const base = process.env.CFDEI_TEST_URL ?? 'http://127.0.0.1:8845/CFDEI/';
const output = resolve(process.env.CFDEI_BROWSER_EVIDENCE ?? 'browser-evidence/pr52-state');
const fixture = process.env.CFDEI_AUTHOR_DRAFT ?? fileURLToPath(new URL('../tests/fixtures/r23-source-linked/small-nonuniform-draft.json', import.meta.url));
const authored = JSON.parse(await readFile(fixture, 'utf8'));
assert.equal(authored.schema, 'CFDEI-piping-authoring/1');
assert.ok(authored.nodes.length && authored.supports.length, 'Fixture must contain a pipe and hosted support');
const selectedSupport = authored.supports.find(s => authored.components.some(c => c.id === s.hostPipeId && c.kind === 'PIPE'));
assert.ok(selectedSupport, 'Fixture must contain a support on a straight pipe');
const selectedHost = authored.components.find(c => c.id === selectedSupport.hostPipeId);
const moved = structuredClone(authored);
moved.name = authored.name + ' - translated replay';
moved.nodes = moved.nodes.map(n => ({...n, x:n.x+200000, y:n.y+200000, z:n.z+200000}));
await mkdir(output, {recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE, args:['--no-sandbox','--disable-dev-shm-usage']});
const context = await browser.newContext({viewport:{width:1440,height:900}, acceptDownloads:true, serviceWorkers:'block'});
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const checks = [];
try {
  await page.goto(base);
  await page.getByRole('button', {name:'Desktop model workspace', exact:true}).click();
  await page.getByRole('tab', {name:'FIT', exact:true}).click();
  await page.getByRole('button', {name:'Open FIT network modal editor', exact:true}).click();
  const fit = page.locator('[data-v15-fit]');
  await fit.getByRole('button', {name:'Draw new 3D piping model', exact:true}).click();
  const app = fit.getByRole('region', {name:'Blank 3D piping authoring workspace'});
  const button = name => app.getByRole('button', {name, exact:true});
  const svg = app.getByRole('group', {name:'Blank piping drawing canvas'});
  const host = app.getByRole('button', {name:`Drawn component ${selectedHost.id} PIPE`, exact:true});
  const support = app.getByRole('button', {name:`Drawn support ${selectedSupport.id}`, exact:true});
  const restore = async data => {
    await app.getByLabel('Restore authoring draft JSON', {exact:true}).setInputFiles({name:'draft.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data))});
    await host.waitFor();
    await page.waitForFunction(name => document.querySelector('input[aria-label="Authored model name"]')?.value===name, data.name);
  };
  const readDraft = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), button('Save authoring draft JSON').click()]);
    return JSON.parse(await readFile(await download.path(), 'utf8'));
  };
  const inView = async () => {
    await svg.scrollIntoViewIfNeeded();
    const bounds = await svg.boundingBox();
    const midpoint = await host.locator('polyline').first().evaluate(el => {
      const a=el.points.getItem(0), b=el.points.getItem(el.points.numberOfItems-1);
      const pt=new DOMPoint((a.x+b.x)/2,(a.y+b.y)/2).matrixTransform(el.getScreenCTM());
      return {x:pt.x,y:pt.y};
    });
    assert.ok(midpoint.x>=bounds.x && midpoint.x<=bounds.x+bounds.width && midpoint.y>=bounds.y && midpoint.y<=bounds.y+bounds.height,
      `Restored host is offscreen: ${JSON.stringify({midpoint,bounds})}`);
  };
  await restore(authored);
  assert.equal(await button('Master table').getAttribute('aria-pressed'), 'false', 'Import must not force open the master table');
  await restore(moved);
  assert.equal((await readDraft()).name, moved.name);
  await button('Undo authoring').click();
  assert.equal((await readDraft()).name, authored.name);
  await inView();
  await button('Redo authoring').click();
  assert.equal((await readDraft()).name, moved.name);
  await inView();
  checks.push('Import, undo and redo reframe two geographically separated models');

  await button('Palette').click();
  await button('Master table').click();
  const dockButtons=['Palette','Project setup','Master table'];
  const pressed = async () => Promise.all(dockButtons.map(name => button(name).getAttribute('aria-pressed')));
  const before = await pressed();
  assert.deepEqual(before, ['true','false','true']);
  await button('Focus drawing').click();
  assert.deepEqual(await pressed(), ['false','false','false']);
  await button('Restore authoring docks').click();
  assert.deepEqual(await pressed(), before);
  checks.push('Focus mode restores the actual prior dock arrangement');

  // Place a second support through the existing support hit-target, at a small
  // offset along its host. The graph confirms the actual host and added record.
  await button('Project setup').click();
  await app.getByRole('tab',{name:'Support',exact:true}).click();
  await app.getByLabel('Project default support', {exact:true}).selectOption('REST');
  await app.locator('.cfdei-cad-toolbar').getByRole('button', {name:'Project setup', exact:true}).click();
  await button('Place support').click();
  await svg.scrollIntoViewIfNeeded();
  const clickPoint = await support.locator('[data-hit-target]').evaluate((el, hostLabel) => {
    const rect=el.getBBox(), centre=new DOMPoint(rect.x+rect.width/2,rect.y+rect.height/2).matrixTransform(el.getScreenCTM());
    const owner=el.ownerSVGElement;
    const group=[...owner.querySelectorAll('[data-author-entity]')].find(g=>g.getAttribute('aria-label')===hostLabel);
    const line=group.querySelector('polyline'), first=line.points.getItem(0), last=line.points.getItem(line.points.numberOfItems-1), m=line.getScreenCTM();
    const a=new DOMPoint(first.x,first.y).matrixTransform(m), b=new DOMPoint(last.x,last.y).matrixTransform(m), len=Math.hypot(b.x-a.x,b.y-a.y);
    return {x:centre.x+6*(b.x-a.x)/len,y:centre.y+6*(b.y-a.y)/len};
  }, `Drawn component ${selectedHost.id} PIPE`);
  await page.mouse.click(clickPoint.x,clickPoint.y);
  const updated = await readDraft();
  assert.equal(updated.supports.length, authored.supports.length+1);
  const placed = updated.supports.find(s=>!authored.supports.some(old=>old.id===s.id));
  assert.equal(placed.hostPipeId, selectedHost.id);
  checks.push('Support hit-target forwards placement to the exact physical host');

  await button('Undo authoring').click();
  await button('Place fitting').click();
  await app.getByLabel('Fitting length mm', {exact:true}).fill('100');
  await app.getByLabel('Declared dry mass kg', {exact:true}).fill('5');
  await svg.scrollIntoViewIfNeeded();
  const center = await support.locator('[data-hit-target]').evaluate(el=>{
    const b=el.getBBox(), p=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};
  });
  await page.mouse.click(center.x,center.y);
  await app.getByRole('alert').filter({hasText:'Hosted support conflicts with drop'}).waitFor();
  checks.push('Fitting click over existing support reaches host collision validation');
  assert.deepEqual(errors, []);
  await page.screenshot({path:join(output,'pr52-state-interactions.png')});
  await writeFile(join(output,'pr52-state-interactions.json'),JSON.stringify({fixture,checks,errors},null,2));
  console.log(JSON.stringify({fixture,passed:checks.length,checks,errors},null,2));
} finally {
  await context.close();
  await browser.close();
}
