import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadProtocol } from '../web/protocol.mjs';
const upstream = resolve(process.argv[2] ?? '../upstream');
const { checksum } = await import(pathToFileURL(resolve(upstream, 'lib/util.js')));
const { Transport } = await import(pathToFileURL(resolve(upstream, 'lib/webserial.js')));
const original = new Transport({});
const wasm = await readFile(new URL('../protocol.wasm', import.meta.url));
const port = await loadProtocol(wasm);
const cases = [new Uint8Array(), Uint8Array.from([192,219,0,255]), Uint8Array.from({length:256},(_,i)=>i), new Uint8Array(65535).fill(192), new Uint8Array(65535).fill(219)];
let seed = 0x65c02;
const next = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed; };
for (let i=0;i<1024;i++) cases.push(Uint8Array.from({length: next()%513},()=>next()>>>24));
let checks=0;
for (const data of cases) {
  for (const state of [0xef,0,-1,2147483647,-2147483648]) { assert.equal(port.checksum(data,state),checksum(data,state)); checks++; }
  assert.deepEqual(port.slipEncode(data), original.slipWriter(data)); checks++;
}
assert.throws(()=>port.slipEncode(new Uint8Array(65536)),RangeError);
assert.throws(()=>port.checksum(Uint8Array.of(1),0.5),RangeError);
console.log(JSON.stringify({cases:cases.length,matched:checks,divergences:0,expectedRejections:2,seed:'0x65c02',wasmBytes:wasm.length,scope:'checksum + SLIP encoding only'},null,2));
