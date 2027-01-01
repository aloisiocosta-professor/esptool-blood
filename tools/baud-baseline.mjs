/** Actual pinned ESPLoader.changeBaud using fake packets/host. Recovery
 * connect/postConnect/runStub boundaries recorded and stubbed, never executed.
 */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912',root=resolve(process.argv[2]??'../upstream');
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(root,'lib/index.js')));
const {CHIP_DEFS}=await import(pathToFileURL(resolve(root,'lib/targets/index.js')));
const specs=[
 {id:'secure',secure:true},
 {id:'direct-usb-otg',chip:'esp32s2',vid:0x303a,pid:2},
 {id:'s2-custom-usb-otg',chip:'esp32s2',vid:0x303a,pid:0x9999,otgValue:2},
 {id:'s2-custom-uart',chip:'esp32s2',vid:0x303a,pid:0x9999,otgValue:1},
 {id:'usb-jtag',chip:'esp32s3',vid:0x303a,pid:0x1001},
 {id:'uart-rom'},
 {id:'uart-stub',stub:true},
 {id:'p4-uart-date',chip:'esp32p4'},
 {id:'s31-uart-date',chip:'esp32s31'},
 {id:'esp8266-magic',chip:'esp8266'},
 {id:'probe-retry',probeFailures:1},
 {id:'host-error',hostError:true,stub:true},
 {id:'probe-fail-inplace',probeFailures:2,stub:true},
 {id:'probe-fail-reopen',probeFailures:2,reopened:true,stub:true},
 {id:'command-error',commandError:true},
 {id:'drain-error',drainError:true},
 {id:'recovery-connect-error',hostError:true,recoveryError:true},
 {id:'probe-flush-error',probeFailures:1,flushError:true},
 {id:'s2-missing-usb-ids',chip:'esp32s2',missingIds:true,otgValue:2},
];
const packet=(op,val)=>Uint8Array.of(1,op,2,0,val&255,val>>>8&255,val>>>16&255,val>>>24&255,0,0);
const out=[];
for(const spec of specs){
 const c={chip:'esp32',requested:460800,rom:115200,stub:false,secure:false,vid:0x10c4,pid:0xea60,reopened:false,...spec};
 if(c.missingIds){c.vid=null;c.pid=null;}
 let op,addr,probes=0,flushes=0;const events=[];
 const transport={tracing:false,getInfo:()=> 'fake port',getVid(){events.push({op:'vid'});return c.vid??undefined;},getPid(){events.push({op:'pid'});return c.pid??undefined;},
  flushInput(){events.push({op:'flush'});if(c.flushError&&++flushes===3)throw Error('flush failure');},
  async write(bytes){events.push({op:'write',bytes:[...bytes]});op=bytes[1];addr=bytes.length>=12?new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(8,true):null;},
  async read(timeout){events.push({op:'read',timeout});if(op===15&&c.commandError)throw Error('command ACK lost');
   if(op===10&&addr===0x3ffffd14)return packet(op,c.otgValue??0);
   if(op===10&&probes++<(c.probeFailures??0))throw Error('probe missing');return packet(op,0x12345678);},
  async changeBaudrate(baud,options){events.push({op:'host',baud,options});if(c.hostError)throw Error('host switch failure');return c.reopened;},
  async drainInput(){events.push({op:'drain'});if(c.drainError)throw Error('drain failure');},
  async disconnect(){events.push({op:'disconnect'});}
 };
 const loader=new ESPLoader({transport,baudrate:c.requested,romBaudrate:c.rom,serialOptions:{bufferSize:4096},terminal:{clean(){},writeLine(){},write(){}}});
 loader.chip=Object.create(CHIP_DEFS[c.chip]);loader.IS_STUB=c.stub;loader.secureDownloadMode=c.secure;loader.securityInfoCache={sentinel:true};
 const hasPost=typeof loader.chip.postConnect==='function';
 if(hasPost)loader.chip.postConnect=async()=>events.push({op:'postConnect'});
 loader.connect=async(...args)=>{events.push({op:'connect',args});if(c.recoveryError)throw Error('recovery failed');};
 loader.runStub=async()=>{events.push({op:'runStub'});loader.IS_STUB=true;};
 let error=null;try{await loader.changeBaud();}catch(e){error={name:e.constructor.name,message:e.message};}
 out.push({...c,probeAddr:loader.chip.UART_DATE_REG_ADDR||loader.CHIP_DETECT_MAGIC_REG_ADDR,hasPost,events,result:{error,targetBaud:loader.baudrate,stub:loader.IS_STUB,cacheCleared:loader.securityInfoCache===null}});
}
console.log(JSON.stringify({upstream:sha,scope:'actual upstream changeBaud/usesUsbOtg/isResponsive over fake packet I/O; recovery connect/postConnect/runStub boundaries mocked; sleep intervals from pinned source, not measured; no physical device',cases:out},null,2));
