import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {loadDigest} from '../web/digest.mjs';
const {md5}=await import(pathToFileURL(resolve(process.argv[2]??'../upstream','lib/md5.js')));
const lib=await loadDigest(await readFile(new URL('../protocol.wasm',import.meta.url)));
const baseline=JSON.parse(await readFile(new URL('../evidence/port-004-md5/baseline.json',import.meta.url),'utf8'));
const hex=bytes=>Buffer.from(bytes).toString('hex');
for(const f of baseline.fixtures){const data=Uint8Array.from({length:f.length},(_,i)=>(i*29+17)&255);assert.equal(createHash('sha256').update(data).digest('hex'),f.sha256);assert.equal(hex(md5(data)),f.md5);assert.equal(hex(lib.md5(data)),f.md5);}
let seed=6502;const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
for(let i=0;i<256;i++){const data=Uint8Array.from({length:next()%4097},()=>next()>>>24);assert.equal(hex(lib.md5(data)),hex(md5(data)));assert.equal(hex(lib.md5(data)),createHash('md5').update(data).digest('hex'));}
assert.throws(()=>lib.md5('abc'),TypeError);
console.log(JSON.stringify({recordedCases:baseline.fixtures.length,randomCases:256,maxRecordedBytes:16777216,seed:6502,divergences:0,scope:'MD5 compatibility only, no authentication/flash'},null,2));
