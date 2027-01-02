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
// Adversarial array hooks cannot supply the original mutable array as the
// request snapshot, skip validation, or invoke a user-defined species.
// Run against the actual WASM and record redirected read BEFORE any write.
{
 const {trace,args}=fixture(sample);
 const alternate=first.spi.find(c=>c.id==='jedec-esp32');
 const alternateArgs=fixture(alternate).args;
 let events=[],retired=0;
 args.slice=()=>args;
 const session=createSpiMockSession(core,{generation:1,retire(){retired++;},async effect(kind,address,value){
  events.push({kind,address,value});
  if(events.length===1){args[0]=alternateArgs[0];return {error:0,value:trace[0].value};}
  const expected=trace[events.length-1];
  if(address!==expected.address){console.log(JSON.stringify({redirected:address,expected:expected.address,events,writes:events.filter(x=>x.kind===2).length}));throw Error('redirected register');}
  return {error:0,value:kind===1?expected.value:0};
 }});
  let result;
  try {result=await session.run(args);} catch(e){console.log(JSON.stringify({retired,writes:events.filter(x=>x.kind===2).length}));throw e;}
  assert.equal(result.raw,sample.status>>>0);assert.equal(events.length,trace.length);assert.equal(retired,0);
}
// Reentrant index accessor must never run a nested transaction before lock.
{
 const {args}=fixture(sample);let effects=0,retired=0,nested,allow;
 const wait=new Promise(r=>allow=r);
 const session=createSpiMockSession(core,{generation:1,retire(){retired++;},async effect(){effects++;await wait;return {error:1,value:0};}});
 const input=args.slice();
 Object.defineProperty(input,0,{get(){nested=session.run(args).catch(e=>e);return args[0];}});
 const outer=session.run(input).catch(e=>e);await Promise.resolve();
 const actualEffects=effects;allow();
 const outerError=await outer;
 const nestedError=await nested;
 console.log(JSON.stringify({reentrantAccessorEffects:actualEffects,retired,outerError:String(outerError),nestedError:String(nestedError)}));
 assert.equal(actualEffects,0);assert.match(String(outerError),/invalid SPI ABI input/);assert.equal(nested,undefined);
}
// Dense copy validation against malicious hooks, inherited indices and
// proxies. Provider errors end at the first read; no writes allowed.
{
 const {args}=fixture(sample);let effects=0,retired=0;
 const session=createSpiMockSession(core,{generation:1,retire(){retired++;},async effect(kind){assert.equal(kind,1);effects++;return {error:1,value:0};}});
 const invalid=args.slice();invalid[0]=NaN;invalid.some=()=>false;
 const hole=args.slice();delete hole[0];Object.setPrototypeOf(hole,Object.assign(Object.create(Array.prototype),{0:args[0]}));
 for(const input of [invalid,hole,args.slice(0,7)]){
  await assert.rejects(session.run(input),/invalid SPI ABI input/);assert.equal(effects,0);
 }
 class Hostile extends Array {static get [Symbol.species](){throw Error('species used');}}
 const valid=new Hostile(...args);valid.some=()=>{throw Error('some used')};valid.slice=()=>{throw Error('slice used')};
 await assert.rejects(session.run(valid),e=>e.code===-7&&e.detail===1);assert.equal(effects,1);assert.equal(retired,0);
 // Proxy own-property descriptor trap can execute user code, so prove the
 // wrapper is already locked before it runs and remains locked until exit.
 let reentrant;
 const proxy=new Proxy(args,{getOwnPropertyDescriptor(target,prop){
  if(prop==='length')reentrant=session.run(args).catch(e=>e);
  return Reflect.getOwnPropertyDescriptor(target,prop);
 }});
 await assert.rejects(session.run(proxy),e=>e.code===-7&&e.detail===1);
 assert.match(String(await reentrant),/transaction active/);assert.equal(effects,2);assert.equal(retired,0);
}
// AbortSignal's ordinary property is caller-controlled. Use the actual
// compiled continuation to expose cancelled or stale fake register effects.
{
 const {trace,args}=fixture(sample);
 async function probe(mode){
  let generation=1,retired=0,getterCalls=0,effects=[];
  const abort=new AbortController();
  if(mode==='already-aborted')abort.abort();
  Object.defineProperty(abort.signal,'aborted',{get(){
   getterCalls++;
   if(mode==='epoch-switch'&&getterCalls===5)generation++;
   return false;
  }});
  const session=createSpiMockSession(core,{get generation(){return generation;},retire(){retired++;generation++;},async effect(kind,address,value){
   effects.push({kind,address,value,generation});
   const expected=trace[effects.length-1];
   assert.equal(kind,expected.op==='readReg'?1:2);assert.equal(address,expected.address);
   if(kind===2)assert.equal(value,expected.value);
   return {error:0,value:kind===1?expected.value:0};
  }});
  let result,error;
  try {result=await session.run(args,abort.signal);}catch(e){error=String(e);}
  return {getterCalls,effectCount:effects.length,writes:effects.filter(x=>x.kind===2).length,staleEffects:effects.filter(x=>x.generation!==1),retired,result,error};
 }
 const aborted=await probe('already-aborted');
 const switched=await probe('epoch-switch');
 console.log(JSON.stringify({abortShadow:aborted,abortGetterEpochSwitch:switched}));
 assert.equal(aborted.getterCalls,0);assert.equal(aborted.effectCount,0);assert.equal(aborted.retired,1);assert.match(aborted.error,/epoch changed or aborted/);
 assert.equal(switched.getterCalls,0);assert.equal(switched.effectCount,trace.length);assert.equal(switched.staleEffects.length,0);assert.equal(switched.retired,0);assert.equal(switched.result.raw,sample.status>>>0);
}
// Invalid signal receivers, including proxy wrappers whose Node intrinsic
// could otherwise read caller-controlled symbol properties, fail before I/O.
{
 const {args}=fixture(sample);let effects=0,retired=0,proxyTraps=0;
 const session=createSpiMockSession(core,{generation:1,retire(){retired++;},async effect(){effects++;assert.fail('invalid signal effect');}});
 const symbolAbort=new AbortController();symbolAbort.abort();
 const cancelledSlot=Object.getOwnPropertySymbols(symbolAbort.signal).find(key=>key.description==='kAborted');
 assert(cancelledSlot,'pinned Node AbortSignal intrinsic backing descriptor required');
 let symbolGetterCalls=0;
 Object.defineProperty(symbolAbort.signal,cancelledSlot,{get(){symbolGetterCalls++;return false;}});
 const invalid=[{},null,Object.create(AbortSignal.prototype),new Proxy(new AbortController().signal,{get(target,key,receiver){proxyTraps++;return Reflect.get(target,key,receiver);}}),symbolAbort.signal];
 for(const signal of invalid)await assert.rejects(session.run(args,signal),/invalid SPI AbortSignal/);
 assert.equal(effects,0);assert.equal(retired,0);assert.equal(proxyTraps,0);assert.equal(symbolGetterCalls,0);
}
// Invalid symbol getter installed after the first awaited read retires the
// wrapper without allowing the next register effect or executing the getter.
{
 const {trace,args}=fixture(sample);let effects=0,retired=0,getterCalls=0;
 const abort=new AbortController();
 const slot=Object.getOwnPropertySymbols(abort.signal).find(key=>key.description==='kAborted');
 assert(slot);
 const session=createSpiMockSession(core,{generation:1,retire(){retired++;},async effect(kind,address){
  assert.equal(kind,1);assert.equal(address,trace[0].address);effects++;
  Object.defineProperty(abort.signal,slot,{get(){getterCalls++;return false;}});
  return {error:0,value:trace[0].value};
 }});
 await assert.rejects(session.run(args,abort.signal),/invalid SPI AbortSignal/);
 assert.equal(effects,1);assert.equal(retired,1);assert.equal(getterCalls,0);
}
// A provider property lookup can itself change epoch synchronously. Recheck
// after retrieving the method, before invoking the captured effect function.
{
 const {trace,args}=fixture(sample);let generation=1,retired=0,effects=0;
 const provider={get generation(){return generation;},retire(){retired++;generation++;},get effect(){
  if(effects===2)generation++;
  return async(kind,address,value)=>{
   const expected=trace[effects++];assert.equal(address,expected.address);
   return {error:0,value:kind===1?expected.value:0};
  };
 }};
 await assert.rejects(createSpiMockSession(core,provider).run(args),/epoch changed or aborted/);
 assert.equal(effects,2);assert.equal(retired,1);
}
// Corrupt continuation fields must never produce a register effect.
for(const state of [[1,1,0,0,0,0],[4,0,0,0,0,0],[8,0,0,0,0,0],[0,0,0,0,1,0],[1,0,1,0,0,0]]){
 assert.equal(core.step(fixture(sample).args,state,0,0).code,-5);
}
console.log(JSON.stringify({cases,events,faults,disconnects,zeroCorrections,sizeCases,epochStale:1,exclusiveAndSnapshot:1,customSliceRedirect:1,reentrantAccessor:1,denseCopyAndProxy:5,abortShadow:2,invalidAbortSignals:5,lateInvalidSignal:1,preEffectEpoch:1,invalidStates:5,wasmSha256:createHash('sha256').update(bytes).digest('hex'),scope:'test-only compiled Blood async state and synthetic awaitable register provider'},null,2));
