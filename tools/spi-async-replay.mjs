import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createSpiMockSession} from './spi-async-adapter.mjs';
const bytes=readFileSync(process.argv[2]);
const {instance:{exports:e}}=await WebAssembly.instantiate(bytes,{});
e.__wasm_call_ctors?.();
assert.equal(typeof e.spi_async_step,'function','actual compiled Blood continuation required');
const core={step(args,state,error,value){
 const ptr=e.blood_alloc(48,16)>>>0;assert(ptr);
 try {
  new Uint8Array(e.memory.buffer).fill(0xa5,ptr,ptr+48);
  const code=e.spi_async_step(...args,...state,error,value,ptr,48);
  const out=new DataView(e.memory.buffer,ptr,48);
  return {code,retire:out.getUint8(39)===1,detail:out.getUint8(40)===0xa5?0:out.getUint8(40),state:Array.from({length:6},(_,i)=>out.getUint32(i*4,true)),address:out.getUint32(24,true),value:out.getUint32(28,true),size:new TextDecoder().decode(new Uint8Array(e.memory.buffer,ptr+33,out.getUint8(32)))};
 }finally{e.blood_free(ptr,48);}
}};
const first=JSON.parse(readFileSync('evidence/port-003-flash-read/baseline.json','utf8'));
const extra=JSON.parse(readFileSync('evidence/port-003-spi-read/extra-baseline.json','utf8'));
const families=first.spi.slice(0,15).map(x=>x.chip);
let cases=0,events=0,faults=0,disconnects=0,zeroCorrections=0;
function fixture(c) {
 const trace=c.events.map(x=>({...x,value:x.value>>>0}));
 if(c.command===0x5a&&c.address===0){const at=trace.findIndex(x=>x.op==='writeReg'&&x.address===c.profile.base+c.profile.w0);trace.splice(at,0,{op:'writeReg',address:c.profile.base+4,value:0});}
 return {trace,args:[families.indexOf(c.chip)+1,c.command??0x9f,c.input?.length??0,c.readBits??24,Number(c.address!==undefined),c.address??0,c.addressLen??0,c.dummyLen??0]};
}
async function run(c,{faultAt=-1,error=0,bumpAt=-1,abortAt=-1}={}){
 const {trace,args}=fixture(c);let count=0,generation=1,retired=0;const abort=new AbortController();
 const provider={get generation(){return generation;},retire(){retired++;generation++;},async effect(kind,address,value){
  const actual=trace[count];assert(actual,'unexpected effect');assert.equal(kind,actual.op==='readReg'?1:2);assert.equal(address,actual.address);
  if(kind===2)assert.equal(value,actual.value);
  const index=count++;
  if(index===bumpAt)generation++;
  if(index===abortAt)abort.abort();
  return index===faultAt?{error,value:0}:{error:0,value:kind===1?actual.value:0};
 }};
 const session=createSpiMockSession(core,provider);
 try{
  const result=await session.run(args,abort.signal);
  return {result,count,retired,session};
 }catch(e){return {error:e,count,retired,session};}
}
for(const c of [...first.spi,...extra.spi]){
 const r=await run(c),{trace}=fixture(c);assert.equal(r.count,trace.length,c.id);
 if(c.id==='busy-timeout'){assert.equal(r.error.code,-6);assert.equal(r.retired,1);}
 else if(c.id==='read-too-many-bits'){assert.equal(r.error.code,-1);assert.equal(r.retired,0);}
 else if(c.id==='write-length-preflight'){assert.equal(r.error.code,-2);assert.equal(r.retired,0);}
 else {
  assert(!r.error,c.id+':'+r.error);
  assert.equal(r.result.raw,c.status>>>0,c.id);
  const expected=extra.sizes.find(x=>((x.raw>>>16)&255)===((c.status>>>16)&255))?.value??null;
  assert.equal(r.result.size,expected,c.id);
  assert.equal(r.retired,0);
 }
 cases++;events+=r.count;if(c.command===0x5a&&c.address===0)zeroCorrections++;
}
const sample=first.spi.find(x=>x.id==='jedec-esp32s3');
for(let i=0;i<sample.events.length;i++){
 for(const error of [1,2,3]){
  const r=await run(sample,{faultAt:i,error});
  assert.equal(r.count,i+1);assert.equal(r.error.code,i<2?-7:-8);assert.equal(r.error.detail,error);
  assert.equal(r.retired,Number(i>=2||error===3));faults++;
  if(r.retired)await assert.rejects(r.session.run(fixture(sample).args),/retired/);
 }
 for(const mode of ['bumpAt','abortAt']){
  const r=await run(sample,{[mode]:i});
  assert.equal(r.count,i+1);assert(r.error);assert.equal(r.retired,1);disconnects++;
 }
}
// Every actual upstream normalized size ID, composed through async SPI.
let sizeCases=0;
for(const item of extra.sizes){
 const c=structuredClone(sample);c.status=item.raw;
 c.events.find(x=>x.op==='readReg'&&x.address===c.profile.base+c.profile.w0).value=item.raw;
 const r=await run(c);assert(!r.error);assert.deepEqual(r.result,{raw:item.raw>>>0,size:item.value});sizeCases++;
}
// The adapter is tied to an epoch at construction, not at each operation.
let generation=1,retired=0,effectCount=0;
const provider={get generation(){return generation;},retire(){retired++;generation++;},async effect(){effectCount++;return {error:0,value:0}}};
const stale=createSpiMockSession(core,provider);generation++;
await assert.rejects(stale.run(fixture(sample).args),/epoch changed/);assert.equal(retired,1);assert.equal(effectCount,0);
// Reject concurrent work on the same transaction wrapper; mutation of the
// original input while awaiting does not change the selected register plan.
const {trace,args}=fixture(sample);let i=0,release,started;
const go=new Promise(r=>release=r),seen=new Promise(r=>started=r);
const slow=createSpiMockSession(core,{generation:1,retire(){assert.fail('unexpected retirement');},async effect(kind,address,value){
 const expected=trace[i++];assert.equal(kind,expected.op==='readReg'?1:2);assert.equal(address,expected.address);
 if(kind===2)assert.equal(value,expected.value);
 if(i===1){started();await go;}
 return {error:0,value:kind===1?expected.value:0};
}});
const pending=slow.run(args);await seen;args[0]=0;await assert.rejects(slow.run(args),/active/);release();assert.equal((await pending).raw,sample.status>>>0);assert.equal(i,trace.length);
// Corrupt continuation fields must never produce a register effect.
for(const state of [[1,1,0,0,0,0],[4,0,0,0,0,0],[8,0,0,0,0,0],[0,0,0,0,1,0],[1,0,1,0,0,0]]){
 assert.equal(core.step(fixture(sample).args,state,0,0).code,-5);
}
console.log(JSON.stringify({cases,events,faults,disconnects,zeroCorrections,sizeCases,epochStale:1,exclusiveAndSnapshot:1,invalidStates:5,wasmSha256:createHash('sha256').update(bytes).digest('hex'),scope:'test-only compiled Blood async state and synthetic awaitable register provider'},null,2));
