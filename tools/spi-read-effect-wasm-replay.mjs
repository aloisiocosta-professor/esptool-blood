/** Real compiled Blood register-effect replay, not only the pure planner projection. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const [wasmPath,casesPath,originalPath='evidence/port-003-flash-read/baseline.json',extraPath='evidence/port-003-spi-read/extra-baseline.json']=process.argv.slice(2);
const bytes=readFileSync(wasmPath),cases=JSON.parse(readFileSync(casesPath,'utf8'));
async function instantiate(){
 const {instance}=await WebAssembly.instantiate(bytes,{}),e=instance.exports;e.__wasm_call_ctors?.();return e;
}
const e=await instantiate();
assert.equal(typeof e.spi_test_effect_case,'function','compiled effectful SPI dispatch missing');
assert.equal(e.spi_test_effect_case(-1),-2);
assert.equal(e.spi_test_effect_case(105),-2);
const original=JSON.parse(readFileSync(originalPath,'utf8'));
const extra=JSON.parse(readFileSync(extraPath,'utf8'));
assert.equal(original.upstream,'a7d2f6ff48eafa1a51b13986d9ea4a975e565912');
assert.equal(extra.upstream,original.upstream);
assert.equal(original.spi.length,25);
assert.equal(extra.spi.length,45);
const traces=[...original.spi,...extra.spi],events=traces.flatMap(x=>x.events);
const corrections=traces.filter(c=>c.command===0x5a&&c.address===0).length;
assert.equal(events.length,1024);
assert.equal(events.filter(x=>x.op==='writeReg').length,549);
assert.equal(corrections,16);
assert.equal(cases.length,103);
assert.deepEqual(cases.slice(0,70),traces.map(c=>'SPI original '+c.id));
assert.deepEqual(cases.slice(70,83),Array.from({length:13},(_,i)=>'SPI mock fault event '+i));
assert.equal(cases.filter(c=>c.startsWith('SPI pure original size code group ')).length,16);
assert(cases.includes('SPI original busy-timeout'));
assert(cases.includes('SPI pure failure classification requires session recovery only after uncertain writes'));
assert(cases.includes('SPI preflight rejects unsafe/invalid request without any effects'));
assert.equal(cases[102],'SPI actual pre-read disconnected mock, no writes and typed result');
for(const [i,name] of cases.entries()){
 assert.equal(e.spi_test_effect_case(i),0,name);
 console.log('PASS',i,name);
}
for(let i=cases.length-1;i>=0;i--)assert.equal(e.spi_test_effect_case(i),0,cases[i]+' repeat');
for(const [i,name] of [[103,'incorrect register write value'],[104,'unconsumed expected register event']]){
 const isolated=await instantiate();
 assert.throws(()=>isolated.spi_test_effect_case(i),WebAssembly.RuntimeError,name);
 console.log('EXPECTED TRAP',i,name);
}
console.log(JSON.stringify({wasmCases:cases.length,repeatCases:cases.length,originalTraces:traces.length,originalEvents:events.length,originalWrites:549,zeroAddressCorrections:corrections,executedProjectedEvents:events.length+corrections,executedProjectedWrites:549+corrections,failAtEventCases:13,negativeControls:2,sizeCodes:256,wasmSha256:createHash('sha256').update(bytes).digest('hex'),scope:'actual compiled Blood mock register effects / no device or production export'},null,2));
