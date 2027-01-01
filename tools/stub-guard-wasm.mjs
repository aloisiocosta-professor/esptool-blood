import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const j=JSON.parse(readFileSync(process.argv[2],'utf8'));
const {instance}=await WebAssembly.instantiate(readFileSync(new URL('../protocol.wasm',import.meta.url)),{});
const e=instance.exports;e.__wasm_call_ctors?.();
for(const row of j.cases){const [chip,rev,resident,offset,size,expected]=row;assert.equal(e.esp_stub_guard_check(chip,rev,resident,BigInt(offset),BigInt(size)),expected,JSON.stringify(row));}
console.log(JSON.stringify({runtime:'wasm',sourceCases:j.sourceCases,totalCases:j.cases.length,declaredDifferences:j.hardened,unexpected:0,noHardware:true}));
