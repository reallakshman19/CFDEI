let active=0;
const listeners=new Set<()=>void>();
const notify=()=>listeners.forEach(listener=>listener());
export const anyBrowserRun=()=>active>0;
export function onBrowserRunsChange(listener:()=>void){
 listeners.add(listener);return ()=>{listeners.delete(listener);};
}
export function beginBrowserRun(){
 active++;notify();
 let released=false;
 return ()=>{
   if(released)return;
   released=true;active--;notify();
 };
}
