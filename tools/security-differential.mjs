import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const b=JSON.parse(await readFile(new URL('../evidence/port-003-security/baseline.json',import.meta.url),'utf8'));
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
const mem=()=>new Uint8Array(e.memory.buffer);
function buffers(data,size,fn){
 const n=Math.max(1,data.length),m=Math.max(1,size),i=e.blood_alloc(n,16)>>>0,o=e.blood_alloc(m,16)>>>0;
 assert(i&&o);try{mem().set(data,i);return fn(i,o);}finally{e.blood_free(o,m);e.blood_free(i,n);}
}
for(const [key,fn,field] of [['byId',e.esp_chip_name_by_id,'id'],['byMagic',e.esp_chip_name_by_magic,'magic']])for(const c of b[key]){
 const got=buffers(new Uint8Array(),32,(_,o)=>{const n=fn(c[field],o,32);assert(n>=0&&n<=32);return new TextDecoder().decode(mem().slice(o,o+n));});
 assert.equal(got,c.name??'');
}
for(const c of b.flags){let bit=0;for(const flag of Object.values(c.parsed))assert.equal(e.esp_security_flag(c.value,bit++),Number(flag));}
let parsed=0;
for(const c of b.security){
 const x=c.result.info;if(!x)continue;const n=x.chipId===null?12:20;
 const data=Uint8Array.from(c.packets.at(-1).slice(8,8+n));
 const actual=buffers(data,21,(i,o)=>{assert.equal(e.esp_security_parse(i,data.length,o,21),21);const d=new DataView(e.memory.buffer,o,21);return {flags:d.getUint32(0,true),flashCryptCnt:d.getUint8(4),keyPurposes:[...mem().slice(o+5,o+12)],chipId:d.getUint8(12)?d.getUint32(13,true):null,apiVersion:d.getUint8(12)?d.getUint32(17,true):null};});
 const {parsedFlags,...expected}=x;assert.deepEqual(actual,expected,c.id);let bit=0;for(const value of Object.values(parsedFlags))assert.equal(e.esp_security_flag(actual.flags,bit++),Number(value));parsed++;
}
console.log(JSON.stringify({idCases:b.byId.length,magicCases:b.byMagic.length,flagWords:b.flags.length,parsedSecurityCases:parsed,unexpectedDivergences:0,scope:'WASM pure exports, not transport or actual identification'}));
