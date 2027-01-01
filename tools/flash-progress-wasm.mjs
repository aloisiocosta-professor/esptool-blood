/** Pure compiled WASM progress replay and non-gating measurements. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
const baseline=JSON.parse(await readFile(new URL('evidence/port-004-compressed-progress/transport-baseline.json',root),'utf8'));
const {instance}=await WebAssembly.instantiate(await readFile(new URL('protocol.wasm',root)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const hash=x=>createHash('sha256').update(x).digest('hex');
const memory=()=>new Uint8Array(e.memory.buffer);
function input(c){
 let state=c.seed;
 const data=new Uint8Array(c.preparedSize).fill(255);
 for(let i=0;i<c.n;i++){
  if(c.pattern==='zero')data[i]=0;
  else if(c.pattern==='repeat')data[i]=i&255;
  else{state=(Math.imul(state,1664525)+1013904223)>>>0;data[i]=c.pattern==='mixed'&&i%128<100?42:state>>>24;}
 }
 return data;
}
function invoke(prepared,stream,block,capacity){
 const a=Math.max(prepared.length,1),b=Math.max(stream.length,1),c=Math.max(capacity,1);
 const p=e.blood_alloc(a,16)>>>0;assert(p);const s=e.blood_alloc(b,16)>>>0;assert(s);const o=e.blood_alloc(c,16)>>>0;assert(o);
 try{
  memory().set(prepared,p);memory().set(stream,s);memory().fill(42,o,o+c);
  const before=e.memory.buffer.byteLength,start=performance.now();
  const rc=e.esp_flash_progress_plan(p,prepared.length,s,stream.length,BigInt(block),o,capacity);
  const ms=performance.now()-start,after=e.memory.buffer.byteLength;
  return {rc,bytes:memory().slice(o,o+c),ms,before,after};
 }finally{e.blood_free(o,c);e.blood_free(s,b);e.blood_free(p,a);}
}
let blocks=0;const measurements=[];
for(const c of baseline.cases){
 const prepared=input(c),stream=Uint8Array.from(Buffer.from(c.compressedHex,'hex'));
 assert.equal(hash(prepared),c.preparedSha256);assert.equal(hash(stream),c.compressedSha256);
 const expect=c.progress.slice(1).map(p=>p.written),work=expect.reduce((sum,_,i)=>sum+Math.min((i+1)*c.block,stream.length)+prepared.length+1,0);
 const samples=[];let minMemory=Infinity,maxMemory=0;
 for(let run=0;run<3;run++){
  const r=invoke(prepared,stream,c.block,8+4*expect.length);
  assert.equal(r.rc,expect.length);
  const d=new DataView(r.bytes.buffer);
  assert.equal(Number(d.getBigUint64(0,true)),work);
  assert.deepEqual(expect.map((_,i)=>d.getUint32(8+i*4,true)),expect);
  samples.push(r.ms);minMemory=Math.min(minMemory,r.before);maxMemory=Math.max(maxMemory,r.after);
 }
 blocks+=expect.length;samples.sort((a,b)=>a-b);
 measurements.push({id:c.id,prepared:prepared.length,compressed:stream.length,blocks:expect.length,workBound:work,minMs:samples[0],medianMs:samples[1],maxMs:samples[2],linearMemoryBeforeMin:minMemory,linearMemoryAfterMax:maxMemory});
}
const first=baseline.cases[0],p=input(first),s=Uint8Array.from(Buffer.from(first.compressedHex,'hex'));
const trailing=Uint8Array.from([...s,0]),bad=Uint8Array.from(s);bad[0]=0;
const wrong=Uint8Array.from(p);wrong[0]=9;
for(const [prepared,stream,block,capacity,code] of [
 [p,s,0,100,-1],[p,s,4,19,-10],[p,s.slice(0,-1),4,100,-4],[p,bad,4,100,-5],[p,trailing,4,100,-6],
 [p.slice(0,1),s,4,100,-7],[wrong,s,4,100,-9],[p,new Uint8Array(4097),1,100,-3],
]){
 const r=invoke(prepared,stream,block,capacity);assert.equal(r.rc,code);assert(r.bytes.every(x=>x===42));
}
console.log(JSON.stringify({runtime:'Node compiled Blood WASM',version:process.version,cases:measurements.length,blocks,guards:8,repetitions:3,timingScope:'ABI invocation only, wall-clock observations not performance guarantees',linearMemoryScope:'memory.buffer byteLength before/after, not allocator peak',measurements}));
