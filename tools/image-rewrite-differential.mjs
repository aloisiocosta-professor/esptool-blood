import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const fixtures=JSON.parse(await readFile(new URL('../evidence/port-004-binary/baseline.json',import.meta.url),'utf8')).images;
const cases=JSON.parse(await readFile(new URL('../evidence/port-004-rewrite/baseline.json',import.meta.url),'utf8')).cases;
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
function invoke(data,c,capacity=data.length){
  const n=Math.max(1,data.length),m=Math.max(1,capacity),i=e.blood_alloc(n,16)>>>0,o=e.blood_alloc(m,16)>>>0;assert(i&&o);
  try{
    let mem=new Uint8Array(e.memory.buffer);mem.set(data,i);mem.fill(0xa5,o,o+m);
    const rc=e.esp_image_rewrite(i,data.length,c.family,c.address,c.bootOffset,c.resolved.mode,c.resolved.frequency,c.resolved.size,o,capacity);
    mem=new Uint8Array(e.memory.buffer);assert(mem.subarray(i,i+data.length).every((b,j)=>b===data[j]));
    if(rc!==1){assert(mem.subarray(o,o+m).every(b=>b===0xa5));return {status:rc};}
    assert(capacity>=data.length&&mem.subarray(o+data.length,o+m).every(b=>b===0xa5));return {status:rc,output:[...mem.subarray(o,o+data.length)]};
  }finally{e.blood_free(o,m);e.blood_free(i,n);}
}
for(const c of cases){const fixture=fixtures.find(x=>x.id===c.image),exp=c.candidate??c.original;assert.deepEqual(invoke(Uint8Array.from(fixture.input),c),exp.status===1?exp:{status:exp.status},c.id);}
const good=cases.find(x=>x.id==='digest'),data=Uint8Array.from(fixtures.find(x=>x.id===good.image).input);
assert.deepEqual(invoke(data,good,1),{status:-6});
assert.deepEqual(invoke(new Uint8Array(33554433),good,1),{status:-1});
assert.deepEqual(invoke(data,{...good,family:2}),{status:-2});
assert.deepEqual(invoke(data,{...good,resolved:{mode:5,frequency:0,size:32}}),{status:-5});
assert.deepEqual(invoke(data,{...good,resolved:{mode:1,frequency:0,size:33}}),{status:-5});
assert.deepEqual(invoke(data,{...good,resolved:{mode:1,frequency:16,size:32}}),{status:-5});
console.log(JSON.stringify({runtime:'WASM in Node',cases:cases.length,parityMatches:cases.filter(c=>!c.candidate).length,documentedDifferences:cases.filter(c=>c.candidate).length,boundaryChecks:6,unexpected:0}));
