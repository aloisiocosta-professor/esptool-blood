import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const bytes=readFileSync(process.argv[2]),fixture=JSON.parse(readFileSync(process.argv[3],"utf8"));
const {instance}=await WebAssembly.instantiate(bytes,{});
const e=instance.exports;e.__wasm_call_ctors?.();
assert.equal(e.wp_vendor(),0x1a86);
assert.equal(e.wp_read_limit(),64);
function invoke(input,outLength,call){
  const n=Math.max(input.length,1),m=Math.max(outLength,1);
  let i=0,o=0;
  try{
    i=e.blood_alloc(n,16)>>>0;o=e.blood_alloc(m,16)>>>0;assert(i&&o);
    new Uint8Array(e.memory.buffer,i,n).set(input);
    new Uint8Array(e.memory.buffer,o,m).fill(0x42);
    const rc=call(i,input.length,o,outLength);
    const result=[...new Uint8Array(e.memory.buffer,o,m)];
    if(rc<0)assert(result.every(x=>x===0x42),"failure modified output");
    return {rc,result};
  }finally{if(o)e.blood_free(o,m);if(i)e.blood_free(i,n);}
}
let matched=0,deliberate=0,short=0,additional=0;
const knownAbsentCurrent=new Set(["skip-nonvendor-and-partial","max-ids"]);
for(const c of fixture.descriptorCases){
  const absentCurrent=c.interfaces.some(i=>!i.alternates.some(a=>a.alternateSetting===i.alternate.alternateSetting));
  assert.equal(absentCurrent,knownAbsentCurrent.has(c.name),"unexpected current membership classification: "+c.name);
  const input=Uint8Array.from(c.bytes);
  const {rc,result}=invoke(input,5,(i,n,o,m)=>e.wp_select(i,n,o,m));
  if(c.divergence||absentCurrent){assert.equal(rc,-4,c.name);deliberate++;}
  else if(!c.original){assert.equal(rc,-6,c.name);matched++;}
  else{
    assert.equal(rc,5,c.name);assert.deepEqual([result[0],result[3],result[4]],c.original,c.name);
    const rows=c.interfaces.flatMap(i=>i.alternates.map(a=>({i,a})));
    const chosen=rows.find(({i,a})=>i.interfaceNumber===c.original[0]&&a.interfaceClass===255&&a.endpoints.some(x=>x.type==="bulk"&&x.direction==="in")&&a.endpoints.some(x=>x.type==="bulk"&&x.direction==="out"));
    assert.equal(result[1],chosen.a.alternateSetting);assert.equal(result[2],chosen.i.alternate.alternateSetting);
    matched++;
  }
  for(let n=0;n<5;n++){
    const {rc}=invoke(input,n,(i,len,o,m)=>e.wp_select(i,len,o,m));assert.equal(rc,-11);short++;
  }
}
for(const d of fixture.devices){
  const rc=e.wp_admit(d.vendorId,d.productId);
  const expected=d.vendorId!==0x1a86?-1:d.productId===0x55d3?-2:1;
  assert.equal(rc,expected);
  if(d.vendorId!==0x1a86)deliberate++;else {assert.equal(rc===1,d.accepted);matched++;}
}
for(const c of fixture.reads){
  let count=0,calls=0,clears=0,done=false,err=0;
  for(const [status,len] of c.sequence){
    const normalized=status==="ok"?0:status==="stall"?1:2;
    const {rc,result}=invoke([],1,(_i,_n,o,m)=>e.wp_read(count,normalized,len,o,m));
    calls++;
    if(rc<0){err=rc;break;}
    assert(rc===0||rc===1||rc===2);
    if(rc===2){clears++;assert.equal(status,"stall");}
    if(rc===1)assert.equal(len,0);
    if(rc===0){done=true;assert.equal(status,"ok");assert(len>0);assert.equal(result[0],0);break;}
    assert.equal(result[0],count+1);count=result[0];
  }
  if(c.divergence){
    const expected=c.divergence==="bounded-retry"?-8:c.divergence==="unsupported-status"?-9:-10;
    assert.equal(err,expected,c.name);assert(!done);
    if(expected===-8){assert.equal(calls,101);assert.equal(clears,c.sequence.slice(0,100).filter(x=>x[0]==="stall").length);}
    else assert.equal(calls,1);
    deliberate++;
  }else{assert(done);assert.equal(err,0);assert.equal(calls,c.original.consumed);assert.equal(clears,c.original.clears);matched++;}
}
for(const descriptor of [[1,0,0,255], [1,0,0,255,1,0,0], [1,0,0,255,1,2,0,2],[1,0,0,255,1,0,2,2],[1,0,0,255,2,0,0,2,1,0,2],[1,0,0,255,0,1,0,0,255,0],[1,0,0,255,0,1,1,1,255,0]]){
  const {rc}=invoke(Uint8Array.from(descriptor),5,(i,n,o,m)=>e.wp_select(i,n,o,m));assert.equal(rc,-4);additional++;
}
for(const [input,expected] of [[new Uint8Array(24321),-5],[Uint8Array.of(1,0,0,255,31),-5]]){
  assert.equal(invoke(input,5,(i,n,o,m)=>e.wp_select(i,n,o,m)).rc,expected);additional++;
}
assert.equal(e.wp_admit(65536,0),-3);assert.equal(e.wp_admit(0x1a86,65536),-3);additional+=2;
let state=0;
for(const [status,len] of [[1,0],[0,0],[0,64],[1,0]]){
  const before=state;
  const {rc,result}=invoke([],1,(_i,_n,o,m)=>e.wp_read(state,status,len,o,m));
  assert.equal(rc,status===1?2:len===0?1:0);state=result[0];assert.equal(state,len>0?0:before+1);additional++;
}
assert.equal(invoke([],1,(_i,_n,o,m)=>e.wp_read(101,0,1,o,m)).rc,-7);additional++;
assert.equal(invoke([],1,(_i,_n,o,m)=>e.wp_read(0,-1,1,o,m)).rc,-9);additional++;
assert.equal(invoke([],0,(_i,_n,o,m)=>e.wp_read(0,0,1,o,m)).rc,-11);additional++;
// Independent structural fuzz, not a claim of original parity for malformed data.
let seed=0x21cafe5d;
const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0;};
let fuzz=0,fuzzCanaries=0;
for(let i=0;i<2048;i++){
  let input;
  if(i%2===0)input=Uint8Array.from({length:random()%161},()=>random()&255);
  else {
    const source=fixture.descriptorCases[random()%fixture.descriptorCases.length].bytes;
    input=Uint8Array.from(source.length?source:[0]);
    const at=random()%input.length;input[at]=random()&255;
  }
  const run=()=>invoke(input,5,(p,n,o,m)=>e.wp_select(p,n,o,m));
  const a=run(),b=run();
  assert.deepEqual(a,b,"non-deterministic policy");
  assert([5,-4,-5,-6].includes(a.rc));
  if(a.rc===5)assert(a.result[3]>=1&&a.result[3]<=15&&a.result[4]>=1&&a.result[4]<=15);
  assert.equal(invoke(input,4,(p,n,o,m)=>e.wp_select(p,n,o,m)).rc,-11);
  fuzz++;fuzzCanaries++;
}
// Exact independent review failures and membership order, through real Wasm.
for(const malformed of [
  [4,3,99,255,2,0,0,2,0,1,3],
  [4,0,0,255,2,0,0,2,0,1,3,7,1,99,2,0],
  [7,1,99,2,0]
]){
  const input=Uint8Array.from(malformed);
  assert.equal(invoke(input,5,(i,n,o,m)=>e.wp_select(i,n,o,m)).rc,-4);
  additional++;
}
const currentLater=Uint8Array.of(4,3,0,255,2,0,0,2,0,1,3,4,0,0,2,0);
const later=invoke(currentLater,5,(i,n,o,m)=>e.wp_select(i,n,o,m));
assert.equal(later.rc,5);assert.deepEqual(later.result,[4,3,0,2,3]);additional++;
const maximum=[];
for(let i=0;i<256;i++){
  maximum.push(255,i,255,i===255?255:2,30);
  for(let d=0;d<2;d++)for(let n=1;n<=15;n++)maximum.push(0,d,n);
}
assert.equal(maximum.length,24320);
const max=invoke(Uint8Array.from(maximum),5,(i,n,o,m)=>e.wp_select(i,n,o,m));
assert.equal(max.rc,5);assert.deepEqual(max.result,[255,255,255,15,15]);additional++;
console.log(JSON.stringify({scope:"isolated test-only WASM ABI; production package not changed, no host integration/hardware",matched,deliberate,shortOutputCanaries:short,additional,fuzz,fuzzCanaries,fuzzSeed:"0x21cafe5d"}));
