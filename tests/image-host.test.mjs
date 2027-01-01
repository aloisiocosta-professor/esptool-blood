import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {loadImageHost} from '../web/image.mjs';
import assert from 'node:assert/strict';
import {runImageCases} from './image-host-cases.mjs';
const load=async name=>JSON.parse(await readFile(new URL('../evidence/port-004-'+name+'/baseline.json',import.meta.url),'utf8'));
const [hex,binary,rewrite]=await Promise.all(['intelhex','binary','rewrite'].map(load));
const wasm=await readFile(new URL('../protocol.wasm',import.meta.url));
const n=await runImageCases(wasm,{hex,binary,rewrite});
console.log('PASS: '+n+' image host checks; Blood WASM, no hardware');

const upstream=resolve(process.argv[2]??'../upstream'), host=await loadImageHost(wasm);
const hash=x=>createHash('sha256').update(x).digest('hex');
for(const s of binary.stubs){
 const raw=await readFile(resolve(upstream,'node_modules/esp-flasher-stub/stubs',s.file));
 assert.equal(hash(raw),s.fileSha256);
 const decoded=host.decodeBase64(JSON.parse(raw)[s.field]);
 assert.equal(decoded.length,s.decodedLength);assert.equal(hash(decoded),s.decodedSha256);
}
console.log('PASS: '+binary.stubs.length+' pinned stub decoded lengths and SHA-256; no stub execution or payload vendoring');
