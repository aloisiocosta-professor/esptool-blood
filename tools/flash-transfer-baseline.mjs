/** Actual pinned ESPLoader writeFlash + low-level flash block methods, fake I/O only. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const cases=[
 {id:'rom-single',kind:'flow',stub:false,raw:[1],block:8,fail:{}},
 {id:'stub-multiblock',kind:'flow',stub:true,raw:[1,2,3,4,5,6,7,8,9],block:8,fail:{}},
 {id:'rom-retry-status',kind:'flow',stub:false,raw:[1,2,3,4,5,6,7,8,9],block:8,fail:{1:'status'}},
 {id:'stub-retry-two',kind:'flow',stub:true,raw:[1,2,3,4,5,6,7,8,9],block:8,fail:{1:'timeout',2:'short'}},
 {id:'rom-exhausted',kind:'flow',stub:false,raw:[1,2,3,4],block:8,fail:{1:'status',2:'status',3:'timeout'}},
 {id:'begin-fails',kind:'flow',stub:true,raw:[1,2,3,4],block:8,fail:{0:'status'}},
 {id:'stub-finish-fails',kind:'flow',stub:true,raw:[1,2,3,4],block:8,fail:{2:'status'}},
 {id:'empty-skipped',kind:'flow',stub:false,raw:[],block:8,fail:{}},
 {id:'compressed-ok',kind:'compressed',stub:true,raw:[0x78,0xda,1,2,3],block:8,fail:{}},
 {id:'compressed-retry',kind:'compressed',stub:false,raw:[0x78,0xda,1,2,3],block:8,fail:{0:'status',1:'short'}},
 {id:'compressed-exhausted',kind:'compressed',stub:false,raw:[0x78,0xda,1,2,3],block:8,fail:{0:'timeout',1:'timeout',2:'status'}},
 {id:'compressed-mismatch-retry',kind:'compressed',stub:false,raw:[0x78,0xda,1,2,3],block:8,fail:{0:'unsupported'}},
 {id:'compressed-control-rom',kind:'control',stub:false,raw:[],block:16,size:17,compsize:9,reboot:true,fail:{}},
 {id:'compressed-control-stub',kind:'control',stub:true,raw:[],block:8,size:17,compsize:9,reboot:false,fail:{}},
 {id:'compressed-control-begin-fails',kind:'control',stub:false,raw:[],block:16,size:17,compsize:9,reboot:false,fail:{0:'status'}},
 {id:'compressed-control-end-fails',kind:'control',stub:true,raw:[],block:16,size:17,compsize:9,reboot:true,fail:{1:'short'}},

];
for(const s of cases){
 const events=[];
 let readIndex=0,op=-1;
 const transport={
  getInfo:()=>'',tracing:false,
  flushInput(){events.push({type:'flush'});},
  async write(pkt){events.push({type:'write',bytes:[...pkt]});op=pkt[1];},
  async read(timeout){
   const fail=s.fail[readIndex++],payload=(fail==='status'||fail==='unsupported')?[1,5]:fail==='short'?[0]:[0,0];
   const packet=[1,fail==='unsupported'?op^1:op,payload.length,0,0,0,0,0,...payload];
   events.push({type:'read',timeout,result:fail==='timeout'?'timeout':'packet',bytes:fail==='timeout'?[]:packet});
   if(fail==='timeout')throw Error('synthetic-timeout');
   return Uint8Array.from(packet);
  },
  async drainInput(){events.push({type:'drain'});},
 };
 const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
 loader.IS_STUB=s.stub;loader.FLASH_WRITE_SIZE=s.block;
 const preparedSize=Math.ceil(s.raw.length/4)*4;
 loader.chip={CHIP_NAME:'ESP32-S3',BOOTLOADER_FLASH_OFFSET:0x1000,getEraseSize:()=>preparedSize};
 loader.secureDownloadMode=true; // fixture suppresses MD5; no real device security claim.
 const originalTimer=globalThis.setTimeout;
 // Capture requested delay, avoid actual wall time; only fake transport operation in scope.
 globalThis.setTimeout=(fn,ms,...args)=>{events.push({type:'sleep',ms});queueMicrotask(()=>fn(...args));return 0;};
 let result='ok';
 try{
  if(s.kind==='flow')await loader.writeFlash({fileArray:[{data:Uint8Array.from(s.raw),address:8192}],flashSize:'keep',flashFreq:'keep',flashMode:'keep',eraseAll:false,compress:false,reportProgress:(_,written,total)=>events.push({type:'progress',written,total})});
  else if(s.kind==='compressed')await loader.flashDeflBlock(Uint8Array.from(s.raw),7,1234);
  else {await loader.flashDeflBegin(s.size,s.compsize,8192);await loader.flashDeflFinish(s.reboot,1234);}
 }catch(e){
  result=e.message.includes('synthetic-timeout')?'timeout':e.message.includes('Only got')?'short':e.message.includes('failed with status')?'status':'unexpected:'+e.message;
 }finally{globalThis.setTimeout=originalTimer;}
 s.events=events;s.result=result;
}
console.log(JSON.stringify({upstream:sha,scope:'actual ESPLoader command/readPacket/checkCommand/writeFlash without MD5; simulated transport and requested retry delays; compressed block method on synthetic bytes, not actual compressed stream',cases}));
