import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const cases=JSON.parse(readFileSync(process.argv[2],'utf8'));
const {instance}=await WebAssembly.instantiate(readFileSync(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const inptr=e.blood_alloc(520,16)>>>0,outptr=e.blood_alloc(512,16)>>>0;
assert(inptr&&outptr);
let count=0,short=0;
function check(chip,kind,baud,raw,expected,label,capacity){
 const input=Buffer.from(raw,'hex');new Uint8Array(e.memory.buffer,inptr,520).set(input);
 new Uint8Array(e.memory.buffer,outptr,512).fill(0xa5);
 const got=e.esp_chip_observation_query(chip,kind,baud,inptr,input.length,outptr,capacity);
 const output=new Uint8Array(e.memory.buffer,outptr,512);
 const want=typeof expected==='number'?expected:expected.length/2>capacity?-2:expected.length/2;
 assert.equal(got,want,JSON.stringify([chip,kind,label,capacity]));
 if(got>=0)assert.equal(Buffer.from(output.slice(0,got)).toString('hex'),expected,JSON.stringify([chip,kind,label]));
 assert(output.slice(Math.max(0,got)).every(x=>x===0xa5),'partial output write');
}
try{
 for(const [chip,kind,baud,raw,expected,label] of cases){
  check(chip,kind,baud,raw,expected,label,512);count++;
  if(typeof expected==='string'){check(chip,kind,baud,raw,expected,label,expected.length/2-1);short++;}
 }
}finally{e.blood_free(outptr,512);e.blood_free(inptr,520);}
console.log(JSON.stringify({runtime:'wasm',cases:count,shortOutputChecks:short,unexpectedDivergences:0,noHardware:true}));
