import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=resolve(process.argv[2]??'../upstream');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream');
const load=async file=>import(pathToFileURL(resolve(root,'lib',file)));
const {loadFirmwareImage}=await load('image/index.js');
const {decodeBase64Data}=await load('stubFlasher.js');
const {default:browserAtob}=await import(pathToFileURL(resolve(root,'node_modules/atob-lite/atob-browser.js')));
const chips={};
for(const file of readdirSync(resolve(root,'lib/targets')).filter(x=>/^esp.*\.js$/.test(x))){
  const mod=await load('targets/'+file);
  const klass=Object.values(mod).find(x=>typeof x==='function'&&x.name.endsWith('ROM'));
  const chip=new klass();chips[chip.CHIP_NAME]=chip;
}
const hash=x=>createHash('sha256').update(x).digest();
function u32(v){const out=Buffer.alloc(4);out.writeUInt32LE(v>>>0);return out;}
function hdr(m,n,mode=2,size=32,entry=0x40080000){return Buffer.concat([Buffer.from([m,n,mode,size]),u32(entry)]);}
function seg(addr,payload){return Buffer.concat([u32(addr),u32(payload.length),Buffer.from(payload)]);}
function built({family=1,chipId=0,segments=[[0x3ffb0000,[1,2,3,4]]],digest=true,trailing=[],v2=false,v2Count=4,v2Disagree=false}={}){
  const pieces=[];
  if(v2)pieces.push(hdr(0xea,v2Count,v2Disagree?3:2,32,0x40080000),seg(0,[0xaa,0xbb,0xcc,0xdd]));
  pieces.push(hdr(0xe9,segments.length));
  if(family===1){const ext=Buffer.alloc(16);ext.set([0xee,0x21,0x43,0x65,chipId,2,0x34,0x12,0x78,0x56]);ext[15]=Number(digest);pieces.push(ext);}
  let check=0xef;
  for(const [addr,payload] of segments){
    pieces.push(seg(addr,payload));
    // Original ImageSegment inserts zero padding for nonzero-address segments.
    if(addr!==0&&payload.length%4)pieces.push(Buffer.alloc(4-payload.length%4));
    for(const b of payload)check^=b;
  }
  const body=Buffer.concat(pieces);
  const pad=Buffer.alloc(16-body.length%16);pad[pad.length-1]=check;
  const data=Buffer.concat([body,pad]);
  return {data:Buffer.concat([data,family===1&&digest?hash(data):Buffer.alloc(0),Buffer.from(trailing)]),checksumEnd:data.length};
}
const cases=[];
function add(id,chip,family,input,candidate,checksumEnd){cases.push({id,chip,family,input:[...input],...(candidate?{candidate}:{}),...(checksumEnd!==undefined?{fixtureChecksumEnd:checksumEnd}:{})});}
for(const [name,chip] of Object.entries(chips).sort()){
  const f=name==='ESP8266'?0:1;
  const image=built({family:f,chipId:chip.IMAGE_CHIP_ID??0,trailing:[0xde,0xad]});
  add('family-'+name,name,f,image.data,undefined,image.checksumEnd);
}
for(const len of [0,4,8,12,16,15,31,32]){
  const image=built({segments:[[len%4?0:0x3ffb0000,Array.from({length:len},(_,j)=>j)]],digest:true,trailing:[0xfa]});
  add('alignment-'+len,'ESP32',1,image.data,undefined,image.checksumEnd);
}
for(const [id,o] of [
 ['no-digest',{digest:false,trailing:[9,8,7]}],['zero-segments',{segments:[]}],
 ['two-segments',{segments:[[0x3ffb0000,[1,2,3,4]],[0x40080000,[5,6,7,8]]]}],
 ['max-segments',{segments:Array.from({length:16},(_,i)=>[0x3ffb0000+i*4,[i,0,0,0]])}],
 ['legacy-v2',{family:0,v2:true}],['legacy-v2-warnings',{family:0,v2:true,v2Count:3,v2Disagree:true}],
 ['legacy-v2-zero-ram',{family:0,v2:true,segments:[]}],
]){
 const x=built(o);add(id,o.family===0?'ESP8266':'ESP32',o.family??1,x.data,undefined,x.checksumEnd);
}
const good=built();
function mutate(id,at,value){const data=Buffer.from(good.data);data[at]=value;add(id,'ESP32',1,data);}
mutate('bad-magic',0,0xaa);
mutate('invalid-digest-flag',23,2);
mutate('corrupt-checksum',good.checksumEnd-1,0);
mutate('invalid-digest-content',good.checksumEnd,good.data[good.checksumEnd]^255);
for(const [id,n] of [['truncated-common',7],['truncated-extended',22],['truncated-segment-header',30],['truncated-segment',34],['truncated-checksum',40],['truncated-digest',good.checksumEnd+31]]) add(id,'ESP32',1,good.data.subarray(0,n));
const count=built({segments:Array.from({length:17},(_,i)=>[0x3ffb0000+i*4,[i,0,0,0]])});add('too-many-segments','ESP32',1,count.data);
const v1=built({family:0,segments:[[0x3ffe8000,[1,2,3]]]});add('reject-nonzero-unaligned','ESP8266',0,v1.data,{error:'SegmentAlignment',reason:'do not silently add zero bytes to wire segment'});
const over=built({family:0,segments:[[0xffffffff,[1,2,3,4]]]});add('reject-address-overflow','ESP8266',0,over.data,{error:'AddressOverflow',reason:'segment end must be representable in u32 space'});
add('empty-legacy','ESP8266',0,Buffer.alloc(0),{error:'TruncatedHeader',reason:'empty file classified as structural truncation'});
const noDigest=built({digest:false});add('unsupported-family','UNKNOWN',2,noDigest.data);
const both=Buffer.from(good.data.subarray(0,good.checksumEnd));both[good.checksumEnd-1]^=255;add('bad-checksum-and-truncated-digest','ESP32',1,both,{error:'Checksum',reason:'candidate verifies checksum before digest availability'});
let seed=0x42e5f00d;
const rng=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
for(let k=0;k<32;k++){
  const family=k%2, count=rng()%4;
  const ss=Array.from({length:count},(_,j)=>[0x3ffb0000+j*0x1000,Array.from({length:(rng()%8)*4},()=>rng()&255)]);
  const b=built({family,segments:ss,digest:Boolean(rng()%2),trailing:[rng()&255]});
  add('fuzz-image-'+k,family?'ESP32':'ESP8266',family,b.data,undefined,b.checksumEnd);
}
function classify(s){
  if(/Unsupported chip/.test(s))return 'UnknownFamily';
  if(/Invalid (firmware image magic|image magic)/.test(s))return 'BadMagic';
  if(/common header/.test(s))return 'TruncatedHeader';
  if(/extended header/.test(s))return 'TruncatedExtendedHeader';
  if(/append_digest field/.test(s))return 'InvalidDigestFlag';
  if(/Invalid segment count/.test(s))return 'SegmentCount';
  if(/segment header/.test(s))return 'TruncatedSegmentHeader';
  if(/End of file reading segment/.test(s))return 'TruncatedSegment';
  if(/before checksum/.test(s))return 'TruncatedChecksum';
  if(/Checksum failed/.test(s))return 'Checksum';
  if(/before SHA-256 digest/.test(s))return 'TruncatedDigest';
  throw Error('unclassified: '+s);
}
for(const c of cases){
 let warnings=[];
 const old=console.warn;console.warn=(...args)=>warnings.push(args.join(' '));
 try {
  const image=await loadFirmwareImage(chips[c.chip]??{CHIP_NAME:c.chip},Uint8Array.from(c.input));
  const last=image.segments.at(-1);
  let end=last?last.fileOffs+8+last.data.length:(c.family===1?24:8);
  if(image.version===2&&image.segments.length===1)end+=8;
  const checksumEnd=Math.floor(end/16)*16+16;
  const modelEnd=c.fixtureChecksumEnd??checksumEnd;
  if(checksumEnd!==modelEnd)throw Error('fixture end mismatch '+c.id);
  if(image.appendDigest&&image.dataLength!==checksumEnd)throw Error('digest offset mismatch '+c.id);
  c.original={family:c.family,version:image.version,flashMode:image.flashMode,flashSizeFreq:image.flashSizeFreq,entrypoint:image.entrypoint,wpPin:image.wpPin??0,
    drives:[(image.clkDrv??0)|((image.qDrv??0)<<4),(image.dDrv??0)|((image.csDrv??0)<<4),(image.hdDrv??0)|((image.wpDrv??0)<<4)],
    chipId:image.chipId??0,minRev:image.minRev??0,minRevFull:image.minRevFull??0,maxRevFull:image.maxRevFull??0,
    digestState:image.appendDigest?(image.hasValidDigest()?1:2):0,checksum:image.checksum,checksumEnd,
    flags:(warnings.some(x=>x.includes('unexpected "segment" count'))?1:0)|(warnings.some(x=>x.includes('disagrees with second'))?2:0),
    segments:image.segments.map(x=>({address:x.addr,fileOffset:x.fileOffs,dataOffset:x.fileOffs+8,length:x.data.length,includeChecksum:x.includeInChecksum,data:[...x.data]})),
  };
 }catch(e){c.original={error:classify(e.message),message:e.message};}
 finally{console.warn=old;}
}
const b64=[];
for(const input of ['', 'Zg==','Zg','Zm8=','Zm8','Zm9v','Z m\t9\r\nv\f','YR==','YWJjZA','A','AA=','A===','AA==AA','====','a!','-_','é','\u00a0Zg==','\vZg==','Zg\n=\t=']){
 b64.push({id:'base64-'+b64.length,input});
}
for(let k=0;k<64;k++){
 const data=Buffer.from(Array.from({length:rng()%48},()=>rng()&255));
 let input=data.toString('base64');
 if(k%3===0)input=input.replace(/=+$/,'');
 if(k%3===1)input=input.replace(/.{4}/g,'$& \t');
 if(k%8===3)input+='!';
 b64.push({id:'base64-fuzz-'+k,input});
}
for(const c of b64){
 try{c.originalNode={data:[...decodeBase64Data(c.input)]};}catch(e){c.originalNode={error:'InvalidBase64',name:e.name};}
 // Execute the original package's browser entry in Node's WHATWG atob host.
 // This is not a browser run; source/runtime distinction retained.
 try{c.original={data:[...browserAtob(c.input)].map(x=>x.charCodeAt(0))};}catch(e){c.original={error:'InvalidBase64',name:e.name};}
 c.nodeDifference=JSON.stringify(c.original)!==JSON.stringify(c.originalNode);
}
const stubDir=resolve(root,'node_modules/esp-flasher-stub/stubs');
const stubs=[];
for(const name of readdirSync(stubDir).filter(x=>x.endsWith('.json')).sort()){
 const raw=readFileSync(resolve(stubDir,name));const stub=JSON.parse(raw);
 for(const field of ['data','text']){
   const decoded=decodeBase64Data(stub[field]);
   stubs.push({file:name,fileSha256:hash(raw).toString('hex'),field,decodedLength:decoded.length,decodedSha256:hash(decoded).toString('hex')});
 }
}
console.log(JSON.stringify({upstream:pin,stubPackage:'esp-flasher-stub@1.5.0 (upstream lockfile)',base64Oracle:'atob-lite@2.0.0 browser entry executed using Node WHATWG atob; separate actual upstream Node decode recorded',generator:'LCG seed 0x42e5f00d',images:cases,base64:b64,stubs}));
