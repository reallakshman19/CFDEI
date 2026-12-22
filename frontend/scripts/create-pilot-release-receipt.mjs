// Run after the complete desktop gate, never a deploy or merge command.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFile,readdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
const BASE="95bd02b507a274ffb7000c064fa53892f54fc3af",P4="4b0c8aa6430e381c54a592b85a7e6b7bd33dd4b7";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const sha=git("rev-parse","HEAD"),tree=git("rev-parse","HEAD^{tree}");
assert.match(sha,/^[0-9a-f]{40}$/);if(process.env.GITHUB_SHA)assert.equal(sha,process.env.GITHUB_SHA);
assert.equal(git("status","--porcelain","--untracked-files=no"),"");
assert.equal(git("rev-parse","origin/main"),BASE);git("merge-base","--is-ancestor",P4,"HEAD");git("-C","..","diff","--exit-code",BASE,"HEAD","--","backend",".github/workflows/deploy.yml",":(exclude)backend/scripts/run_prototype_browser.py",":(exclude)backend/scripts/run_p5_live_browser.py");
const evidence=path.join(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","p5-pilot"),digest=b=>createHash("sha256").update(b).digest("hex");
const readJson=async(p)=>JSON.parse(await readFile(p,"utf8"));
const lastJson=async(p)=>JSON.parse((await readFile(p,"utf8")).trim().split("\n").at(-1));
const verifyTree=async(root,entries)=>{
 const list=async(dir,prefix="")=>{const found=[];for(const e of await readdir(dir,{withFileTypes:true})){assert.ok(!e.isSymbolicLink(),"No symlinks in release bundle");const rel=prefix+e.name;if(e.isDirectory())found.push(...await list(path.join(dir,e.name),rel+"/"));else{assert.ok(e.isFile());found.push(rel);}}return found.sort();};
 const all=await list(root),result={};for(const name of all){const bytes=await readFile(path.join(root,name));result[name]={sha256:digest(bytes),bytes:bytes.length};}
 for(const [name,hash] of Object.entries(entries)){assert.ok(!name.startsWith("/")&&!name.split("/").includes(".."));assert.equal(result[name]?.sha256,hash,name);}
 return {entries:result,totalBytes:Object.values(result).reduce((a,b)=>a+b.bytes,0)};
};
const manifest=await readJson("dist/cfdei-offline-build.json");assert.equal(manifest.base,"/CFDEI/");assert.ok(Object.keys(manifest.entries).some(x=>/^assets\/modalWorker-.*\.js$/.test(x)));assert.ok(Object.keys(manifest.entries).some(x=>/^assets\/worker-.*\.js$/.test(x)));
const staticBundle=await verifyTree("dist",manifest.entries);
assert.deepEqual(Object.keys(staticBundle.entries).filter(x=>!Object.hasOwn(manifest.entries,x)),["cfdei-offline-build.json","cfdei-sw.js"]);
const rollback=await readJson("rollback-pages/cfdei-rollback-receipt.json");assert.equal(rollback.baseline,BASE);assert.equal(rollback.action,"retire-cfdei-offline-worker");
const rollbackBundle=await verifyTree("rollback-pages",rollback.entries);assert.deepEqual(Object.keys(rollbackBundle.entries).filter(x=>!Object.hasOwn(rollback.entries,x)),["cfdei-rollback-receipt.json"]);
const pilot=await readJson(path.join(evidence,"pilot-replay.json")),profile=await readJson(path.join(evidence,"persistent-profile.json")),numeric=await readJson(path.join(evidence,"ei-mechanism-numeric-results.json")),modal=await lastJson(path.join(evidence,"pipe-modal-numerics.log")),modalBrowser=await lastJson(path.join(evidence,"pipe-modal-browser.log"));
const review=await readJson(path.join(path.dirname(evidence),"review-desktop","review-desktop.json"));
assert.equal(review.desktop,"1440x900");assert.equal(review.baseline.samples.length,5);assert.equal(review.candidate.samples.length,5);assert.ok(review.candidate.initialJsBytes<500000);assert.equal(review.mockOnly.staticApiRequests,0);assert.equal(review.mockOnly.authPosts,1);assert.equal(review.mockOnly.launchPosts,1);assert.equal(review.mockOnly.exportCalls,1);assert.equal(review.mockOnly.nativeLiveRuns,0);assert.equal(review.mockOnly.lazyNativeChart,true);assert.deepEqual(review.pageErrors,[]);
assert.equal(modalBrowser.realSecondaryRowGapMm,3);assert.equal(modalBrowser.shortSpanWarningBeforeSolve,true);
assert.equal(pilot.steps.length,11);assert.equal(pilot.benchmarks.length,7);assert.equal(pilot.primaryDestinations,5);assert.equal(pilot.screeningViews,10);assert.equal(pilot.localViews,11);assert.equal(pilot.nativeDrafts.length,4);assert.equal(pilot.apiRequests,0);assert.equal(pilot.pageErrors,0);
assert.equal(numeric.fixtures,54);assert.equal(numeric.boundaryChecks,9);assert.equal(modal.passedGroups,6);assert.equal(modalBrowser.apiRequests,0);assert.equal(profile.manifestStartUrlReopenedOffline,true);assert.deepEqual(profile.installabilityErrors,[]);
for(const f of [...pilot.exports,pilot.syntheticFixture]){const bytes=await readFile(path.join(evidence,f.name));assert.equal(bytes.length,f.bytes);assert.equal(digest(bytes),f.sha256,f.name);}
const receipt={schema:"CFDEI-P5-pilot-release/1",candidateCommit:sha,candidateTree:tree,baseP4:P4,unchangedMainAtVerification:BASE,scope:"/CFDEI/",desktop:"1440x900",hostedRunId:process.env.GITHUB_RUN_ID??null,hostedWorkflowRun:process.env.GITHUB_RUN_ID?"https://github.com/reallakshman19/CFDEI/actions/runs/"+process.env.GITHUB_RUN_ID:null,sourceFixture:{repo:"reallakshman19/3D_Converters",commit:"e9a4d6435b65b82a540c14cddf46aeeea669c25e",path:"tests/fixtures/uxml-cii/WT01_C2.uxml",sha256:"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c"},checks:{pilotSteps:pilot.steps.length,benchmarks:pilot.benchmarks.length,nativeDrafts:pilot.nativeDrafts.length,primaryDestinations:pilot.primaryDestinations,localViews:pilot.localViews,screeningViews:pilot.screeningViews,numericalFixtures:numeric.fixtures,boundaryChecks:numeric.boundaryChecks,modalGroups:modal.passedGroups,apiRequests:0,profile,modalBrowser,review},static:{version:manifest.version,...staticBundle},rollback:{baseline:BASE,...rollbackBundle},status:"verified-candidate-not-deployed",limitations:["Actual human operator usability and owner Windows shortcut/PC timings not verified.","Native solver runtime, Windows restart, real connected authentication or native mesh QA not performed.","Initial uncached offline load requires prior online setup; file:// and loopback outside scope.","STL native draft incomplete without connected uploaded volume and region mappings.","First pipe mode is bounded uniform straight one-plane explicit linear scenario; no nonlinear support, whole-plant response or code assessment."],releaseApproval:"Separate explicit owner approval required to merge to main and trigger public Pages deployment."};
await writeFile(path.join(evidence,"pilot-release-receipt.json"),JSON.stringify(receipt,null,2)+"\n");
console.log(JSON.stringify({candidateCommit:sha,tree,version:manifest.version,staticFiles:Object.keys(staticBundle.entries).length,staticBytes:staticBundle.totalBytes,rollbackFiles:Object.keys(rollbackBundle.entries).length,rollbackBytes:rollbackBundle.totalBytes,pilotSteps:pilot.steps.length,benchmarks:pilot.benchmarks.length,numerics:numeric.fixtures,boundaries:numeric.boundaryChecks,release:"not deployed"}));
