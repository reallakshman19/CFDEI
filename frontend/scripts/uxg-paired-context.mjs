import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const native=process.env.CFDEI_UXG_NATIVE_PAIRS==='1',percent=Number(process.env.CFDEI_UXG_PAIR_ZOOM??100);
if(![100,125,150].includes(percent)||!native&&percent!==100)throw Error('125/150 paired trials require actual Chromium native browser zoom');
export const launchPairedBrowser=()=>native?null:chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
export async function pairedContext(browser){
 if(!native){const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});return {ctx,page:await ctx.newPage(),applyZoom:async()=>({percent:100,actual:false,width:1440,height:900}),close:()=>ctx.close()}}
 const tmp=await mkdtemp(join(tmpdir(),'cfdei-uxg-pair-')),dir=join(tmp,'extension');await mkdir(dir);await writeFile(join(dir,'manifest.json'),JSON.stringify({manifest_version:3,name:'CFDEI paired native zoom',version:'1.0',permissions:['tabs'],background:{service_worker:'background.js'}}));await writeFile(join(dir,'background.js'),'chrome.runtime.onInstalled.addListener(()=>{});');let ctx;
 try{ctx=await chromium.launchPersistentContext(join(tmp,'profile'),{channel:'chromium',headless:true,viewport:null,acceptDownloads:true,args:['--no-sandbox','--disable-dev-shm-usage','--window-size=1440,987',`--disable-extensions-except=${dir}`,`--load-extension=${dir}`]});const ext=ctx.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))??await ctx.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:30000});const page=ctx.pages()[0]??await ctx.newPage();return {ctx,page,applyZoom:async(url)=>{const z=await ext.evaluate(async({u,v})=>{const t=(await chrome.tabs.query({})).find(x=>x.url?.startsWith(u));if(!t?.id)throw Error('No paired test tab');await chrome.tabs.setZoom(t.id,v);return chrome.tabs.getZoom(t.id)},{u:url,v:percent/100});assert.equal(z,percent/100);const expected={w:1440/(percent/100),h:900/(percent/100)};await page.waitForFunction(e=>Math.abs(innerWidth-e.w)<=1&&Math.abs(innerHeight-e.h)<=1,expected);const d=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));return {percent,actual:true,zoom:z,...d}},close:async()=>{await ctx.close();await rm(tmp,{recursive:true,force:true})}}}catch(e){await ctx?.close();await rm(tmp,{recursive:true,force:true});throw e}
}
