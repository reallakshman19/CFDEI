// Real owner UXML files stay local. Supply paths via WSW_UXML and WT01_RESOLVED_UXML.
const assert = require('node:assert/strict');
const {readFile, writeFile, mkdir} = require('node:fs/promises');
const {createHash} = require('node:crypto');
const {join, resolve} = require('node:path');
const {chromium} = require('playwright');
const base=process.env.CFDEI_TEST_URL || 'http://127.0.0.1:8845/CFDEI/';
const out=resolve(process.env.CFDEI_OWNER_EVIDENCE || 'browser-evidence/pr52-owner-dense');
const inputs=[['WSW-2',process.env.WSW_UXML],['WT01-resolved',process.env.WT01_RESOLVED_UXML]];
if(inputs.some(([,p])=>!p)) throw Error('Set WSW_UXML and WT01_RESOLVED_UXML to owner-provided local files');
const digest=b=>createHash('sha256').update(b).digest('hex');
const summary=[];
(async()=>{
 await mkdir(out,{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const [name,path] of inputs){
  const original=await readFile(path),hash=digest(original),ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),p=await ctx.newPage();
  const result={name,sha256:hash,sourceSize:original.length,checks:[],failures:[],pageErrors:[],unexpectedNetwork:[],zooms:[]};summary.push(result);
  p.on('pageerror',e=>result.pageErrors.push(e.message));
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(result.unexpectedNetwork.push(u.origin+u.pathname),r.abort())});
  try{
   await p.goto(base);await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await p.getByRole('tab',{name:'FIT',exact:true}).click();await p.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
   const fit=p.locator('[data-v15-fit]'),scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
   await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:name+'.uxml',mimeType:'application/xml',buffer:original});
   const confirm=fit.getByRole('button',{name:'Confirm modal replacement',exact:true});await confirm.click({timeout:30000});
   await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click({timeout:30000});
   const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'}),svg=spatial.locator('svg[data-spatial-canvas="true"]');await svg.waitFor();
   const byRole=(n)=>spatial.getByRole('button',{name:n,exact:true});
   async function save(label){const [d]=await Promise.all([p.waitForEvent('download'),byRole(label).click()]);return readFile(await d.path())}
   const before=await save('Export working topology evidence');const initial=JSON.parse(before);const nodeCount=initial.nodes.length,edgeCount=initial.edges.length,groupCount=initial.groups.length;
   result.topology={nodes:nodeCount,edges:edgeCount,groups:groupCount,issues:initial.issues.length,sourceLinks:initial.sourceLinks};
   const points=()=>svg.evaluate(el=>{
    const rect=el.getBoundingClientRect();return [...el.querySelectorAll('[data-layer="nodes"] > [data-spatial-entity]')].map(g=>{
     const circle=g.querySelector(':scope > circle.cfdei-glyph-shape');if(!circle)return null;const q=new DOMPoint(Number(circle.getAttribute('cx')),Number(circle.getAttribute('cy'))).matrixTransform(circle.getScreenCTM());
     const label=g.getAttribute('aria-label')||'',id=(label.match(/^Joint (\S+)/)||[])[1],glyph=g.querySelector('[data-glyph-kind]')?.getAttribute('data-glyph-kind')||'';
     const x=q.x,y=q.y,inWindow=x>=Math.max(0,rect.left)+4&&x<=Math.min(innerWidth,rect.right)-4&&y>=Math.max(0,rect.top)+4&&y<=Math.min(innerHeight,rect.bottom)-4;
     const target=inWindow?document.elementFromPoint(x,y)?.closest('[data-spatial-entity]'):null;const targetId=((target?.getAttribute('aria-label')||'').match(/^Joint (\S+)/)||[])[1];
     return {id,x,y,glyph,inWindow,targetId};
    }).filter(Boolean)
   });
   async function hasSelection(id){return svg.evaluate((el,wanted)=>[...el.querySelectorAll('[data-layer="nodes"] > [data-spatial-entity]')].some(g=>(g.getAttribute('aria-label')||'').match(/^Joint (\S+)/)?.[1]===wanted&&!!g.querySelector(':scope > .cfdei-selection-halo')),id)}
   async function focusNode(id){const all=svg.locator('[data-layer="nodes"] > [data-spatial-entity]');for(let i=0;i<await all.count();i++){const x=all.nth(i),label=await x.getAttribute('aria-label');if((label||'').match(/^Joint (\S+)/)?.[1]===id){await x.focus();await x.press('Enter');assert.ok(await hasSelection(id),`keyboard failed to select ${id}`);return}}throw Error('Node not found '+id)}
   async function clusters(z){
    const used=new Set(),records=[];await svg.scrollIntoViewIfNeeded();
    for(let attempt=0;attempt<100&&records.length<5;attempt++){
     const pts=await points(),byId=new Map(pts.map(x=>[x.id,x])),unseen=new Set(pts.map(x=>x.id)),groups=[];let chosen;
     while(unseen.size){const first=unseen.values().next().value;unseen.delete(first);const queue=[first],group=[];while(queue.length){const current=queue.pop(),a=byId.get(current);group.push(current);for(const id of [...unseen]){const b=byId.get(id);if(Math.hypot(a.x-b.x,a.y-b.y)<11.4){unseen.delete(id);queue.push(id)}}}if(group.length>1)groups.push(group)}
     for(const p0 of pts){if(!p0.inWindow||!p0.targetId)continue;const a=byId.get(p0.targetId),group=groups.find(g=>g.includes(p0.targetId));if(!a||!group||group.some(id=>used.has(id)))continue;const n=pts.find(q=>q.id!==a.id&&group.includes(q.id)&&Math.hypot(q.x-a.x,q.y-a.y)<11.4);if(n){chosen={a,n,click:p0,group};break}}
     if(!chosen)break;
     const {a,n,click,group}=chosen;await p.mouse.click(click.x,click.y);const menu=spatial.getByRole('menu',{name:'Spatial entity actions'});await menu.waitFor({timeout:3000});
     const target=menu.getByRole('menuitem',{name:'Select '+n.id,exact:true});await target.click({timeout:3000});assert.ok(await hasSelection(n.id),`pointer failed to select ${n.id}`);
     await focusNode(a.id);records.push({pointer:n.id,keyboard:a.id,gapPx:Number(Math.hypot(a.x-n.x,a.y-n.y).toFixed(3)),pointerGlyph:n.glyph,keyboardGlyph:a.glyph});group.forEach(id=>used.add(id));
    }
    assert.ok(records.length>=5,`${name} zoom ${z}: ${records.length}/5 selectable distinct pairs`);return records;
   }
   for(const [z,clicks] of [['fit',0],['zoom-out',2]]){if(clicks)for(let i=0;i<clicks;i++)await byRole('Zoom −').click();const pairs=await clusters(z);result.zooms.push({zoom:z,pairs});}
   result.checks.push('Five separate projected clusters at two zoom levels: pointer chooser and keyboard retain exact node identity');
   const allPoints=await points();result.glyphs={supportGlyphs:allPoints.filter(x=>x.glyph&&x.glyph!=='ELBOW').length,elbowGlyphs:allPoints.filter(x=>x.glyph==='ELBOW').length};
   for(const kind of ['support','elbow']){
    const candidates=(await points()).filter(x=>x.inWindow&&x.targetId&&(kind==='elbow'?x.glyph==='ELBOW':x.glyph&&x.glyph!=='ELBOW'));
    assert.ok(candidates.length,`${name}: no visible ${kind} glyph`);
    const target=candidates[0];await p.mouse.click(target.x,target.y);
    const menu=spatial.getByRole('menu',{name:'Spatial entity actions'});
    if(await menu.isVisible())await menu.getByRole('menuitem',{name:'Select '+target.id,exact:true}).click({timeout:3000});
    assert.ok(await hasSelection(target.id),`pointer failed ${kind} ${target.id}`);await focusNode(target.id);
    result.checks.push(`${kind} symbol selects exact joint by pointer and keyboard`);
   }
   const after=await save('Export working topology evidence');assert.deepEqual(after,before);result.checks.push('Working topology bytes unchanged by navigation and selection');
   const downloaded=await save('Download original UXML');assert.equal(digest(downloaded),hash);result.checks.push('Original UXML download retains SHA-256');
   assert.equal(digest(await readFile(path)),hash);result.checks.push('Local input bytes unchanged');
   assert.equal(result.pageErrors.length,0);result.checks.push('No page errors');assert.equal(result.unexpectedNetwork.length,0);result.checks.push('No unexpected external requests');
   await p.screenshot({path:join(out,name+'-dense.png')});
  }catch(e){result.failures.push(String(e));await p.screenshot({path:join(out,name+'-failure.png')}).catch(()=>{});}
  finally{await ctx.close();await writeFile(join(out,'owner-fixture-summary.json'),JSON.stringify(summary,null,2));}
 }
 await browser.close();console.log(JSON.stringify(summary,null,2));if(summary.some(x=>x.failures.length))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
