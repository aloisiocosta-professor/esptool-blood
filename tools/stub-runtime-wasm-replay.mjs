/** Executes exact native simulated stub tests through real compiled Blood WASM.
 * Browser/physical/production FFI not touched. Raw pinned inputs passed only
 * in memory; neither source nor executable embeds/distributes vendor payload.
 */
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [wasmPath,casePath,upstreamPath,baselinePath]=process.argv.slice(2);
const root=resolve(upstreamPath),pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
assert.equal(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);
const lock=JSON.parse(readFileSync(resolve(root,'package-lock.json'))).packages['node_modules/esp-flasher-stub'];
const installed=JSON.parse(readFileSync(resolve(root,'node_modules/esp-flasher-stub/package.json')));
assert.equal(lock.version,'1.5.0');assert.equal(installed.version,lock.version);assert.equal(installed.license,'Apache-2.0 OR MIT');
assert.equal(lock.integrity,'sha512-EzT5sZXggqUB+yHeSPhKXKfmpzSaTtND7xbBEO19JTDnIfOhT6LA/yKYDmD12IDd6ZCGBpCb7pp15i3VXgqmNw==');
for(const license of ['LICENSE-APACHE','LICENSE-MIT'])assert(existsSync(resolve(root,'node_modules/esp-flasher-stub',license)));
const baselineBytes=readFileSync(baselinePath),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(baselineBytes),'302db98624fcb294abc13e6b51cd5e4bb274fad595affeab3ccb5f5ef5d69b2b');
const baseline=JSON.parse(baselineBytes);assert.equal(baseline.cases.length,18);
const cases=JSON.parse(readFileSync(casePath));assert.equal(cases.length,64);for(const [i,c] of cases.entries())assert.equal(c.index,i);
assert.deepEqual(cases.filter(x=>x.name.startsWith('stub oracle ')).map(x=>x.name.slice(12)),baseline.cases.filter(c=>!c.option.method).map(c=>c.option.id));
assert.equal(cases.filter(x=>x.name.startsWith('stub pure descriptor ')).length,2);
assert.equal(cases.filter(x=>x.name.startsWith('stub admission ')).length,3);
assert.equal(cases.filter(x=>x.name.startsWith('stub adversarial ')).length,43);
const {getStubJsonByChipName}=await import(pathToFileURL(resolve(root,'lib/stubFlasher.js')));
const profiles={s3:await getStubJsonByChipName('ESP32-S3',0),p4:await getStubJsonByChipName('ESP32-P4',0),p4rev:await getStubJsonByChipName('ESP32-P4',299)};
const bytes=readFileSync(wasmPath),encoder=new TextEncoder(),empty=new Uint8Array();
const provenance={};
for(const [key,p] of Object.entries(profiles)){
 assert(p);let info={};
 for(const [name,b64,decoded] of [['text',p.text,p.decodedText],['data',p.data,p.decodedData]]){
   const encoded=Buffer.from(b64,'utf8');
   assert.deepEqual(Buffer.from(b64,'base64'),Buffer.from(decoded));
   // Guard against embedding a complete asset in the compiled artifact.
   assert.equal(bytes.indexOf(encoded),-1,`${key}/${name} encoded asset embedded`);
   assert.equal(bytes.indexOf(Buffer.from(decoded)),-1,`${key}/${name} decoded asset embedded`);
   info[name]={length:decoded.length,sha256:sha(decoded)};
 }
 provenance[key]=info;
}
const encoded=profile=>[encoder.encode(profile.text),encoder.encode(profile.data)];
const s3=[...encoded(profiles.s3),empty,empty];
const p4=[...encoded(profiles.p4),...encoded(profiles.p4rev)];
const noInput=[empty,empty,empty,empty];
function argsFor(c){return c.scope==='stub_runtime'?noInput:c.name.includes('actual P4')?p4:s3;}
async function instantiate(){const {instance}=await WebAssembly.instantiate(bytes,{});const e=instance.exports;e.__wasm_call_ctors?.();return e;}
function invoke(e,index,inputs){
 const ptrs=[];let returned=false;
 try{
  for(const input of inputs){const n=Math.max(input.length,1),p=e.blood_alloc(n,16)>>>0;assert(p);ptrs.push([p,n,input.length]);new Uint8Array(e.memory.buffer,p,n).set(input);}
  const rc=e.stub_runtime_test_case(index,...ptrs.flatMap(([p,_n,len])=>[p,len]));returned=true;return rc;
 }finally{if(returned)for(const [p,n] of ptrs.reverse())e.blood_free(p,n);}
}
const e=await instantiate();assert.equal(typeof e.stub_runtime_test_case,'function','compiled stub mock runtime export missing');
assert.equal(invoke(e,-1,noInput),-2);assert.equal(invoke(e,66,noInput),-2);
for(const c of cases){assert.equal(invoke(e,c.index,argsFor(c)),0,c.name);console.log('PASS',c.index,c.name);}
for(const c of [...cases].reverse())assert.equal(invoke(e,c.index,argsFor(c)),0,c.name+' repeat');
// Deliberately false expectations confirm the compiled native test assertions
// and provider traces are exercised, not optimized away or replaced by JS.
for(const [index,label,inputs] of [[64,'wrong expected command',s3],[65,'unconsumed trace event',noInput]]){
 const isolated=await instantiate();assert.throws(()=>invoke(isolated,index,inputs),WebAssembly.RuntimeError,label);console.log('EXPECTED TRAP',label);
}
const normal=cases.find(c=>c.name==='stub oracle s3-uart');assert(normal);
const altered=s3.map(x=>x.slice());altered[0][0]=altered[0][0]===65?66:65;
const tampered=await instantiate();assert.throws(()=>invoke(tampered,normal.index,altered),WebAssembly.RuntimeError,'normal success expectation must trap for altered actual fixture');console.log('EXPECTED TRAP','tampered pinned input cannot pass normal success fixture');
const malformed=s3.map(x=>x.slice());malformed[0][0]=33;
assert.equal(invoke(await instantiate(),normal.index,malformed),-1,'typed decoder failure instead of success');
const projected=baseline.cases.filter(c=>!c.option.method).flatMap(c=>c.events.filter(e=>e.op==='command'||e.op==='read'));
console.log(JSON.stringify({upstream:pin,originalCases:18,originalRuntimeCases:16,directDescriptors:2,basePureAdmission:3,adversarialCases:43,executedCases:cases.length,repeatCases:cases.length,projectedOriginalEvents:projected.length,projectedOriginalCommands:projected.filter(x=>x.op==='command').length,projectedOriginalReads:projected.filter(x=>x.op==='read').length,negativeTraps:3,typedDecodeFailure:1,unknownIndex:2,wasmSha256:sha(bytes),baselineSha256:sha(baselineBytes),fixtureHashes:provenance,artifactCompleteAssetEmbeddingCheck:'PASS',scope:'actual compiled Blood native mock composition with fake effects; test-only WASM, no production async ABI or device'},null,2));
