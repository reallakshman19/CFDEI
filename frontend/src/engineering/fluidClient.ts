import type {FluidState,FluidReceipt} from './fluidAdoption';
export function fluidClient(){
 const worker=new Worker(new URL('./fluidWorker.ts',import.meta.url),{type:'module'});
 let id=0,closed=false;
 const pending=new Map<number,{resolve:(r:FluidReceipt)=>void;reject:(e:Error)=>void}>();
 function close(reason='Property calculation cancelled'){if(closed)return;closed=true;worker.terminate();for(const p of pending.values())p.reject(Error(reason));pending.clear();}
 worker.onmessage=e=>{const p=pending.get(e.data.id);if(!p)return;pending.delete(e.data.id);if(e.data.error)p.reject(Error(e.data.error));else p.resolve(e.data.result);};
 worker.onerror=e=>close(e.message||'Local property worker failed');
 return {close,calculate:(state:FluidState)=>new Promise<FluidReceipt>((resolve,reject)=>{if(closed){reject(Error('Property worker closed'));return;}pending.set(++id,{resolve,reject});worker.postMessage({id,state});})};
}
