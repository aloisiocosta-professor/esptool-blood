import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadProtocol} from '../web/protocol.mjs';
const upstream=resolve(process.argv[2]??'../upstream');
const {Transport}=await import(pathToFileURL(resolve(upstream,'lib/webserial.js')));
const baseline=JSON.parse(await readFile(new URL('../evidence/port-002/decode-baseline.json',import.meta.url),'utf8'));
const wasm=await readFile(new URL('../protocol.wasm',import.meta.url));
const core=await loadProtocol(wasm);
function normalize(error){
  if(!error)return undefined;
  if(error.startsWith('Invalid head'))return 'invalid-head';
  if(error.startsWith('Invalid SLIP escape'))return 'invalid-escape';
  if(error.startsWith('No serial data'))return 'partial';
  if(error.startsWith('Serial data stream stopped'))return 'silent';
  throw Error('unrecognized upstream error: '+error);
}
function candidate(spec){
  const packets=[];let state=0,parts=[];
  const wanted=spec.packets??1;
  for(const chunk of spec.chunks){
    const data=Uint8Array.from(chunk);let offset=0;
    while(offset<data.length){
      const decoded=core.slipDecodeChunk(data.subarray(offset),state);
      if(decoded.error)return {packets,error:decoded.error};
      assert(decoded.consumed>0 && decoded.consumed<=data.length-offset);
      offset+=decoded.consumed;state=decoded.state;parts.push(...decoded.bytes);
      if(decoded.complete){packets.push(parts);parts=[];if(packets.length===wanted)return {packets};}
    }
  }
  return {packets,error:state===0?'silent':'partial'};
}
for(const c of baseline.cases){
  const expected={packets:c.result.packets};const error=normalize(c.result.error);if(error)expected.error=error;
  assert.deepEqual(candidate(c),expected,c.id);
}
// Pinned original Transport.read is the oracle for whole frames; the Blood
// candidate receives the identical wire bytes split at deterministic boundaries.
let seed=0x65c02;const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
const original=new Transport({});
let count=0;
for(let i=0;i<1024;i++){
  const payload=Uint8Array.from({length:next()%513},()=>next()>>>24);
  const wire=original.slipWriter(payload);
  original.buffer=wire;
  const expected=[...await original.read(100)];
  const chunks=[];for(let j=0;j<wire.length;){const n=1+next()%29;chunks.push([...wire.subarray(j,j+n)]);j+=n;}
  assert.deepEqual(candidate({chunks}),{packets:[expected]});count++;
}
// More than one packet per input and recovery after typed protocol rejection.
assert.deepEqual(core.slipDecodeChunk(Uint8Array.of(66),0),{error:'invalid-head'});
assert.deepEqual(candidate({chunks:[[192,77,192]]}),{packets:[[77]]});
assert.throws(()=>core.slipDecodeChunk(Uint8Array.of(192),3),RangeError);
assert.deepEqual(core.slipDecodeChunk(new Uint8Array(),2),{state:2,consumed:0,bytes:new Uint8Array(),complete:false});
console.log(JSON.stringify({recordedCases:baseline.cases.length,randomCases:count,seed:'0x65c02',divergences:0,scope:'SLIP payloads and error categories; no serial lifecycle, panic detection, or hardware'},null,2));
