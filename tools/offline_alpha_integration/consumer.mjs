import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const mod=new WebAssembly.Module(readFileSync(process.argv[2]+"/checksum.wasm"));
assert.deepEqual(WebAssembly.Module.imports(mod),[]);
assert.deepEqual(WebAssembly.Module.exports(mod).map(x=>x.name+":"+x.kind).sort(),["memory:memory","__wasm_call_ctors:function","blood_alloc:function","blood_free:function","__blood_last_trap_ptr:function","esp_checksum:function"].sort());
const {exports:e}=new WebAssembly.Instance(mod,{});
e.__wasm_call_ctors();
let count=0;
for(const data of [[],[1,2,3,255],Array.from({length:34},(_,i)=>i%2?255:0),Array.from({length:256},(_,i)=>i),Array(513).fill(127)]){
  const n=Math.max(1,data.length),p=e.blood_alloc(n,16)>>>0;
  assert.notEqual(p,0);
  try{
    new Uint8Array(e.memory.buffer).set(data,p);
    for(const state of [-1,0,239,-2147483648,2147483647]){
      let expected=state;for(const x of data)expected^=x;
      assert.equal(e.esp_checksum(p,data.length,state),expected);count++;
    }
  } finally{e.blood_free(p,n);}
}
console.log("PASS "+count+" WASM valid synthetic inputs; exact imports and exports");
