// Verify composed #49 recovery host and #54 baud facade with fake Streams;
// this is NOT a physical USB/serial operation.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadProtocol} from '../../../web/protocol.mjs';
import {loadResetPlanner} from '../../../web/reset.mjs';
import {loadBaudPlanner} from '../../../web/baud.mjs';
import {connectWebSerial} from '../../../web/connect.mjs';
const wasm=await readFile(new URL('../../../protocol.wasm',import.meta.url));
const fixture=JSON.parse(await readFile(new URL('../../port-003-connect/baseline.json',import.meta.url),'utf8')).cases.find(x=>x.id==='detectChip-stub');
const core=await loadProtocol(wasm),reset=await loadResetPlanner(wasm),baud=await loadBaudPlanner(wasm);
const commands=[],opens=[],switches=[];let controller,closes=0,requests=0;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function replace(port){
  let next;const stream=new ReadableStream({start(c){next=c;}});
  port.readable=stream;controller=next;return stream;
}
const ack=(op)=>Uint8Array.of(1,op,2,0,0,0,0,0,0,0);
const port={
  getInfo(){return {usbVendorId:0x10c4,usbProductId:0xea60};},
  async open(options){
    opens.push(options.baudRate);replace(this);
    this.writable=new WritableStream({write(encoded){
      const data=core.slipDecodeChunk(encoded,0).bytes,op=data[1];commands.push(op);
      const replies=op===8?fixture.packets.slice(0,8):op===20?[fixture.packets.at(-1)]:[ack(op)];
      for(const response of replies)controller.enqueue(core.slipEncode(Uint8Array.from(response)));
    }});
  },
  async setBaudRate(rate){
    switches.push(rate);const old=controller,next=replace(this);
    old.error(new DOMException('synthetic','ParityError'));
    for(let i=0;i<100&&!next.locked;i++)await delay(1);
    assert(next.locked,'replacement stream observed before capability completion');
  },
  async close(){closes++;assert(!this.readable?.locked,'close releases the stream lock');},
  async setSignals(){}
};
const connection=await connectWebSerial({async requestPort(){requests++;return port;}},core,reset,{mode:'no_reset',baudPlanner:baud,wait:async()=>{}});
try{
  assert.equal(connection.effectiveBaud,115200);
  const result=await connection.changeBaud(460800);
  assert.equal(result.status,'recovery-required');assert.equal(result.reason,'host-switch');assert.equal(result.cause?.name,'SerialDiscontinuityError');
  assert.equal(result.effectiveBaud,null);assert.equal(connection.effectiveBaud,null);assert.equal(result.retired,true);
  assert.deepEqual(commands,[8,20,15],'no probe, resend or fallback after stale switch');
  await assert.rejects(connection.readReg(0),/connection closed/);
}finally{await connection.disconnect();}
assert.equal(requests,1);assert.equal(closes,1);assert.deepEqual(opens,[115200]);assert.deepEqual(switches,[460800]);
console.log('PASS: #49 observed direct-baud stream gap retires #54 facade, one close, no probe or replay');
