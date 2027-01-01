/** Pinned original writeFlash; transport, erase and MD5 readback are fake. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const upstream=resolve(process.argv[2]??'../upstream'),sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('wrong revision');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const files=[{address:4096,data:[1,2,3]},{address:8192,data:[]},{address:12288,data:[4,5,6,7,8]}];
const {ESP32S3ROM}=await import(pathToFileURL(resolve(upstream,'lib/targets/esp32s3.js')));
const header=JSON.parse(readFileSync(new URL('../evidence/port-004-binary/baseline.json',import.meta.url),'utf8')).images.find(x=>x.id==='family-ESP32-S3').input;
const cases=[{id:'header-rewrite-md5',files:[{address:4096,data:header},files[2]],flashMode:'qio',verify:true},{id:'rom-order-empty',files},{id:'stub-order-erase',files,stub:true,erase:true},{id:'stub-compressed',files,stub:true,compress:true},{id:'array-invalid',files:[files[0],{address:8192,data:'invalid'}]},{id:'size-exceeds',files:[files[0],{address:1048575,data:[1,2]}],size:'1MB'},{id:'size-padding-crosses',files:[{address:1048575,data:[1]}],size:'1MB'},{id:'overlap',files:[{address:4096,data:[1,2,3,4]},{address:4098,data:[5,6,7,8]}]},{id:'detect-fails',files,size:'detect',detected:null},{id:'detect-ok',files,size:'detect',detected:'1MB'},{id:'md5-match',files,verify:true},{id:'md5-mismatch',files,verify:true,wrong:true},{id:'md5-provider-fails',files,verify:true,verifyFails:true},{id:'rom-erase-ignored',files,erase:true},{id:'erase-fails',files,stub:true,erase:true,eraseFails:true},{id:'second-begin-fails',files,failAt:2}];
for(const c of cases){const events=[];let opcode,lastMd5,readIndex=0;const transport={getInfo:()=>'',tracing:false,trace(){},flushInput(){events.push({type:'flush'})},async write(pkt){opcode=pkt[1];events.push({type:'write',bytes:[...pkt]})},async read(timeout){const fail=readIndex++===c.failAt;const pkt=[1,opcode,2,0,0,0,0,0,fail?1:0,fail?5:0];events.push({type:'read',timeout,bytes:pkt});return Uint8Array.from(pkt)},async drainInput(){events.push({type:'drain'})}};
const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});loader.IS_STUB=!!c.stub;loader.FLASH_WRITE_SIZE=8;loader.chip=Object.assign(new ESP32S3ROM(),{BOOTLOADER_FLASH_OFFSET:0x1000,getEraseSize:(_,size)=>size});loader.secureDownloadMode=!c.verify;
loader.detectFlashSize=async()=>{events.push({type:'mock-detect',value:c.detected??null});return c.detected??null};
loader.eraseFlash=async()=>{events.push({type:'mock-erase',fail:!!c.eraseFails});if(c.eraseFails)throw Error('synthetic-erase-failure')};
loader.flashMd5sum=async(address,size)=>{const value=c.wrong?'00000000000000000000000000000000':lastMd5;events.push({type:'mock-md5',address,size,value,fail:!!c.verifyFails});if(c.verifyFails)throw Error('synthetic-readback-unavailable');return value};
try{await loader.writeFlash({fileArray:c.files.map(f=>({address:f.address,data:Array.isArray(f.data)?Uint8Array.from(f.data):f.data})),flashSize:c.size??'keep',flashMode:c.flashMode??'keep',flashFreq:'keep',compress:!!c.compress,eraseAll:!!c.erase,calculateMD5Hash(image){lastMd5=createHash('md5').update(image).digest('hex');return lastMd5},reportProgress(index,written,total){events.push({type:'progress',index,written,total})}});c.result='ok'}catch(e){c.result=e.message}c.events=events;}
console.log(JSON.stringify({upstream:sha,scope:'actual pinned writeFlash with fake command transport, fake chip erase size, mocked size detection, erase and MD5 readback; no hardware',cases}));
