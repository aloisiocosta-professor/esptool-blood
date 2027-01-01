/** Standalone pure WASM projection of #24 original flash-read traces.
 * No real commands or transport; session status/transport errors remain
 * integration obligations. All generated data is synthetic.
 */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const baseline=JSON.parse(await readFile('evidence/port-003-flash-read/baseline.json','utf8'));
const {instance}=await WebAssembly.instantiate(await readFile('protocol.wasm'),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const view=()=>new Uint8Array(e.memory.buffer);
const hash=(data,kind='sha256')=>createHash(kind).update(data).digest('hex');
function invoke(symbol,args,outputLength){
 const o=e.blood_alloc(outputLength,16)>>>0;assert(o);
 try{
  view().fill(0xa5,o,o+outputLength);
  const rc=e[symbol](...args,o,outputLength);
  return {rc,output:view().slice(o,o+outputLength)};
 }finally{e.blood_free(o,outputLength);}
}
function normalized(data){
 const i=e.blood_alloc(Math.max(1,data.length),16)>>>0;assert(i);
 try{view().set(data,i);return invoke('esp_flash_md5_normalize',[i,data.length],32);}
 finally{e.blood_free(i,Math.max(1,data.length));}
}
function verify(data,digest){
 const n=Math.max(data.length,1),k=Math.max(digest.length,1);
 const i=e.blood_alloc(n,16)>>>0,o=e.blood_alloc(k,16)>>>0;assert(i&&o);
 try{view().set(data,i);view().set(digest,o);return e.esp_flash_read_verify(i,data.length,o,digest.length);}
 finally{e.blood_free(o,k);e.blood_free(i,n);}
}
const bytes=(length,seed=17)=>Uint8Array.from({length},(_,i)=>(i*37+seed)&255);
const get32=data=>new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(0,true);
let md5Cases=0,readCases=0,divergences=[],statusPending=0,hostPending=0;
for(const c of baseline.md5){
 if(c.addr<0){assert.equal(c.events[1].bytes[8],255);divergences.push(c.id+' host must reject signed negative before u32 ABI');md5Cases++;continue;}
 const r=invoke('esp_flash_md5_request',[c.addr,c.size,Number(c.stub)],20);
 if(c.addr+c.size>4294967296){assert.equal(r.rc,-1,c.id);divergences.push(c.id+' overflowing range rejected');const valid=invoke('esp_flash_md5_request',[0,c.size,Number(c.stub)],20);assert.equal(valid.rc,c.stub?16:32);assert.equal(get32(valid.output.slice(16)),Math.ceil(c.events.find(x=>x.op==='read').timeout),'independent valid range ceil');divergences.push(c.id+' independent valid range ceil fractional timeout');md5Cases++;continue;}
 assert.equal(r.rc,c.stub?16:32,c.id);
 assert.deepEqual([...r.output.slice(0,16)],c.events.find(x=>x.op==='write').bytes.slice(8),c.id+' request');
 assert.equal(get32(r.output.slice(16)),Math.ceil(c.events.find(x=>x.op==='read').timeout),c.id+' timeout');
 if(c.id==='rom-fractional-timeout')divergences.push(c.id+' ceil fractional timeout');
 if(c.result.error){statusPending++;md5Cases++;continue;}
 const n=normalized(Uint8Array.from(c.response.slice(0,r.rc)));
 if(c.id==='rom-nonhex'){assert.equal(n.rc,-5);assert(n.output.every(x=>x===0xa5));divergences.push(c.id+' invalid ASCII rejected');}
 else {assert.equal(n.rc,32);assert.equal(new TextDecoder().decode(n.output),c.result.digest,c.id+' digest');}
 md5Cases++;
}
for(const c of baseline.read){
 const r=invoke('esp_flash_read_request',[c.addr,c.size,1],16);
 assert.equal(r.rc,16,c.id);
 assert.deepEqual([...r.output],c.events.find(x=>x.op==='write').bytes.slice(8),c.id+' request');
 if(c.reply||c.status||c.unsupported){statusPending++;readCases++;continue;}
 let received=0,empty=0,data=[],acks=[],bad=0;
 for(const frame of c.frames){
  if(frame===null){hostPending++;bad=-9;break;}
  const p=bytes(frame.length,frame.seed),next=invoke('esp_flash_read_progress',[c.size,received,empty,p.length],6);
  if(next.rc<0){assert(next.output.every(x=>x===0xa5),'no ACK output on failure');bad=next.rc;break;}
  received=get32(next.output);empty=next.output[4];
  if(next.rc){assert.equal(next.output[5],next.rc);data.push(p);acks.push([...next.output.slice(0,4)]);}
 }
 const originalAcks=c.events.filter(x=>x.op==='write').slice(1).map(x=>x.bytes);
 if(c.id==='oversize-tail'||c.id==='oversize-block'){assert.equal(bad,-5);assert.equal(acks.length,0);assert.equal(originalAcks.length,1);divergences.push(c.id+' rejected before ACK');}
 else if(c.id==='short-interior'){assert.equal(bad,-5);assert.equal(acks.length,0);assert.equal(originalAcks.length,0);}
 else {
  assert.deepEqual(acks,originalAcks,c.id+' ACK sequence');
  if(bad===0){
   assert.equal(received,c.size,c.id+' received size');
   const all=Buffer.concat(data);let digest=Buffer.from(hash(all,'md5'),'hex');
   if(c.digest==='wrong')digest=Buffer.alloc(16);
   if(c.digest==='short')digest=Buffer.alloc(15);
   if(c.digest==='none'){hostPending++;readCases++;continue;}
   const status=verify(all,digest);
   assert.equal(status,c.digest==='wrong'?-7:c.digest==='short'?-4:0,c.id+' digest');
   if(!c.result.error){assert.equal(hash(all),c.result.received.sha256);assert.equal(all.length,c.result.received.length);}
  }
 }
 readCases++;
}
// Random bounded independent progression expectations against actual WASM.
let seed=12345;
const random=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
for(let i=0;i<1024;i++){
 const size=(random()%50000)+1,received=random()%size,empty=random()%17,frame=(i%4===0)?0:(i%4===1)?4096:random()%5000;
 const result=invoke('esp_flash_read_progress',[size,received,empty,frame],6);
 const remaining=size-received;
 let expected;
 if(frame===0)expected=empty===16?-6:0;
 else if(frame>4096||frame>remaining||frame<4096&&frame<remaining)expected=-5;
 else expected=frame===remaining?2:1;
 assert.equal(result.rc,expected,'seeded case '+i);
 if(expected<0)assert(result.output.every(x=>x===0xa5),'failure output unchanged');
 else {assert.equal(get32(result.output),received+frame);assert.equal(result.output[4],frame===0?empty+1:0);}
}
const largest=bytes(16777216);assert.equal(verify(largest,Buffer.from(hash(largest,'md5'),'hex')),0,'16 MiB compatibility digest');
assert.equal(invoke('esp_flash_read_request',[0,16777216,1],16).rc,16);
assert.equal(invoke('esp_flash_read_request',[0,16777217,1],16).rc,-1);
console.log(JSON.stringify({md5Cases,readCases,statusPending,hostPending,spiCasesNotImplemented:baseline.spi.length,documentedDifferences:divergences,randomProgressCases:1024,seedInitial:12345,largestVerifiedBytes:largest.length,scope:'pure Blood WASM projection, no ROM commands or physical hardware'},null,2));
