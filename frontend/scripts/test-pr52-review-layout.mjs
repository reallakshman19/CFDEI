// Real browser layout checks using a generated, explicitly non-plant source.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {authoredExport,validateAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {makeSyntheticDraft} from './pr52-scale-fixture.mjs';

const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const draft=makeSyntheticDraft(100);validateAuthorDraft(draft,true);
const bytes=Buffer.from(authoredExport(draft,true).xml),out=[];
const sizes=[[1762,900],[1440,900],[1366,768],[1280,800],[1024,768],[960,650]].filter(([w,h])=>!process.env.CFDEI_LAYOUT_SIZE||process.env.CFDEI_LAYOUT_SIZE===`${w}x${h}`);
const painted=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const measure=(p,selector)=>p.locator(selector).evaluate(e=>{
 const b=e.getBoundingClientRect(),strip=document.querySelector('.uxg-navigation-strip')?.getBoundingClientRect();
 const left=Math.max(0,b.left),right=Math.min(innerWidth,b.right),top=Math.max(strip?.bottom??0,b.top),bottom=Math.min(innerHeight,b.bottom);
 const x=Math.max(0,right-left),y=Math.max(0,bottom-top);
 const huds=Array.from(e.parentElement.querySelectorAll('.cfdei-cad-stage-hud-top,.cfdei-cad-stage-hud-right,.cfdei-spatial-float')).map(el=>el.getBoundingClientRect()).map(r=>({left:Math.max(left,r.left),right:Math.min(right,r.right),top:Math.max(top,r.top),bottom:Math.min(bottom,r.bottom)})).filter(r=>r.right>r.left&&r.bottom>r.top);
 // Rectangle union avoids subtracting overlapping HUDs twice.
 const cuts=[...new Set(huds.flatMap(r=>[r.left,r.right]))].sort((a,b)=>a-b);let occluded=0;
 for(let i=1;i<cuts.length;i++){const start=cuts[i-1],end=cuts[i],intervals=huds.filter(r=>r.left<end&&r.right>start).map(r=>[r.top,r.bottom]).sort((a,b)=>a[0]-b[0]);let lo=0,hi=0,length=0;for(const [a,z] of intervals){if(a>hi){length+=hi-lo;lo=a;hi=z}else hi=Math.max(hi,z)}occluded+=(end-start)*(length+hi-lo)}
 const rect=selector=>{const b=document.querySelector(selector)?.getBoundingClientRect();return b?{top:b.top,height:b.height}:null};
 return {x:b.x,y:b.y,width:b.width,height:b.height,visibleRatio:Math.round(x*y/(innerWidth*innerHeight)*1000)/10,unobstructedRatio:Math.round((x*y-occluded)/(innerWidth*innerHeight)*1000)/10,occludedPx:Math.round(occluded),scrollY,stripBottom:strip?.bottom??0,overflow:document.documentElement.scrollWidth-innerWidth,header:rect('.cfdei-cad-header'),spatialTitle:rect('.spatial-title'),spatialSummary:rect('.spatial-model-summary'),spatialStatus:rect('.spatial-connected, .spatial-gap-message'),spatialToolbar:rect('.spatial-toolbar'),spatialOverlays:rect('.spatial-overlays')};
});
try{for(const [width,height] of sizes){
 const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),p=await context.newPage();p.setDefaultTimeout(30000);
 try{
  await p.goto(base);await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await p.getByRole('tab',{name:'FIT',exact:true}).click();
  await p.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
  const fit=p.locator('[data-v15-fit]');
  await fit.getByRole('button',{name:'Draw new 3D piping model',exact:true}).click();
  const cad=p.getByRole('region',{name:'Blank 3D piping authoring workspace'});await cad.waitFor();await painted(p);
  const direct=await measure(p,'[data-direct-canvas]');assert.equal(direct.overflow,0,`${width} direct horizontal overflow`);assert.ok(direct.visibleRatio>0,`${width} direct canvas absent`);
  await cad.getByLabel('Authored model name').fill('VIEWPORT-FALSIFIER');
  // Reopen retained workspace after a user scroll; auto positioning must recur.
  await cad.getByRole('button',{name:'Return to FIT workspace',exact:true}).click();await p.evaluate(()=>window.scrollTo(0,0));
  await fit.getByRole('button',{name:'Draw new 3D piping model',exact:true}).click();await painted(p);
  const reopened=await measure(p,'[data-direct-canvas]');assert.ok(reopened.visibleRatio>0&&reopened.y<height,`${width} retained authoring view missing`);
  assert.equal(await cad.getByLabel('Authored model name').inputValue(),'VIEWPORT-FALSIFIER',`${width} retained draft was lost`);
  await cad.getByRole('button',{name:'Return to FIT workspace',exact:true}).click();
  const scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
  await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'generated-100.uxml',mimeType:'application/xml',buffer:bytes});
  await fit.getByRole('button',{name:'Confirm modal replacement',exact:true}).click();
  await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click();
  const spatial=p.getByRole('region',{name:'Full UXML spatial network graph'});await spatial.waitFor();await painted(p);
  const scene=await measure(p,'[data-spatial-canvas]');assert.equal(scene.overflow,0,`${width} spatial horizontal overflow`);assert.ok(scene.visibleRatio>0,`${width} spatial canvas absent`);
  assert.ok(await spatial.getByRole('status').count(),`${width} source status missing`);
  assert.ok(await spatial.getByRole('button',{name:'Download original UXML',exact:true}).isEnabled(),`${width} original download not available`);
  const focus=spatial.getByRole('button',{name:'Focus model from canvas',exact:true});
  if(await focus.getAttribute('aria-pressed')==='true')await spatial.getByRole('button',{name:'Show inspector',exact:true}).click();
  assert.ok(await spatial.getByLabel('Select spatial joint',{exact:true}).isVisible(),`${width} inspector unavailable`);
  await focus.click();await painted(p);
  const focused=await measure(p,'[data-spatial-canvas]');assert.ok(focused.visibleRatio>=scene.visibleRatio,`${width} focus reduced visible canvas`);
  out.push({size:`${width}x${height}`,direct,reopened,spatial:scene,focused});
 }finally{await context.close()}
}}finally{await browser.close()}
console.log(JSON.stringify({fixture:'Generated 100-joint non-plant stress draft',viewportAreaMetric:'viewport-clipped SVG area excluding sticky strip; unobstructedRatio additionally subtracts visible HUD union',results:out},null,2));
