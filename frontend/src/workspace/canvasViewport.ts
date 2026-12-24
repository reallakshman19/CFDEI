// Pure presentation state. Never enters physical geometry or solver inputs.
import type {Point} from "./networkDocument.ts";
export type CanvasView={x:number;y:number;width:number;height:number};
export const DEFAULT_CANVAS_VIEW:CanvasView={x:0,y:0,width:760,height:360};
export function validateView(v:CanvasView):CanvasView{
 if(![v.x,v.y,v.width,v.height].every(Number.isFinite)||v.width<=0||v.height<=0)throw Error("Invalid canvas viewport");
 return {...v};
}
export function zoomCanvas(v:CanvasView,f:number):CanvasView{
 validateView(v);if(!Number.isFinite(f)||f<=0)throw Error("Invalid canvas zoom");
 const width=Math.max(80,Math.min(2e6,v.width*f)),height=width/v.width*v.height;
 return validateView({x:v.x+(v.width-width)/2,y:v.y+(v.height-height)/2,width,height});
}
export function panCanvas(v:CanvasView,dx:number,dy:number):CanvasView{
 return validateView({...v,x:v.x+dx,y:v.y+dy});
}
export function fitCanvasView(points:Point[]):CanvasView{
 if(!points.length)return {...DEFAULT_CANVAS_VIEW};
 if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw Error("Invalid layout point");
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),left=Math.min(...xs)-65,right=Math.max(...xs)+65,top=Math.min(...ys)-65,bottom=Math.max(...ys)+65;
 const width=Math.max(180,right-left,(bottom-top)*2),height=width/2;
 return validateView({x:(left+right-width)/2,y:(top+bottom-height)/2,width,height});
}
