import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const d=JSON.parse(await readFile(new URL('../evidence/port-004-binary/baseline.json',import.meta.url),'utf8'));
const upstream=resolve(process.argv[2]??'../upstream');
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const names=['','InputLimit','UnknownFamily','BadMagic','TruncatedHeader','TruncatedExtendedHeader','InvalidDigestFlag','SegmentCount','TruncatedSegmentHeader','TruncatedSegment','SegmentAlignment','AddressOverflow','TruncatedChecksum','Checksum','TruncatedDigest','ShortOutput'];
function invoke(data,capacity,call){
 const n=Math.max(1,data.length),m=Math.max(1,capacity),i=e.blood_alloc(n,16)>>>0,o=e.blood_alloc(m,16)>>>0;
 assert(i&&o);
 try{
  let mem=new Uint8Array(e.memory.buffer);mem.set(data,i);mem.fill(0xa5,o,o+m);
  const rc=call(i,data.length,o,capacity);
  mem=new Uint8Array(e.memory.buffer);
  if(rc<0){assert(mem.subarray(o,o+m).every(x=>x===0xa5));return rc;}
  assert(rc<=capacity&&mem.subarray(o+rc,o+m).every(x=>x===0xa5));
  return mem.slice(o,o+rc);
 }finally{e.blood_free(o,m);e.blood_free(i,n);}
}
function parse(data,family,capacity=298){
 const b=invoke(data,capacity,(i,n,o,m)=>e.esp_image_parse(i,n,family,o,m));
 if(typeof b==='number'){assert(names[-b]);return {error:names[-b]};}
 const v=new DataView(b.buffer,b.byteOffset,b.length),count=b[24],segments=[];
 assert(b.length===26+17*count&&count<=16);
 for(let k=0;k<count;k++){
  const p=26+17*k,address=v.getUint32(p,true),fileOffset=v.getUint32(p+4,true),dataOffset=v.getUint32(p+8,true),length=v.getUint32(p+12,true);
  assert(dataOffset===fileOffset+8&&dataOffset+length<=data.length);
  segments.push({address,fileOffset,dataOffset,length,includeChecksum:b[p+16]===1,data:[...data.subarray(dataOffset,dataOffset+length)]});
 }
 return {family:b[0],version:b[1],flashMode:b[2],flashSizeFreq:b[3],entrypoint:v.getUint32(4,true),wpPin:b[8],drives:[...b.subarray(9,12)],chipId:b[12],minRev:b[13],minRevFull:v.getUint16(14,true),maxRevFull:v.getUint16(16,true),digestState:b[18],checksum:b[19],checksumEnd:v.getUint32(20,true),flags:b[25],segments};
}
const enc=new TextEncoder();
const decode=(data,cap=data.length)=>invoke(data,cap,(i,n,o,m)=>e.esp_base64_decode(i,n,o,m));
for(const c of d.images){const x=c.candidate??c.original;assert.deepEqual(parse(Uint8Array.from(c.input),c.family),x.error?{error:x.error}:x,c.id);}
for(const c of d.base64){
 const result=decode(enc.encode(c.input));assert.deepEqual(typeof result==='number'?{error:result===-2?'InvalidBase64':result}:{data:[...result]},c.original.error?{error:c.original.error}:c.original,c.id);
}
const hash=x=>createHash('sha256').update(x).digest('hex');
for(const s of d.stubs){
 const raw=await readFile(resolve(upstream,'node_modules/esp-flasher-stub/stubs',s.file));assert.equal(hash(raw),s.fileSha256);
 const result=decode(enc.encode(JSON.parse(raw)[s.field]));assert.equal(result.length,s.decodedLength);assert.equal(hash(result),s.decodedSha256);
}
assert.deepEqual(parse(new Uint8Array(33554433),1),{error:'InputLimit'});
assert.deepEqual(parse(Uint8Array.from(d.images[0].input),d.images[0].family,1),{error:'ShortOutput'});
assert.equal(decode(new Uint8Array(16777217),1),-1);
assert.equal(decode(enc.encode('YWJj'),2),-3);
console.log(JSON.stringify({runtime:'WASM in Node',images:d.images.length,imageParity:d.images.filter(c=>!c.candidate).length,imageDifferences:d.images.filter(c=>c.candidate).length,base64BrowserEntry:d.base64.length,base64NodeDifferences:d.base64.filter(c=>c.nodeDifference).length,stubHashes:d.stubs.length,boundaryChecks:4,unexpected:0}));
