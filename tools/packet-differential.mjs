/** Compare pure Blood packet exports to pinned actual ESPLoader; no device I/O. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const baseline=JSON.parse(await readFile(new URL('../evidence/port-003-packets/baseline.json',import.meta.url),'utf8'));
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const mem=()=>new Uint8Array(e.memory.buffer);
const hash=x=>createHash('sha256').update(x).digest('hex');
function buffers(data,size,fn){
 const n=Math.max(1,data.length),m=Math.max(1,size),i=e.blood_alloc(n,16)>>>0,o=e.blood_alloc(m,16)>>>0;
 assert(i&&o);try{mem().set(data,i);return fn(i,o);}finally{e.blood_free(o,m);e.blood_free(i,n);}
}
const encode=(op,data,chk)=>buffers(data,data.length+8,(i,o)=>{
 const status=e.esp_packet_encode(op,i,data.length,chk,o,data.length+8);
 return status<0?{status}:{packet:mem().slice(o,o+status)};
});
const inspect=(data,op)=>buffers(data,6,(i,o)=>{
 const status=e.esp_packet_response(i,data.length,op??-1,o,6);
 if(status!==1)return {status};
 const d=new DataView(e.memory.buffer,o,6);
 return {status,value:d.getInt32(0,true),declared:d.getUint16(4,true)};
});
const check=(data,n)=>buffers(data,1,(i)=>e.esp_packet_status(i,data.length,BigInt(n)));
let requestMatches=0,divergences=0;
for(const c of baseline.requests){
 if(c.op===null){assert.equal(c.packet,null);continue;} // session null handling pending
 const d=Uint8Array.from({length:c.length},(_,i)=>(i*37+0xc0)&255);
 const result=encode(c.op,d,c.checksum);
 if(c.id==='len65536'||c.id==='op-truncation'){assert.equal(result.status,c.id==='len65536'?-2:-1);divergences++;continue;}
 assert.deepEqual([...result.packet.slice(0,8)],c.packet.header);assert.equal(hash(result.packet),c.packet.sha256);requestMatches++;
}
// Test-only orchestration: no candidate readPacket/session implementation yet.
for(const c of baseline.responses){
 let result={error:'ESPError',message:'invalid response'},reads=0,drains=0;
 for(let idx=0;idx<100;idx++){
  const packet=Uint8Array.from(c.packets[idx]??[]);reads++;
  const q=inspect(packet,c.op);
  if(q.status===-3){result={error:'UnsupportedCommandError',message:'unsupported command error'};drains++;break;}
  if(q.status===1){assert.equal(q.declared,packet[2]+256*packet[3]);result={value:q.value,bytes:[...packet.slice(8)]};break;}
  assert.equal(q.status,0);
 }
 assert.deepEqual({result,reads,drains},{result:c.result,reads:c.reads,drains:c.drains},c.id);
}
for(const c of baseline.checks){
 const actual=check(Uint8Array.from(c.bytes),c.n);
 const expected=c.result.error?(c.result.message.includes('Only got')?-6:-5):0;
 assert.equal(actual,expected,c.id);
}
const upstream=resolve(process.argv[2]??'../upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
let actual;const original=new ESPLoader({transport:{getInfo:()=>'',tracing:false,flushInput(){},async write(p){actual=p;}},baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
let seed=6502;const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
for(let j=0;j<512;j++){
 const op=next()&255,chk=next()|0,data=Uint8Array.from({length:next()%1025},()=>next()>>>24);
 await original.command(op,data,chk,false,123);
 assert.deepEqual(encode(op,data,chk).packet,actual);
}
console.log(JSON.stringify({requestMatches,documentedSafetyDivergences:divergences,sessionNullPending:1,responseSequences:baseline.responses.length,statusCases:baseline.checks.length,randomRequests:512,seed:6502,unexpectedDivergences:0,scope:'pure ABI; response orchestration test-only, no hardware or session parity'},null,2));
