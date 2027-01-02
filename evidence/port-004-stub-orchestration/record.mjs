// Actual pinned source runStub/memBegin/memBlock/memFinish with fake capabilities.
// Metadata, headers, synthetic commands and byte hashes only. No device or vendor payload emitted.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.argv[2]??'../upstream'),pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream');
const lock=JSON.parse(readFileSync(resolve(root,'package-lock.json'))).packages['node_modules/esp-flasher-stub'];
const installed=JSON.parse(readFileSync(resolve(root,'node_modules/esp-flasher-stub/package.json')));
if(lock.version!=='1.5.0'||installed.version!==lock.version||installed.license!=='Apache-2.0 OR MIT')throw Error('wrong dependency');
const {ESPLoader}=await import(pathToFileURL(resolve(root,'lib/esploader.js')));
const {CHIP_DEFS}=await import(pathToFileURL(resolve(root,'lib/targets/index.js')));
const sha=x=>createHash('sha256').update(x).digest('hex');
const options=[
 {id:'s3-uart',vid:0x10c4,pid:0xea60},{id:'s3-jtag',vid:0x303a,pid:0x1001},
 {id:'s3-otg',vid:0x303a,pid:9},{id:'s3-unknown-ids'},
 {id:'already-stub',sync:true,vid:0x303a,pid:9},
 {id:'secure',secure:true},{id:'sync-and-secure',sync:true,secure:true},
 {id:'e22-no-stub',chip:'esp32e22'},{id:'unknown-no-stub',chip:'unknown'},
 {id:'bad-greeting',greeting:'FAIL'},{id:'extra-greeting',greeting:'OHAI!'},
 {id:'empty-greeting',greeting:''},{id:'greeting-timeout',readError:true},
 {id:'first-begin-failure',failOpcode:5},{id:'first-data-failure',failOpcode:7},
 {id:'finish-failure',failOpcode:6},{id:'direct-mem-finish-zero',method:'finish'},
 {id:'direct-mem-block',method:'block'}
];
const cases=[];
for(const option of options){
 const events=[],transport={getInfo(){return 'synthetic port';},getVid(){events.push({op:'vid',value:option.vid??null});return option.vid;},getPid(){events.push({op:'pid',value:option.pid??null});return option.pid;},
 async read(timeout){events.push({op:'read',timeout,greeting:option.readError?null:option.greeting??'OHAI'});if(option.readError)throw Error('synthetic read timeout');return Uint8Array.from(option.greeting??'OHAI',x=>x.charCodeAt(0));}};
 const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},write(){},writeLine(){}}});
 loader.chip=option.chip==='unknown'?{CHIP_NAME:'UNKNOWN',USB_OTG_SUPPORTED:false}:CHIP_DEFS[option.chip??'esp32s3'];
 loader.syncStubDetected=!!option.sync;loader.secureDownloadMode=!!option.secure;
 loader.debug=message=>events.push({op:'debug',message});
 loader.info=message=>events.push({op:'info',message});
 loader.readReg=async address=>{events.push({op:'synthetic-register',address});return 0;};
 loader.checkCommand=async (description,opcode,payload=new Uint8Array(),checksum=0,expectedLength=0,timeout=loader.DEFAULT_TIMEOUT)=>{
  const count=opcode===7?4:payload.length/4;
  const d=new DataView(payload.buffer,payload.byteOffset,payload.byteLength);
  const header=Array.from({length:count},(_,i)=>d.getUint32(i*4,true));
  const data=opcode===7?payload.slice(16):new Uint8Array();
  events.push({op:'command',description,opcode,header,length:payload.length,dataLength:data.length,dataSha256:sha(data),checksum,expectedLength,timeout});
  if(option.failOpcode===opcode)throw Error('synthetic command failure '+opcode);
  return 0;
 };
 let error=null;
 try{if(option.method==='finish')await loader.memFinish(0);else if(option.method==='block')await loader.memBlock(Uint8Array.of(1,2,3,254),11);else await loader.runStub();}
 catch(e){error={name:e.name,message:e.message};}
 cases.push({option,events,result:{error,isStub:loader.IS_STUB,ramBlock:loader.ESP_RAM_BLOCK,flashBlock:loader.FLASH_WRITE_SIZE}});
}
console.log(JSON.stringify({schema:1,pin,dependency:{version:lock.version,integrity:lock.integrity,license:lock.license},scope:'Actual original methods; checkCommand and read mocked; no hardware; payload bytes not emitted',cases},null,2));
