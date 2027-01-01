// Record actual upstream parseIntelHex, pinned to a7d2f6ff48eafa1a51b13986d9ea4a975e565912.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const root=resolve(process.argv[2] ?? '../upstream');
const expectedSha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==expectedSha)throw Error('upstream SHA mismatch');
const {parseIntelHex}=await import(pathToFileURL(resolve(root,'lib/index.js')));
const cases=[];
function record(type,address,data){
  const bytes=[data.length,address>>8,address&255,type,...data];
  bytes.push((-bytes.reduce((x,y)=>x+y,0))&255);
  return ':'+bytes.map(b=>b.toString(16).padStart(2,'0')).join('');
}
const eof=record(1,0,[]);
const file=(...records)=>[...records,eof].join('\n')+'\n';
function add(id,input,candidate){cases.push({id,input,...(candidate?{candidate}:{} )});}
add('upstream-sparse',file(record(0,0x1000,[0x11,0x22,0x33,0x44]),record(0,0x2000,[0xaa,0xbb])));
add('upstream-linear',file(record(4,0,[0,1]),record(0,16,[1,2,3])));
add('upstream-segment',file(record(2,0,[0x10,0]),record(0,32,[0x7e])));
const bad=record(0,0x1000,[0x11]);
add('upstream-checksum',file(bad.slice(0,-2)+((parseInt(bad.slice(-2),16)+1)&255).toString(16).padStart(2,'0')));
add('upstream-unordered',file(record(0,0x2000,[0xaa]),record(0,0x1000,[0x11,0x22])));
add('upstream-sector-overlap',file(record(0,0x1000,[0x11]),record(0,0x1002,[0x22])));
add('last-record-wins',file(record(0,0x1001,[8,9]),record(0,0x1000,[1,2,3]),record(0,0x1002,[7])));
add('cross-sector-contiguous',file(record(0,4095,[1]),record(0,4096,[2]),record(0,8192,[3])));
add('start-records-valid',file(record(3,0,[0,0,1,2]),record(5,0,[3,4,5,6]),record(0,0,[7])));
add('empty-with-eof',file());
add('zero-data',file(record(0,0,[])));
add('mixed-line-endings','  '+record(0,0,[9])+'\r\t'+eof+'\r\n');
add('bom', '\uFEFF'+file(record(0,0,[10])));
add('max-record-255',file(record(0,0x1000,Array.from({length:255},(_,i)=>i))));
add('base-switch',file(record(4,0,[0,2]),record(0,0,[1]),record(2,0,[0,0]),record(0,0,[2])));
add('unsupported',file(record(6,0,[1])));
add('bad-colon',file('hello'));
add('bad-hex',file(':01000000GGFF'));
add('bad-length',file(':0200000011ED'));
add('bad-address-length',file(record(4,0,[1])));
add('after-eof',eof+'\n'+record(0,0,[1])+'\n');
add('missing-eof',record(0,0,[1]),{error:'MissingEof',reason:'explicit EOF required'});
add('empty-missing-eof','',{error:'MissingEof',reason:'explicit EOF required'});
add('eof-with-data',record(1,0,[1]),{error:'RecordShape',reason:'EOF must have zero length/address'});
add('bad-start-shape',file(record(3,1,[1])),{error:'RecordShape',reason:'start address must have four bytes and zero offset'});
add('bad-base-offset',file(record(2,8,[0,1]),record(0,0,[1])),{error:'RecordShape',reason:'base record must have zero offset'});
add('high-unsigned-address',file(record(4,0,[128,0]),record(0,0,[12])),{regions:[{address:2147483648,data:[12]}],reason:'unsigned address instead of JS signed bitwise result'});
add('last-u32-address',file(record(4,0,[255,255]),record(0,65535,[7])),{regions:[{address:4294967295,data:[7]}],reason:'unsigned maximum address'});
add('address-overflow',file(record(4,0,[255,255]),record(0,65535,[7,8])),{error:'AddressOverflow',reason:'u32 range must not wrap'});
add('unicode-trimming','\u00A0'+file(record(0,0,[3])),{error:'RecordSyntax',reason:'ASCII whitespace only, optional leading UTF-8 BOM'});
let seed=0x18e5ca5e;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let k=0;k<64;k++){
  const records=[];
  for(let j=0;j<5;j++){
    const sector=(random()%8)*4096;
    const offset=sector+(random()%12);
    const bytes=Array.from({length:1+random()%8},()=>random()&255);
    records.push(record(0,offset,bytes));
    if(k%4===0)records.push(record(0,offset,bytes.map(x=>x^127)));
  }
  if(k%8===1)records[0]=records[0].slice(0,-2)+'zz';
  add('fuzz-'+k,file(...records));
}
function classify(message){
  if(/checksum/i.test(message))return 'Checksum';
  if(/does not start|not a valid record/.test(message))return 'RecordSyntax';
  if(/length does not match/.test(message))return 'RecordLength';
  if(/unsupported record type/.test(message))return 'RecordType';
  if(/must be 2 bytes/.test(message))return 'RecordShape';
  if(/data after end-of-file/.test(message))return 'AfterEof';
  if(/overlap/i.test(message))return 'SectorOverlap';
  throw Error('Unclassified original error: '+message);
}
for(const c of cases){
  try {
    const regions=parseIntelHex(c.input).map(x=>({address:x.address,data:[...x.data]}));
    c.original={regions};
  }catch(e){c.original={error:classify(e.message),message:e.message};}
  let fromBytes;
  try{fromBytes={regions:parseIntelHex(new TextEncoder().encode(c.input)).map(x=>({address:x.address,data:[...x.data]}))};}
  catch(e){fromBytes={error:classify(e.message),message:e.message};}
  if(JSON.stringify(fromBytes)!==JSON.stringify(c.original))throw Error('string/bytes mismatch: '+c.id);
}
console.log(JSON.stringify({upstream:expectedSha,algorithm:'deterministic LCG seed 0x18e5ca5e',cases},null,2));
