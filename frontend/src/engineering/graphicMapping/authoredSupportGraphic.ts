// Use authored intent, never guess a sign from a family or a drawing.
import type {AuthorSupportRow} from '../uxml/pipingAuthoring.ts';
import type {GraphicSupportRow} from './cfdeiSupportGraphic.ts';
const axes={X:{x:1,y:0,z:0},Y:{x:0,y:1,z:0},Z:{x:0,y:0,z:1}};
export function authoredSupportGraphicRows(rows:readonly AuthorSupportRow[]):GraphicSupportRow[]{
 return rows.map(r=>{
  if(r.kind==='GUIDE'&&!r.orientation)return {...r,orientation:{frame:'PIPE',direction:'LATERAL'}};
  if(r.kind==='RESTRAINT'&&r.unilateral===false&&r.orientation?.frame==='GLOBAL'){
   const token=r.orientation.direction;
   const axis=token==='CUSTOM'?r.orientation.vector:axes[token as keyof typeof axes];
   if(axis&&[axis.x,axis.y,axis.z].every(Number.isFinite)&&Math.hypot(axis.x,axis.y,axis.z)>0)return {...r,explicitBilateralDirection:axis};
  }
  return r;
 });
}
