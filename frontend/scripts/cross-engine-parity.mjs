// Test-only comparison for calculated floating-point records across JS engines.
// Exact structure, strings, booleans, warning order, nulls and integer values.
import assert from 'node:assert/strict';
export function assertCalculatedParity(actual,expected,path='result'){
 if(typeof expected==='number'){
  assert.equal(typeof actual,'number',path);
  if(Object.is(actual,expected))return;
  assert.ok(Number.isFinite(actual)&&Number.isFinite(expected)&&!Number.isSafeInteger(expected)&&
    Math.abs(actual-expected)<=16*Number.EPSILON*Math.max(Math.abs(actual),Math.abs(expected)),path+': calculated float parity ('+actual+' vs '+expected+')');
  return;
 }
 if(Array.isArray(expected)){assert.ok(Array.isArray(actual),path);assert.equal(actual.length,expected.length,path);expected.forEach((v,i)=>assertCalculatedParity(actual[i],v,path+'['+i+']'));return;}
 if(expected!==null&&typeof expected==='object'){assert.ok(actual!==null&&typeof actual==='object'&&!Array.isArray(actual),path);assert.deepEqual(Object.keys(actual).sort(),Object.keys(expected).sort(),path);for(const k of Object.keys(expected))assertCalculatedParity(actual[k],expected[k],path+'.'+k);return;}
 assert.deepEqual(actual,expected,path);
}
