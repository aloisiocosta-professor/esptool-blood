import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setImmediate as tick} from 'node:timers/promises';
import {loadProtocol} from '../web/protocol.mjs';
import {openWebSerial} from '../web/serial.mjs';
const wasm=await readFile(new URL('../protocol.wasm',import.meta.url));
async function setup(t){
  let controller, requested=0, opened=0, closed=0;const output=[];
  const port={
    readable:new ReadableStream({start(c){controller=c;}}),
    writable:new WritableStream({write(data){output.push([...data]);}}),
    async open(options){assert.equal(options.baudRate,115200);opened++;},
    async close(){closed++;},
  };
  const serial={async requestPort(){requested++;return port;}};
  const core=await loadProtocol(wasm);
  const host=await openWebSerial(serial,core,{baudRate:115200});
  assert.equal(requested,1);assert.equal(opened,1);
  t.after(()=>host.disconnect());
  return {host,port,controller,output,get closed(){return closed;}};
}
test('explicit port selection rejection never opens another port',async()=>{
  const core=await loadProtocol(wasm);let calls=0;
  await assert.rejects(openWebSerial({async requestPort(){calls++;throw new Error('denied');}},core,{baudRate:115200}),/denied/);
  assert.equal(calls,1);
});
test('split escape, queued frames, native Blood encoded output',async t=>{
  const {host,controller,output}=await setup(t);
  const pending=host.read(1000);controller.enqueue(Uint8Array.of(192,1,219));await tick();
  controller.enqueue(Uint8Array.of(220,2,192,192,3,192));
  assert.deepEqual(await pending,Uint8Array.of(1,192,2));assert.deepEqual(await host.read(1000),Uint8Array.of(3));
  await host.write(Uint8Array.of(192,219));assert.deepEqual(output,[[192,219,220,219,221,192]]);
});
test('timeout then new packet',async t=>{
  const {host,controller}=await setup(t);await assert.rejects(host.read(10),/timeout/i);
  controller.enqueue(Uint8Array.of(192,4,192));assert.deepEqual(await host.read(1000),Uint8Array.of(4));
});
test('invalid bytes do not retire WASM or consume future chunks',async t=>{
  const {host,controller}=await setup(t);controller.enqueue(Uint8Array.of(192,219,66));await assert.rejects(host.read(1000),/invalid-escape/);
  controller.enqueue(Uint8Array.of(192,8,192));assert.deepEqual(await host.read(1000),Uint8Array.of(8));
});
test('disconnect cancels pending read and releases lock exactly once',async t=>{
  const f=await setup(t);const read=assert.rejects(f.host.read(1000),/disconnect/i);
  await f.host.disconnect();await read;assert.equal(f.port.readable.locked,false);assert.equal(f.closed,1);await f.host.disconnect();assert.equal(f.closed,1);
});
test('closing stream rejects pending read',async t=>{
  const {host,controller}=await setup(t);const pending=assert.rejects(host.read(1000),/stream ended/);controller.close();await pending;
});
test('concurrent read rejected; abort signal affects only that read',async t=>{
  const {host,controller}=await setup(t);const abort=new AbortController();const pending=assert.rejects(host.read(1000,abort.signal),/abort/i);
  await assert.rejects(host.read(1000),/read already active/);abort.abort();await pending;
  controller.enqueue(Uint8Array.of(192,5,192));assert.deepEqual(await host.read(1000),Uint8Array.of(5));
});
test('queue limit fails closed and releases read lock',async t=>{
  const {host,controller,port}=await setup(t);controller.enqueue(new Uint8Array(262145));
  await assert.rejects(host.read(1000),/queue limit/);assert.equal(port.readable.locked,false);
});
test('frame limit rejects oversized payload even split across chunks',async t=>{
  const {host,controller}=await setup(t);const a=new Uint8Array(65535);a[0]=192;
  controller.enqueue(a);controller.enqueue(Uint8Array.of(1,2,192));await assert.rejects(host.read(1000),/frame limit/);
});
test('flush discards queued frames without consuming future serial input',async t=>{
  const {host,controller}=await setup(t);
  controller.enqueue(Uint8Array.of(192,4,192));await tick();
  await host.flush();controller.enqueue(Uint8Array.of(192,5,192));
  assert.deepEqual(await host.read(1000),Uint8Array.of(5));
});
test('drain discards repeats arriving before quiet interval; abort and disconnect reject',async t=>{
  const {host,controller}=await setup(t);
  controller.enqueue(Uint8Array.of(192,4,192));await tick();
  const pending=host.drain();controller.enqueue(Uint8Array.of(192,6,192));
  await assert.rejects(host.read(10),/read already active/);
  await pending;controller.enqueue(Uint8Array.of(192,5,192));
  assert.deepEqual(await host.read(1000),Uint8Array.of(5));
  const ac=new AbortController(),aborted=assert.rejects(host.drain(ac.signal),/abort/i);ac.abort();await aborted;
  const disconnected=assert.rejects(host.drain(),/disconnect/i);await host.disconnect();await disconnected;
});

test('flush discards pending pump deliveries without an intervening tick',async t=>{
  const {host,controller}=await setup(t);
  // Two buffered stream chunks, one already fulfilled reader.read().
  controller.enqueue(Uint8Array.of(192,4,192));
  controller.enqueue(Uint8Array.of(192,6,192));
  await host.flush();
  controller.enqueue(Uint8Array.of(192,5,192));
  assert.deepEqual(await host.read(1000),Uint8Array.of(5));
});
test('drain discards excess traffic without poisoning bounded receive queue',async t=>{
  const {host,controller}=await setup(t);
  controller.enqueue(new Uint8Array(262140));await tick();
  const pending=host.drain();
  controller.enqueue(new Uint8Array(5));
  controller.enqueue(new Uint8Array(262145));
  await pending;
  await host.flush();
  controller.enqueue(Uint8Array.of(192,5,192));
  assert.deepEqual(await host.read(1000),Uint8Array.of(5));
});
