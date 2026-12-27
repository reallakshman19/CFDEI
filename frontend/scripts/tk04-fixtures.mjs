// Explicit geometric controls with independently known unit directions.
import {blankAuthorDraft,addAuthorSupportRow,authoredExport} from '../src/engineering/uxml/pipingAuthoring.ts';
import {directProfile,directRoute,emptyDirectDefaults} from '../src/engineering/uxml/directAuthoring.ts';
export function guideFixture(theta,{direction='LATERAL',reverse=false,kind='GUIDE',frame='PIPE',unilateral=false,vector}={}){
 const angle=theta*Math.PI/180,tip={x:1000*Math.sin(angle),y:0,z:1000*Math.cos(angle)},origin={x:0,y:0,z:0};
 let d={...blankAuthorDraft(),name:`TK04 ${kind} ${theta} ${direction}`,basis:'Exact synthetic geometric control; not operating engagement'};
 d=directProfile(d,{nps:'3',schedule:'manual',od:100,wall:5,bore:90,rating:'',facing:'',description:'Explicit 100x5 mm synthetic section'}).draft;
 d=directRoute(d,{...emptyDirectDefaults(),line:'G1',profileId:'P1'},reverse?[tip,origin]:[origin,tip]);
 d=addAuthorSupportRow(d,'S1','E1',500,{kind,gapMm:0,unilateral,stiffnessNPerMm:null,springRateNPerMm:null,orientation:{frame,direction,...(vector?{vector}:{})}});
 const exp=authoredExport(d,true);
 return {draft:d,source:exp.xml,geometry:exp.geometry,origin:reverse?tip:origin,tip:reverse?origin:tip};
}
