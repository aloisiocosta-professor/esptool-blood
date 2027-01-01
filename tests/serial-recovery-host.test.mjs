import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openWebSerial} from '../web/serial.mjs';
import {createSession} from '../web/session.mjs';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await delay(1);}throw Error('fixture timeout');}
async function fixture(t,writer=()=>{}){
 let controller;const port={readable:null,writable:new WritableStream({write:writer}),async open(){},async setSignals(){},async close(){assert.equal(port.readable?.locked??false,false);}};
 function replace(){const stream=new ReadableStream({start(c){controller=c;}});port.readable=stream;return {stream,controller};}
 const first=replace(),core={slipEncode:data=>data};
 const host=await openWebSerial({async requestPort(){return port;}},core,{baudRate:115200});
 t.after(()=>host.disconnect());return {host,port,first,replace};
}
test('raw pending read rejects discontinuity, replacement remains usable',async t=>{
 const f=await fixture(t),old=f.host.generation;
 const pending=assert.rejects(f.host.rawRead(1000),{name:'SerialDiscontinuityError'});
 const n=f.replace();f.first.controller.error(new DOMException('fake','BreakError'));
 await pending;assert.equal(f.host.generation,old+1);assert.equal(f.first.stream.locked,false);
 await until(()=>n.stream.locked);n.controller.enqueue(Uint8Array.of(7));
 assert.deepEqual(await f.host.rawRead(1000),Uint8Array.of(7));
});
test('idle queue cleared before replacement acquisition',async t=>{
 const f=await fixture(t);f.first.controller.enqueue(Uint8Array.of(1,2));
 await delay(5);assert.deepEqual(await f.host.peek(),Uint8Array.of(1,2));
 const n=f.replace();f.first.controller.close();await until(()=>n.stream.locked);
 assert.deepEqual(await f.host.peek(),new Uint8Array());assert.equal(f.host.generation,1);
});
test('fatal stream end invalidates generation and stale queue',async t=>{
 const f=await fixture(t);f.first.controller.enqueue(Uint8Array.of(1));await delay(5);
 f.first.controller.close();await until(()=>!f.first.stream.locked);
 assert.equal(f.host.generation,1);await assert.rejects(f.host.peek(),/stream ended/);
});
test('gap during a pending write rejects before driver resolves, lock released only afterwards',async t=>{
 let release,entered;const writing=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const f=await fixture(t,()=>{entered();return gate;});
 try{
   const pending=assert.rejects(f.host.write(Uint8Array.of(1)),{name:'SerialDiscontinuityError'});
   await writing;const n=f.replace();f.first.controller.error(new DOMException('fake','ParityError'));
   await Promise.race([pending,delay(300).then(()=>assert.fail('write did not reject on gap'))]);
   assert.equal(f.port.writable.locked,true);await assert.rejects(f.host.setDTR(true),/operation active/);await until(()=>n.stream.locked);
 }finally{release();await until(()=>!f.port.writable.locked);}
});
test('gap while draining fails closed rather than silently completing',async t=>{
 const f=await fixture(t),pending=assert.rejects(f.host.drain(),{name:'SerialDiscontinuityError'});
 const n=f.replace();f.first.controller.error(new DOMException('fake','FramingError'));await pending;await until(()=>n.stream.locked);
});
test('disconnect while reacquiring cancels replacement and does not add generation',async t=>{
 const f=await fixture(t);const n=f.replace(),pending=f.host.rawRead(1000);
 const rejected=assert.rejects(pending,{name:'SerialDiscontinuityError'});
 f.first.controller.error(new DOMException('fake','BufferOverrunError'));await rejected;
 await f.host.disconnect();assert.equal(f.host.generation,2);assert.equal(n.stream.locked,false);
});
test('default session generation guard rejects gap between awaited effects',async()=>{
 let writes=0,reads=0;
 const transport={generation:0,async flush(){this.generation++;},async write(){writes++;},async read(){reads++;return new Uint8Array();},async drain(){}};
 const core={packetEncode:()=>new Uint8Array(),sessionStep:phase=>({action:phase+1,error:0})};
 await assert.rejects(createSession(core,transport).command(1),{name:'StaleSessionError'});
 assert.equal(writes,0);assert.equal(reads,0);
});

