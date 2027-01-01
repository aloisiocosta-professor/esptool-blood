/** Differential replay of real pinned upstream fixtures against compiled Blood WASM. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
const root=new URL('../',import.meta.url);
const baseline=JSON.parse(await readFile(new URL('evidence/port-004-flash-plan/baseline.json',root),'utf8'));
const {instance}=await WebAssembly.instantiate(await readFile(new URL('protocol.wasm',root)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const u8=()=>new Uint8Array(e.memory.buffer);
function call(input,len,fn){
 const n=Math.max(input.length,1),m=Math.max(len,1),i=e.blood_alloc(n,16)>>>0;
 assert(i);const o=e.blood_alloc(m,16)>>>0;assert(o);
 try{u8().set(input,i);u8().fill(42,o,o+m);const rc=fn(i,o);return {rc,out:u8().slice(o,o+m)};}
 finally{e.blood_free(o,m);e.blood_free(i,n);}
}
const begin=s=>call([],33,(_,o)=>e.esp_flash_plan_begin(BigInt(s.size),BigInt(s.compressed_size),BigInt(s.offset),BigInt(s.block),BigInt(s.erase),Number(s.stub),Number(s.compressed),Number(s.extended),o,33));
const block=(data,seq,size,compressed)=>call(data,21+size,(i,o)=>e.esp_flash_plan_block(i,data.length,BigInt(seq),BigInt(size),Number(compressed),o,21+size));
const finish=reboot=>call([],4,(_,o)=>e.esp_flash_plan_finish(Number(reboot),o,4));
const compressed=(data,capacity=data.length*2+1024)=>call(data,capacity,(i,o)=>e.esp_flash_plan_compress(i,data.length,o,capacity));
for(const s of baseline.begins){
 const r=begin(s),v=new DataView(r.out.buffer);
 assert.equal(r.rc,13+s.call.payload.length);
 assert.equal(v.getUint32(0,true),s.blocks);
 assert.equal(Number(v.getBigUint64(4,true)),s.call.timeout_us);
 assert.equal(v.getUint8(12),s.call.op);
 assert.deepEqual([...r.out.slice(13,r.rc)],s.call.payload);
}
let blocks=0,compressionCases=0,byteIdenticalCompression=0;
for(const s of baseline.writes){
 const padded=new Uint8Array(Math.ceil(s.input.length/4)*4).fill(255);padded.set(s.input);
 const dataCalls=s.calls.filter(c=>c.op===3||c.op===17);
 let source=padded;
 if(s.compressed){
   source=Uint8Array.from(dataCalls.flatMap(c=>c.payload.slice(16)));
   assert.deepEqual(inflateSync(source),Buffer.from(padded));
   const ours=compressed(padded);assert(ours.rc>0);
   const wire=ours.out.slice(0,ours.rc);
   assert.deepEqual(inflateSync(wire),Buffer.from(padded));
   if(Buffer.from(wire).equals(Buffer.from(source)))byteIdenticalCompression++;
   compressionCases++;
 }
 for(let i=0;i<dataCalls.length;i++){
   const c=dataCalls[i],input=source.slice(i*s.block,(i+1)*s.block),r=block(input,i,s.block,s.compressed);
   assert.equal(r.rc,5+c.payload.length);
   const v=new DataView(r.out.buffer);
   assert.equal(v.getUint32(0,true),c.checksum);assert.equal(v.getUint8(4),c.op);
   assert.deepEqual([...r.out.slice(5,r.rc)],c.payload);blocks++;
 }
}
for(const c of baseline.finishes){const r=finish(c.reboot);assert.equal(r.rc,4);assert.deepEqual([...r.out],c.call.payload);}
const s=baseline.begins[1];
for(const [patch,rc] of [[{block:0},-1],[{block:65520},-1],[{offset:4294967295},-2],[{size:4294967296},-3]]){
 const r=begin({...s,...patch});assert.equal(r.rc,rc);assert(r.out.every(x=>x===42));
}
let limit=compressed(new Uint8Array(1048577),1);assert.equal(limit.rc,-6);assert.equal(limit.out[0],42);
let short=compressed(Uint8Array.of(1,2),1);assert.equal(short.rc,-4);assert.equal(short.out[0],42);
let seed=6502;const rng=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
for(let i=0;i<32;i++){
 const input=Uint8Array.from({length: i===0?0:rng()%4096},()=>rng()>>>24);
 const r=compressed(input);assert(r.rc>0);assert.deepEqual(inflateSync(r.out.slice(0,r.rc)),Buffer.from(input));
}
console.log(JSON.stringify({beginCases:baseline.begins.length,exactBlocks:blocks,finishCases:baseline.finishes.length,compressionCases,byteIdenticalCompression,fuzzCompression:32,guardCases:6,seed:6502,scope:'simulated pure WASM payloads; no transport or physical write'}));
