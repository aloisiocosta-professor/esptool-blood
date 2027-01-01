/** Executes the real compiled Blood composition with deterministic synthetic effects.
 * Test package only; no physical API, firmware, or production FFI entry added.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const [path,casePath,baselinePath='evidence/port-004-multi-file/baseline.json']=process.argv.slice(2);
const bytes=readFileSync(path),cases=JSON.parse(readFileSync(casePath,'utf8'));
async function instantiate(){
 const {instance}=await WebAssembly.instantiate(bytes,{});
 const e=instance.exports;e.__wasm_call_ctors?.();
 return e;
}
const e=await instantiate();
assert.equal(typeof e.flash_multi_test_case,'function','executable compiled Blood composition export missing');
assert.equal(e.flash_multi_test_case(-1),-2,'unknown test case must fail closed');
assert.equal(e.flash_multi_test_case(21),-2,'unknown positive test case must fail closed');
const baseline=JSON.parse(readFileSync(baselinePath,'utf8'));
assert.equal(baseline.upstream,'a7d2f6ff48eafa1a51b13986d9ea4a975e565912');
assert.equal(baseline.cases.length,16);
const excluded={'array-invalid':'invalid JS input types outside resolved typed Blood boundary without effects','detect-fails':'failed external capacity detection outside resolved typed Blood boundary; zero capacity rejected by independent late-input test'};
assert.deepEqual(cases.slice(0,14),baseline.cases.filter(c=>!(c.id in excluded)).map(c=>'actual multi-file '+c.id));
assert.equal(cases.length,19);
const zeroEffect=['size-exceeds','size-padding-crosses','overlap'];
const projected=baseline.cases.filter(c=>!(c.id in excluded)&&!zeroEffect.includes(c.id)).flatMap(c=>c.events.filter(e=>e.type!=='mock-detect'));
const original=baseline.cases.flatMap(c=>c.events);
assert.equal(original.length,233);
assert.equal(original.filter(x=>x.type==='write').length,57);
assert.equal(projected.length,207);
assert.equal(projected.filter(x=>x.type==='write').length,51);
for(const [index,name] of cases.entries()){
 assert.equal(e.flash_multi_test_case(index),0,name);
 console.log('PASS',index,name);
}
// Run a second round in reverse order on the same instance. This detects stale
// fixture/provider state leaking across calls without relying on one invocation.
for(let index=cases.length-1;index>=0;index--)assert.equal(e.flash_multi_test_case(index),0,cases[index]+' repeat');
for(const [index,name] of [[19,'wrong expected command byte'],[20,'unconsumed expected event']]){
 const isolated=await instantiate();
 assert.throws(()=>isolated.flash_multi_test_case(index),WebAssembly.RuntimeError,name);
 console.log('EXPECTED TRAP',index,name);
}
console.log(JSON.stringify({cases:cases.length,repeatCases:cases.length,originalCases:16,executedOriginalCases:14,excluded,originalEvents:original.length,originalWrites:57,comparedProjectedEvents:projected.length,comparedProjectedWrites:51,zeroEffect,negativeControls:2,wasmSha256:createHash('sha256').update(bytes).digest('hex'),scope:'compiled Blood composition with fake effects; not device or production FFI'},null,2));
