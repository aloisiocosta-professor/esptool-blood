import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const baseline=JSON.parse(await readFile(new URL('../evidence/port-004-intelhex/baseline.json',import.meta.url),'utf8'));
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const names=['','InputLimit','DataLimit','RegionLimit','RecordSyntax','RecordLength','Checksum','RecordType','RecordShape','MissingEof','AfterEof','AddressOverflow','SectorOverlap','ShortOutput'];
const enc=new TextEncoder();
function parse(input,capacity=Math.min(4227076,input.length+4)){
  const data=typeof input==='string'?enc.encode(input):input;
  const n=Math.max(1,data.length),m=Math.max(1,capacity);
  const i=e.blood_alloc(n,16)>>>0;assert(i);
  const o=e.blood_alloc(m,16)>>>0;assert(o);
  try{
    let mem=new Uint8Array(e.memory.buffer);
    mem.set(data,i);mem.fill(0xa5,o,o+m);
    const rc=e.esp_intelhex_parse(i,data.length,o,capacity);
    // Memory may grow during parsing; reacquire view.
    mem=new Uint8Array(e.memory.buffer);
    if(rc<0){assert(names[-rc]);assert(mem.subarray(o,o+m).every(v=>v===0xa5));return {error:names[-rc]};}
    assert(rc>=4&&rc<=capacity);assert(mem.subarray(o+rc,o+m).every(v=>v===0xa5));
    const view=new DataView(e.memory.buffer,o,rc);
    const count=view.getUint32(0,true),regions=[];
    let cursor=4;assert(count<=4096);
    for(let k=0;k<count;k++){
      assert(cursor+8<=rc);
      const address=view.getUint32(cursor,true),length=view.getUint32(cursor+4,true);cursor+=8;
      assert(length>0&&cursor+length<=rc);
      regions.push({address,data:[...mem.subarray(o+cursor,o+cursor+length)]});cursor+=length;
    }
    assert.equal(cursor,rc);return {regions};
  } finally {e.blood_free(o,m);e.blood_free(i,n);}
}
function expected(c){const x=c.candidate??c.original;return x.error?{error:x.error}:{regions:x.regions};}
for(const c of baseline.cases)assert.deepEqual(parse(enc.encode(c.input)),expected(c),c.id);
assert.deepEqual(parse(enc.encode(':021000001122BB\n:00000001FF\n'),4),{error:'ShortOutput'});
assert.deepEqual(parse(new Uint8Array(16777217),4),{error:'InputLimit'});
function rec(type,address,data){
  const bytes=[data.length,address>>8,address&255,type,...data];
  bytes.push((-bytes.reduce((a,b)=>a+b,0))&255);
  return ':'+bytes.map(b=>b.toString(16).padStart(2,'0')).join('')+'\n';
}
const eof=rec(1,0,[]);
let sparse=[];
for(let k=0;k<4097;k++){
  if(k%16===0)sparse.push(rec(4,0,[k>>12,(k>>4)&255]));
  sparse.push(rec(0,(k%16)*4096,[1]));
}
assert.deepEqual(parse(enc.encode(sparse.join('')+eof),4),{error:'RegionLimit'});
assert.deepEqual(parse(enc.encode(rec(0,0,new Array(255).fill(0)).repeat(Math.floor(4194304/255)+1)+eof),4),{error:'DataLimit'});
console.log(JSON.stringify({runtime:'WASM in Node',cases:baseline.cases.length,parityMatches:baseline.cases.filter(c=>!c.candidate).length,documentedDifferences:baseline.cases.filter(c=>c.candidate).length,boundaryChecks:4,unexpected:0}));
