// Isolated exact-writer batch path. The normal UXML picker and parser cap are unchanged.
import {decodeExactLargeBatchXml} from './largeAuthoring.ts';
import {LARGE_AUTHOR_MAX_UXML_BYTES} from '../uxml/largeAuthoringRecipe.ts';
import {normalizeGraph,UXML_PROFILE,rec} from '../uxml/model.ts';
import {solveSourcePlanarTree} from '../../workspace/sourcePlanarTreeReview.ts';
import type {ReviewedPlanarTree} from './sparseTreeFrame.ts';
export async function solveExactPlanarTreeFiles(source:File,assignment:File,accepted:boolean,includeModeShapes=false){
 if(accepted!==true)throw Error('Review synthetic exact source and complete engineering assignments first');
 if(!/\.uxml$/i.test(source.name)||source.size===0||source.size>LARGE_AUTHOR_MAX_UXML_BYTES)throw Error('Select an exact batch-writer UXML within isolated 64 MiB source envelope');
 if(!/\.json$/i.test(assignment.name)||assignment.size===0||assignment.size>16*1024*1024)throw Error('Select complete reviewed assignment JSON within 16 MiB');
 const review=JSON.parse(await assignment.text()) as ReviewedPlanarTree;
 if(review.schema!=='CFDEI-reviewed-source-planar-tree/1'||review.reviewed!==true||review.sourceRevision!==0||!Array.isArray(review.nodes)||!Array.isArray(review.members)||review.nodes.length>12000||review.members.length>11999)throw Error('Fresh exact source import requires complete versioned reviewed node/member assignments at revision zero');
 const bytes=await source.arrayBuffer(),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(digest!==review.sourceSha256)throw Error('Exact selected source UXML bytes do not match reviewed source SHA-256');
 // Parser is isolated exact line-oriented writer dialect; does not alter normal import.
 const raw=decodeExactLargeBatchXml(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(raw.adapter.schema!=='CFDEI-piping-authoring/1'||raw.components.some(c=>rec(c.rawAttributes)['CFDEI-AUTHORED']!==true))throw Error('Only exact authored synthetic batch-writer PIPE/TEE sources reviewed in this bounded diagnostic');
 const g=normalizeGraph(raw,{fileName:source.name,sha256:digest,sizeBytes:bytes.byteLength,profile:UXML_PROFILE,assumptions:[],unknownXml:[],synthetic:true},'reviewed-source-'+digest,0);
 return solveSourcePlanarTree(g,review,includeModeShapes===true);
}
