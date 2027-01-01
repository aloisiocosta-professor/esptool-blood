/** Actual upstream compressed writeFlash records, with physical I/O intercepted. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const hash=x=>createHash('sha256').update(x).digest('hex');
function input({n,pattern,seed}){
 let state=seed;
 return Uint8Array.from({length:n},(_,i)=>{
  if(pattern==='zero')return 0;
  if(pattern==='repeat')return i&255;
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  return pattern==='mixed'&&i%128<100?42:state>>>24;
 });
}
const specs=[
 {id:'tiny-byte-splits',n:3,pattern:'repeat',seed:6502,stub:false,block:1},
 {id:'random-small-rom',n:259,pattern:'random',seed:6502,stub:false,block:8},
 {id:'random-small-stub',n:259,pattern:'random',seed:6502,stub:true,block:8},
 {id:'pattern-32KiB',n:32768,pattern:'repeat',seed:6502,stub:false,block:32},
 {id:'mixed-4097',n:4097,pattern:'mixed',seed:6502,stub:true,block:128},
 {id:'zeros-large-rom',n:524288,pattern:'zero',seed:6502,stub:false,block:128},
 {id:'zeros-large-stub',n:524288,pattern:'zero',seed:6502,stub:true,block:128},
 {id:'bound-1MiB',n:1048576,pattern:'repeat',seed:6502,stub:true,block:512},
];
const cases=[];
for(const s of specs){
 const bytes=input(s),padded=new Uint8Array(Math.ceil(bytes.length/4)*4).fill(255);padded.set(bytes);
 const calls=[],progress=[],events=[];
 let last;
 const transport={getInfo:()=>'',tracing:false,flushInput(){events.push({type:'flush'});},async write(pkt){last=pkt;events.push({type:'write',wireHex:Buffer.from(pkt).toString('hex')});},async read(timeout){const ack=[1,last[1],2,0,0,0,0,0,0,0];events.push({type:'read',timeout_us:Math.round(timeout*1000),wireHex:Buffer.from(ack).toString('hex')});return Uint8Array.from(ack);},async drainInput(){events.push({type:'drain'});}};
 const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
 loader.IS_STUB=s.stub;loader.FLASH_WRITE_SIZE=s.block;loader.secureDownloadMode=true;
 loader.chip={CHIP_NAME:'ESP32-S3',BOOTLOADER_FLASH_OFFSET:0x1000,getEraseSize:()=>padded.length};
 const check=loader.checkCommand.bind(loader);
 loader.checkCommand=async(...args)=>{const [,op,payload,checksum,,timeout]=args;calls.push({op,payload:[...payload],checksum:checksum??null,timeout_us:Math.round((timeout??loader.DEFAULT_TIMEOUT)*1000)});return check(...args);};
 await loader.writeFlash({fileArray:[{data:bytes,address:8192}],flashSize:'keep',flashMode:'keep',flashFreq:'keep',eraseAll:false,compress:true,reportProgress:(_,written,total)=>{progress.push({written,total});events.push({type:'progress',written,total});}});
 const blocks=calls.filter(c=>c.op===17);
 const stream=Buffer.from(blocks.flatMap(c=>c.payload.slice(16)));
 cases.push({...s,preparedSize:padded.length,preparedSha256:hash(padded),compressedSize:stream.length,compressedHex:stream.toString('hex'),compressedSha256:hash(stream),begin:calls[0],blocks:blocks.map(c=>({length:c.payload.length-16,checksum:c.checksum,timeout_us:c.timeout_us,packetSha256:hash(Uint8Array.from(c.payload))})),progress,events,finish:calls.find(c=>c.op===18)??null});
}
console.log(JSON.stringify({upstream:sha,scope:'actual ESPLoader.writeFlash compressed; actual command/readPacket/checkCommand, fake transport ACK, synthetic input; no MD5 or physical device',cases}));
