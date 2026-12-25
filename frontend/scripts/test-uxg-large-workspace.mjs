import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {readNetworkDocument,NETWORK_LIMITS} from '../src/workspace/networkDocument.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','uxg-large');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const c=await browser.newContext({viewport:{width:1440,height:900}}),p=await c.newPage(),errors=[],external=[],results=[];
p.on('pageerror',e=>errors.push(e.message));await c.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
const click=n=>p.getByRole('button',{name:n,exact:true}).click(),q=(s)=>p.locator(s);
function fixture(n){const k=n/5,nodes=Array.from({length:k},(_,i)=>({id:'N'+i,kind:'junction',label:'Synthetic node '+i,position:{x:50+(i%20)*45,y:50+Math.floor(i/20)*45}})),edges=Array.from({length:k*2},(_,i)=>({id:'E'+i,from:'N'+(i%k),to:'N'+((i+1+Math.floor(i/k))%k),label:'Synthetic reach '+i,lengthM:10})),attachments=edges.map((e,i)=>({id:'S'+i,hostEdgeId:e.id,stationM:5,kind:'support-reference',label:'Synthetic support '+i}));return readNetworkDocument({schema:'CFDEI-network-document/1',documentId:'SYNTH-PRESENTATION-'+n,engineeringRevision:0,presentationRevision:0,nodes,edges,attachments})}
try{
 await p.goto(base);await click('Desktop model workspace');await p.getByText('Case entry · benchmark, import and project controls',{exact:true}).click();await click('Open network / section draft');
 for(const n of [100,500,1000]){
  const raw=fixture(n);const root=q('[data-v0-editor]');await root.getByLabel('Import network JSON',{exact:true}).setInputFiles({name:'synthetic-'+n+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});await root.getByRole('button',{name:'Confirm replacement',exact:true}).click();await root.getByLabel('Graph label density',{exact:true}).selectOption('selected');await root.getByRole('button',{name:'Fit graph',exact:true}).click();assert.equal(await root.locator('[data-network-entity]').count(),n);
  await root.getByLabel('Model object type',{exact:true}).selectOption('node');
  await p.evaluate(()=>{window.uxgSamples=[];if(window.uxgMeasureInstalled)return;window.uxgMeasureInstalled=true;document.addEventListener('click',e=>{if(!e.isTrusted||!e.target.closest?.('.uxg-entity-list button'))return;const t=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.uxgSamples.push(performance.now()-t)))},{once:false})});
  for(let i=0;i<20;i++){const b=root.locator('.uxg-entity-list button').nth(i%2);await b.click();await p.waitForFunction(n=>document.querySelector('[data-v0-editor] [aria-label="Select graph object"]')?.value==='node:N'+n,i%2);await p.waitForTimeout(40);}
  const samples=(await p.evaluate(()=>window.uxgSamples)).slice(-20).sort((a,b)=>a-b);assert.equal(samples.length,20);
  assert.ok(samples[18]<=150,`Selection p95 ${samples[18]}ms exceeds 150ms for ${n} entities`);const rect=await root.locator('svg').boundingBox();results.push({entities:n,nodes:raw.nodes.length,edges:raw.edges.length,attachments:raw.attachments.length,selectionP50Ms:samples[9],selectionP95Ms:samples[18],within150ms:samples[18]<=150,canvas:rect});await p.screenshot({path:join(out,'graph-'+n+'.png')});
 }
 // Presentation bounds are unchanged; do not turn a 1000-entity canvas into a
 // claim that 1000 physical nodes or plant solver cases are permitted.
 const over=fixture(1000);over.nodes.push({id:'OVER',kind:'junction',label:'Over limit',position:{x:10,y:10}});await q('[data-v0-editor]').getByLabel('Import network JSON',{exact:true}).setInputFiles({name:'refuse.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(over))});await q('[data-v0-editor]').getByRole('alert').filter({hasText:'Nodes exceeds bounds'}).waitFor();assert.equal(await q('[data-v0-editor] [data-network-entity]').count(),1000);
 await p.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'Screening Register',exact:true}).click();const header='case_id,line_id,method,phase,fluid_property_source,od_m,wall_m,span_m,density_kg_m3,velocity_m_s\n',csv=header+Array.from({length:500},(_,i)=>`UXG-${i},L-${i},FIT,liquid,SYNTHETIC,0.1683,0.00711,10,1000,1.5`).join('\n');await p.getByLabel('Import plant CSV or XLSX',{exact:true}).setInputFiles({name:'presentation-500.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await q('[data-plant-row="UXG-0"]').waitFor();assert.equal(await q('[data-plant-index]').count(),50);for(let i=0;i<9;i++)await click('Next 50');assert.ok(await q('[data-plant-row="UXG-499"]').isVisible());assert.equal(await q('[data-plant-index]').count(),50);await p.screenshot({path:join(out,'plant-500.png')});
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const report={graphs:results,networkLimits:NETWORK_LIMITS,register:{rows:500,visiblePage:50,lastRow:'UXG-499',solverRun:false},external,pageErrors:errors,scope:'Synthetic viewport performance only; existing graph/plant limits unchanged'};
 await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await p.screenshot({path:join(out,"failure.png")}).catch(()=>{});await writeFile(join(out,"failure.json"),JSON.stringify({results,errors,external,error:String(e),body:await p.locator("body").innerText().catch(()=>"")},null,2));throw e}finally{await browser.close()}
