import fs from 'node:fs';import path from 'node:path';import {dfgPlan,dfgSolve} from '../src/engineering/dfgFlow.ts';
// One run process per Re. Each case is checkpointed atomically; resume skips only exact completed cases.
const [out,mode='startup',reText='20',wall='BFL',nFilter='',dtFilter='']=process.argv.slice(2),re=Number(reText);
if(!out||![20,100].includes(re)||!['startup','settled'].includes(mode)||!['BFL','HALFWAY','BFL_REST_CORRECTION'].includes(wall))throw Error('usage: out startup|settled 20|100 BFL|HALFWAY|BFL_REST_CORRECTION');
fs.mkdirSync(out,{recursive:true});
const horizon=mode==='startup'?{duration_s:.5,sample_start_s:.3,sample_interval_s:.01}:re===20?{duration_s:25,sample_start_s:20,sample_interval_s:.01}:{duration_s:30,sample_start_s:25,sample_interval_s:.002};
const dtValues=re===20?[.002,.001,.0005]:[.0004,.0002,.0001];
for(const n of [10,20,30].filter(n=>!nFilter||n===Number(nFilter)))for(const dt of dtValues.filter(dt=>!dtFilter||dt===Number(dtFilter))){
 const input={re,resolution:n,uLattice:dt*(re*.001/.1)/(.1/n),...horizon,rho:1,nu:.001,diameter:.1,trt_magic:3/16};
 const plan=dfgPlan(input);if(Math.abs(plan.dt-dt)>1e-14)throw Error('mismatched physical step');
 const id=`${mode}-Re${re}-N${n}-dt${dt}-${wall}`,file=path.join(out,id+'.json'),progressFile=path.join(out,id+'.progress.json');
 if(fs.existsSync(file)){const old=JSON.parse(fs.readFileSync(file));if(JSON.stringify(old.input)!==JSON.stringify(input))throw Error('existing receipt inputs changed');continue;}
 const start=Date.now();let last=0;const onProgress=(completed,total)=>{if(completed===1||completed===total||Date.now()-last>30000){last=Date.now();fs.writeFileSync(progressFile,JSON.stringify({id,completed,total,elapsed_ms:last-start,updated:new Date().toISOString()}));}};
 let result;try{result=dfgSolve(input,onProgress,{wall});}catch(e){fs.writeFileSync(file+'.error',String(e));console.error(id,e);continue;}
 const receipt={id,input,plan,scope:mode==='startup'?'matched startup diagnostic NOT_PUBLISHED_BENCHMARK':'matched reference horizon, physical acceptance requires steady/periodic and all published intervals',wall,elapsed_s:(Date.now()-start)/1000,values:result.values,warnings:result.warnings,series:result.series};fs.writeFileSync(file+'.tmp',JSON.stringify(receipt,null,2));fs.renameSync(file+'.tmp',file);console.log(id,receipt.elapsed_s,result.values.drag_mean,result.values.lift_max,result.values.audit_mean_abs_storage_corrected_residual,result.values.audit_mean_abs_closure_relative);
}
