import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedAcoustic} from '../../src/engineering/r11Acoustic.ts';
const seed=JSON.parse(readFileSync(new URL('./inputs.json',import.meta.url),'utf8'));
const forced=()=>({...seed.common,...structuredClone(seed.forced_cases[1]),mode:'forced'});
const modal=()=>{const c=structuredClone(seed.modal_cases[3]);return {...seed.common,...c,mode:'modal',nodes:c.nodes.map(([id,kind])=>({id,kind}))};};
const cases=[
 ['No nonzero source',forced(),i=>{i.nodes[0].pressure=[0,0];},'INPUT_MISSING'],
 ['Conflicting source',forced(),i=>{i.nodes[0].QIn=[1,0];},'INVALID_INPUT'],
 ['Impedance on wrong boundary',forced(),i=>{i.nodes[0].impedance=[1,0];},'INVALID_INPUT'],
 ['Unterminated leaf',forced(),i=>{i.nodes[1].kind='junction';delete i.nodes[1].impedance;},'DOMAIN_INVALID'],
 ['Duplicate reach id',forced(),i=>{i.edges.push([...i.edges[0]]);},'INVALID_INPUT'],
 ['Truncated repeated eigenspace',modal(),i=>{i.positive_modes=2;},'DOMAIN_INVALID'],
 ['Unqualified transverse frequency scale',forced(),i=>{i.frequency_hz=1e10;},'DOMAIN_INVALID'],
];
for(const [label,i,change,expected] of cases){change(i);const r=reviewedAcoustic(i);assert.equal(r.status,expected,label);assert.equal(r.engineering_result,null,label);}
console.log(JSON.stringify({passed:cases.length,cases:cases.map(([label,,,expected])=>({label,expected})),engineeringQualified:false}));