for(const effect of ['flush','write','read','drain'])test('session rejects gap after '+effect+' without replay',async()=>{
 const events=[];
 const transport={generation:0};
 for(const name of ['flush','write','read','drain'])transport[name]=async function(){events.push(name);if(name===effect)this.generation++;return new Uint8Array();};
 const core={packetEncode:()=>new Uint8Array(),sessionStep:phase=>({action:phase+1,error:0,payloadLength:0})};
 await assert.rejects(createSession(core,transport).command(1),{name:'StaleSessionError'});
 assert.deepEqual(events,['flush','write','read','drain'].slice(0,['flush','write','read','drain'].indexOf(effect)+1));
});
test('explicit connection guard still runs and preserves its error',async()=>{
 const expected=new Error('explicit guard');let checks=0,writes=0;
 const transport={generation:0,async flush(){this.generation++;},async write(){writes++;},async read(){},async drain(){}};
 const core={packetEncode:()=>new Uint8Array(),sessionStep:phase=>({action:phase+1,error:0})};
 await assert.rejects(createSession(core,transport,()=>{if(++checks>2)throw expected;}).command(1),e=>e===expected);
 assert.equal(writes,0);
});
test('a transaction cannot catch a stream gap and issue a second command',async()=>{
 const events=[];let gap=true;
 const transport={generation:0,async flush(){events.push('flush');if(gap){gap=false;this.generation++;}},async write(){events.push('write');},async read(){events.push('read');return new Uint8Array();},async drain(){events.push('drain');}};
 const core={packetEncode:()=>new Uint8Array(),sessionStep:phase=>({action:phase+1,error:0,payloadLength:0})};
 const session=createSession(core,transport);
 await assert.rejects(session.transaction(async tx=>{
  await assert.rejects(tx.command(1),{name:'StaleSessionError'});
  await assert.rejects(tx.command(2),{name:'StaleSessionError'});
 }),{name:'StaleSessionError'});
 assert.deepEqual(events,['flush']);
 // A new explicit transaction takes a new snapshot; it may perform fresh I/O.
 await session.transaction(tx=>tx.command(3));
 assert.deepEqual(events,['flush','flush','write','read','drain']);
});
test('reset plan stops remaining DTR/RTS effects after observed gap',async t=>{
 const f=await fixture(t),effects=[];
 f.port.setSignals=async value=>{
   effects.push(value);
   if(effects.length===1){const n=f.replace();f.first.controller.error(new DOMException('fake','ParityError'));await until(()=>n.stream.locked);}
 };
 await assert.rejects(f.host.resetPlan([['dtr',true],['rts',true],['dtr',false]],{wait:async()=>{}}),{name:'SerialDiscontinuityError'});
 assert.deepEqual(effects,[{dataTerminalReady:true}]);assert.equal(f.host.generation,2);
});
test('standalone RTS skips DTR workaround after observed stream gap',async t=>{
 const f=await fixture(t),effects=[];
 f.port.setSignals=async value=>{
   effects.push(value);
   if(effects.length===1){const n=f.replace();f.first.controller.error(new DOMException('fake','BreakError'));await until(()=>n.stream.locked);}
 };
 await assert.rejects(f.host.setRTS(true),{name:'SerialDiscontinuityError'});
 assert.deepEqual(effects,[{requestToSend:true}]);assert.equal(f.host.generation,2);
});
test('reset wait gap prevents next signal dispatch',async t=>{
 const f=await fixture(t),effects=[];
 f.port.setSignals=async value=>effects.push(value);
 await assert.rejects(f.host.resetPlan([['wait',1],['dtr',true]],{wait:async()=>{
   const n=f.replace();f.first.controller.error(new DOMException('fake','FramingError'));await until(()=>n.stream.locked);
 }}),{name:'SerialDiscontinuityError'});
 assert.deepEqual(effects,[]);assert.equal(f.host.generation,2);
});
test('direct baud capability rejects observed stream gap and retires uncertain host',async t=>{
 const f=await fixture(t);let calls=0;
 f.port.setBaudRate=async baud=>{
   assert.equal(baud,460800);calls++;
   const n=f.replace();f.first.controller.error(new DOMException('fake','ParityError'));await until(()=>n.stream.locked);
 };
 await assert.rejects(f.host.changeBaudrate(460800),{name:'SerialDiscontinuityError'});
 assert.equal(calls,1);assert.equal(f.host.baudRate,0);assert.equal(f.host.generation,2);
 await assert.rejects(f.host.rawRead(1000),/serial disconnected/);
 assert.equal(f.port.readable.locked,false);
});
test('uncertain direct baud host stays retired even when cleanup fails',async t=>{
 const f=await fixture(t);
 f.port.setBaudRate=async()=>{const n=f.replace();f.first.controller.error(new DOMException('fake','ParityError'));await until(()=>n.stream.locked);};
 const cleanup=Error('fake close failure');f.port.close=async()=>{throw cleanup;};
 await assert.rejects(f.host.changeBaudrate(460800),error=>error instanceof AggregateError&&error.cause?.name==='SerialDiscontinuityError'&&error.errors[1]===cleanup);
 assert.equal(f.host.baudRate,0);await assert.rejects(f.host.rawRead(1000),/serial disconnected/);
});
