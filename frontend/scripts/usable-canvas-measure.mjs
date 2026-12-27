// Same 64×64 viewport-clipped DOM hit-grid gate, shared by layout and actual FIT UI tests.
export const painted=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
export const measure=svg=>svg.evaluate(el=>{
 const r=el.getBoundingClientRect(),l=Math.max(0,r.left),t=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom),w=Math.max(0,right-l),h=Math.max(0,bottom-t),N=64;
 let visible=0,blocked=0;
 const opaque=[...el.parentElement.querySelectorAll('.cfdei-cad-stage-hud-top,.cfdei-cad-stage-hud-right,.cfdei-spatial-float,.cfdei-route-pill,.cfdei-floating-form')].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
 if(w&&h)for(let row=0;row<N;row++)for(let col=0;col<N;col++){
  const x=l+(col+.5)*w/N,y=t+(row+.5)*h/N,hit=document.elementFromPoint(x,y);
  if(hit&&(hit===el||el.contains(hit))&&!opaque.some(b=>x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom))visible++;else blocked++;
 }
 const box=(sel)=>{const e=document.querySelector(sel),q=e?.getBoundingClientRect();return q?{x:q.x,y:q.y,w:q.width,h:q.height}:null};
 return {viewport:{width:innerWidth,height:innerHeight},svg:{x:r.x,y:r.y,width:r.width,height:r.height},clippedRatio:w*h/(innerWidth*innerHeight),usableRatio:w*h/(innerWidth*innerHeight)*(visible/Math.max(1,visible+blocked)),sampled:visible+blocked,obstructedSamples:blocked,overflow:document.documentElement.scrollWidth-innerWidth,scrollY,header:box('.cfdei-cad-header'),directControls:box('.authoring-controls'),spatialTitle:box('.spatial-title'),spatialSummary:box('.spatial-model-summary'),spatialStatus:box('.spatial-connected, .spatial-gap-message'),spatialToolbar:box('.spatial-toolbar'),spatialOverlays:box('.spatial-overlays'),navigation:box('.uxg-navigation-strip')};
});
