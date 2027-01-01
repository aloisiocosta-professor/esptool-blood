/** Actual compiled Blood test-only WASM planner. Production FFI untouched. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const [wasmPath,upstreamPath]=process.argv.slice(2),upstream=resolve(upstreamPath??'../upstream');
assert.equal(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),'a7d2f6ff48eafa1a51b13986d9ea4a975e565912');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const {CHIP_LIST,CHIP_DEFS}=await import(pathToFileURL(resolve(upstream,'lib/targets/index.js')));
const first=JSON.parse(readFileSync('evidence/port-003-flash-read/baseline.json','utf8'));
const extra=JSON.parse(readFileSync('evidence/port-003-spi-read/extra-baseline.json','utf8'));
const bytes=readFileSync(wasmPath),{instance}=await WebAssembly.instantiate(bytes,{});
const e=instance.exports;e.__wasm_call_ctors?.();
function call(name,args,len){
 const ptr=e.blood_alloc(Math.max(1,len),16)>>>0;assert(ptr);
 try{
  new Uint8Array(e.memory.buffer).fill(0xa5,ptr,ptr+Math.max(1,len));
  const rc=e[name](...args,ptr,len);
  return {rc,output:new Uint8Array(e.memory.buffer).slice(ptr,ptr+Math.max(1,len))};
 }finally{e.blood_free(ptr,Math.max(1,len));}
}
let originalCases=0,shortCanaries=0,zeroCorrections=0,seeded=0;
const hashes=createHash('sha256');
function check(c){
 const chip=CHIP_LIST.indexOf(c.chip)+1;assert(chip>0);
 const args=[chip,c.command??0x9f,c.input?.length??0,c.readBits??24,Number(c.address!==undefined),c.address??0,c.addressLen??0,c.dummyLen??0];
 const r=call('spi_test_plan',args,72);
 if(c.id==='read-too-many-bits'||c.id==='write-length-preflight'){
  assert.equal(r.rc,c.id==='read-too-many-bits'?-1:-2);assert(r.output.every(x=>x===0xa5));return;
 }
 assert(r.rc>0&&r.rc<=7,c.id);
 const profile=c.profile,view=new DataView(r.output.buffer);
 assert.equal(view.getUint32(0,true),profile.base+profile.usr);
 assert.equal(view.getUint32(4,true),profile.base+profile.usr2);
 assert.equal(view.getUint32(8,true),profile.base+profile.w0);
 assert.equal(view.getUint32(12,true),profile.base);
 const expected=[];
 for(const event of c.events.slice(2)){
  if(event.op!=='writeReg')break;
  expected.push([event.address>>>0,event.value>>>0]);
 }
 if(c.command===0x5a&&c.address===0){
  const place=expected.findIndex(x=>x[0]===profile.base+profile.w0);
  assert(place>=0);expected.splice(place,0,[profile.base+4,0]);zeroCorrections++;
 }
 assert.equal(r.rc,expected.length,c.id);
 const actual=Array.from({length:r.rc},(_,i)=>[view.getUint32(16+i*8,true),view.getUint32(20+i*8,true)]);
 assert.deepEqual(actual,expected,c.id);
 const short=call('spi_test_plan',args,16+r.rc*8-1);assert.equal(short.rc,-8);assert(short.output.every(x=>x===0xa5));shortCanaries++;
 hashes.update(JSON.stringify([c.id,actual]));
}
for(const c of [...first.spi,...extra.spi]){check(c);originalCases++}
// 256 seeded SFDP reads against live pinned JS implementation, never a replica.
let seed=0x65022401;
const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let i=0;i<256;i++){
 const name=CHIP_LIST[i%CHIP_LIST.length],chip=CHIP_DEFS[name],base=chip.SPI_REG_BASE;
 const address=next()&0xffffff,readBits=1+(next()%32),busyReads=next()%10,status=next(),events=[];
 const loader=new ESPLoader({transport:{getInfo:()=>'mock',tracing:false},baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
 loader.chip=chip;if(chip.SPI_ADDR_REG_MSB!==undefined)loader.SPI_ADDR_REG_MSB=chip.SPI_ADDR_REG_MSB;
 let polls=0;
 loader.readReg=async address=>{const value=address===base+chip.SPI_USR_OFFS?0xa5a5a5a5|0:address===base+chip.SPI_USR2_OFFS?0x12345678:address===base?polls++<busyReads?1<<18:0:address===base+chip.SPI_W0_OFFS?status|0:0;events.push({op:'readReg',address,value});return value;};
 loader.writeReg=async(address,value)=>{events.push({op:'writeReg',address,value});};
 await loader.runSpiflashCommand(0x5a,new Uint8Array(0),readBits,address,24,8);
 check({id:'seeded-'+i,chip:name,command:0x5a,address,readBits,addressLen:24,dummyLen:8,events,profile:{base,usr:chip.SPI_USR_OFFS,usr2:chip.SPI_USR2_OFFS,w0:chip.SPI_W0_OFFS}});
 seeded++;
}
let sizeCases=0,sizeShortCanaries=0;
for(const c of extra.sizes){
 const r=call('spi_test_size',[c.raw],6);
 if(c.value===null){assert.equal(r.rc,-1);assert(r.output.every(x=>x===0xa5));}
 else{
  assert.equal(r.rc,c.value.length);assert.equal(new TextDecoder().decode(r.output.slice(0,r.rc)),c.value);
  const s=call('spi_test_size',[c.raw],r.rc-1);assert.equal(s.rc,-8);assert(s.output.every(x=>x===0xa5));sizeShortCanaries++;
 }
 sizeCases++;
}
for(const [args,code] of [
 [[0,0x9f,0,24,0,0,0,0],-3],
 [[4,0x20,0,24,0,0,0,0],-4],
 [[4,0x9f,1,24,0,0,0,0],-5],
 [[4,0x5a,0,32,0,0,24,8],-5],
 [[4,0x5a,0,32,1,0x1000000,24,8],-5],
 [[4,0x9f,0,24,2,0,0,0],-5],
]){
 const r=call('spi_test_plan',args,72);assert.equal(r.rc,code);assert(r.output.every(x=>x===0xa5));
}
console.log(JSON.stringify({originalCases,seeded,seed:'0x65022401',sizeCases,zeroCorrections,shortCanaries,sizeShortCanaries,invalidCanaries:6,matchedPlanDigest:hashes.digest('hex'),wasmSha256:createHash('sha256').update(bytes).digest('hex'),scope:'test-only WASM pure planning and size mapping; no production FFI or effects'},null,2));
