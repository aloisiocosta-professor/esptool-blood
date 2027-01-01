import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const cases=JSON.parse(readFileSync(process.argv[2],'utf8'));
const {instance}=await WebAssembly.instantiate(readFileSync(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;
e.__wasm_call_ctors?.();
const pointer=e.blood_alloc(64,16)>>>0;
assert(pointer);
let count=0,short=0;
function check(c,k,key,arg,expected,capacity){
 const before=()=>new Uint8Array(e.memory.buffer,pointer,64);
 before().fill(0xa5);
 const got=e.esp_chip_profile_query(c,k,key,arg,pointer,capacity);
 const output=before();
 const hex=expected===null?null:Buffer.from(expected,'hex');
 const want=hex===null?-1:hex.length>capacity?-2:hex.length;
 assert.equal(got,want,JSON.stringify([c,k,key,arg,capacity]));
 if(want>=0)assert.deepEqual(Buffer.from(output.slice(0,want)),hex);
 const written=Math.max(0,want);
 assert(output.slice(written).every(x=>x===0xa5),'output was overwritten outside returned length');
}
try{
 for(const [c,k,key,arg,expected] of cases){
  check(c,k,key,arg,expected,64);count++;
  if(expected!==null){check(c,k,key,arg,expected,expected.length/2-1);short++;}
 }
}finally{e.blood_free(pointer,64);}
console.log(JSON.stringify({runtime:'wasm',cases:count,shortOutputChecks:short,unexpectedDivergences:0,noHardware:true}));
