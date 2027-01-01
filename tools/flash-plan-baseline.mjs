/** Re-record actual pinned ESPLoader flash command payloads; checkCommand intercepted, no transport. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
function setup({stub,chip,block,erase}) {
 const calls=[];
 const loader=new ESPLoader({transport:{getInfo:()=>'',tracing:false},baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
 loader.IS_STUB=stub;loader.FLASH_WRITE_SIZE=block;
 loader.chip={CHIP_NAME:chip,BOOTLOADER_FLASH_OFFSET:0x1000,getEraseSize:()=>erase};
 loader.secureDownloadMode=true; // do not ask for MD5; planning only.
 // eslint: use rest to avoid duplicate binding
 loader.checkCommand=async(...args)=>{const [,op,payload,checksum,,timeout]=args;calls.push({op,payload:[...payload],checksum:checksum??null,timeout_us:Math.round((timeout??loader.DEFAULT_TIMEOUT)*1000)});return 0;};
 return {loader,calls};
}
let seed=6502;
const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
const names=['ESP8266','ESP32','ESP32-S2','ESP32-S3','ESP32-C2','ESP32-C3','ESP32-C6'];
const specs=[
 {size:0,compressed_size:0,offset:0,block:1024,erase:0,stub:false,chip:'ESP8266',compressed:false},
 {size:17,compressed_size:9,offset:4096,block:16,erase:4096,stub:false,chip:'ESP32',compressed:false},
 {size:17,compressed_size:9,offset:4096,block:8,erase:17,stub:true,chip:'ESP32-S3',compressed:true},
 {size:100001,compressed_size:2049,offset:0xffff,block:1024,erase:100001,stub:false,chip:'ESP32-S2',compressed:true},
];
for(let i=0;i<64;i++){
 const size=next()%1000000,compressed_size=next()%500000,offset=next()%16777216,block=[8,16,1024,16384][i%4],erase=size+(next()%256),stub=!!(i&1),chip=names[i%names.length],compressed=!!(i&2);
 specs.push({size,compressed_size,offset,block,erase,stub,chip,compressed});
}
const begins=[];
for(const s of specs){const {loader,calls}=setup(s);const blocks=s.compressed?await loader.flashDeflBegin(s.size,s.compressed_size,s.offset):await loader.flashBegin(s.size,s.offset);begins.push({...s,blocks,extended:['ESP32-S2','ESP32-S3','ESP32-C2','ESP32-C3'].includes(s.chip),call:calls[0]});}
const writes=[];
for(const compressed of [false,true])for(const stub of [false,true])for(const n of [1,3,4,17,129,1023]){
 const block=n===1023?1024:16, input=Uint8Array.from({length:n},(_,i)=>(i*37+192)&255);
 const s={stub,chip:'ESP32-S3',block,erase:n};
 const {loader,calls}=setup(s);const progress=[];
 await loader.writeFlash({fileArray:[{data:input,address:8192}],flashSize:'keep',flashMode:'keep',flashFreq:'keep',compress:compressed,eraseAll:false,reportProgress:(...p)=>progress.push(p)});
 writes.push({compressed,stub,block,input:[...input],calls,progress});
}
const finishes=[];
for(const compressed of [false,true])for(const reboot of [false,true]){
 const {loader,calls}=setup({stub:true,chip:'ESP32-S3',block:1024,erase:0});
 if(compressed)await loader.flashDeflFinish(reboot);else await loader.flashFinish(reboot);
 finishes.push({compressed,reboot,call:calls[0]});
}
console.log(JSON.stringify({upstream:sha,seed:6502,scope:'actual flashBegin/flashDeflBegin/writeFlash/flashFinish/flashDeflFinish; simulated checkCommand only; chip erase size supplied',begins,writes,finishes}));
