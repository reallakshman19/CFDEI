// Module URLs substituted by the self-contained lab. No network fetch paths.
import createCoolProp from 'VENDOR_MODULE_URL';
import {createEngine} from 'ENGINE_MODULE_URL';
let engine=null;
self.onmessage=async e=>{const m=e.data;try{
 if(m.kind==='init'){const start=performance.now();const cp=await createCoolProp({wasmBinary:new Uint8Array(m.wasm),locateFile:name=>{if(name!=='coolprop.wasm')throw Error('Unexpected vendor asset '+name);return name;}});engine=createEngine(cp,m.domain,m.reference,m.pin);self.postMessage({kind:'ready',id:m.id,provenance:engine.provenance,bootMs:performance.now()-start});return;}
 if(!engine)throw Error('Engine not initialized');if(m.kind==='suite'){const result=engine.suite((complete,total)=>self.postMessage({id:m.id,kind:'progress',complete,total}));self.postMessage({id:m.id,kind:'suite',result});}
 else if(m.kind==='calculate'){const start=performance.now(),result=engine.calculate(m.input);self.postMessage({id:m.id,kind:'calculate',result,elapsedMs:performance.now()-start});}else throw Error('Unknown qualification action');
}catch(e){self.postMessage({id:m.id,kind:'error',error:e instanceof Error?e.message:String(e)});}};
