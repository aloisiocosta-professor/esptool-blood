/** Actual pinned upstream openAndSync/connect/detectChip and boot diagnostic.
 * Controlled fake transport; reset constructors record actions only. No device.
 */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
const upstream=resolve(process.argv[2]??'../upstream');
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader,ESPError,TimeoutError,ESPRESSIF_VID,USB_JTAG_SERIAL_PID}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
function packet(op,val,bytes){return [1,op,bytes.length&255,bytes.length>>8,val&255,(val>>>8)&255,(val>>>16)&255,(val>>>24)&255,...bytes];}
const sync=(v=1)=>Array.from({length:8},(_,i)=>packet(8,v,[i,0]));
const info=(id,flags=0)=>{const bytes=new Uint8Array(20),d=new DataView(bytes.buffer);d.setUint32(0,flags,true);bytes[4]=37;bytes.set([0,1,2,7,15,31,255],5);d.setUint32(12,id,true);d.setUint32(16,1,true);return packet(20,0,[...bytes,0,0]);};
const fail=(name='Error',message='synthetic timeout')=>({error:name,message});
const short=packet(20,0,[0]), unsupported=packet(21,0,[1,5]),magic=x=>packet(10,x,[0,0]);
const syntheticTimeout=fail(),espTimeout=fail('TimeoutError');
const specs=[
 {id:'no-reset-no-detect',mode:'no_reset',det:false,packets:sync()},
 {id:'default-known-id',packets:[...sync(),info(9,4)]},
 {id:'detectChip-stub',method:'detectChip',mode:'no_reset',packets:[...sync(0),info(13)]},
 {id:'explicit-usb-reset',mode:'usb_reset',packets:[...sync(),info(9)]},
 {id:'auto-usb-reset',vid:ESPRESSIF_VID,pid:USB_JTAG_SERIAL_PID,packets:[...sync(),info(9)]},
 {id:'classic-second-attempt',packets:[...Array(5).fill(syntheticTimeout),...sync(),info(9)]},
 {id:'sync-retry-same-reset',packets:[syntheticTimeout,...sync(),info(9)]},
 {id:'attempts-exhausted',attempts:2,packets:Array(10).fill(syntheticTimeout)},
 {id:'zero-attempts',attempts:0,packets:[]},
 {id:'unknown-id-no-reconnect',packets:[...sync(),info(0xffffffff)]},
 {id:'unknown-magic-no-reconnect',packets:[...sync(),unsupported,magic(0x12345678)]},
 {id:'legacy-by-magic',packets:[...sync(),unsupported,magic(0x00f01d83)]},
 {id:'reconnect-after-status',packets:[...sync(),short,short,...sync(),magic(0x00f01d83)]},
 {id:'reconnect-after-typed-timeout',packets:[...sync(),espTimeout,espTimeout,...sync(),magic(0x00f01d83)]},
 {id:'arbitrary-error-no-reconnect',packets:[...sync(),syntheticTimeout,syntheticTimeout]},
 {id:'reconnect-magic-failure',packets:[...sync(),short,short,...sync(),magic(0x12345678)]},
 {id:'disconnect-failure',disconnectFailure:true,packets:[...sync(),short,short]},
 {id:'open-failure',openFailure:true,packets:[]},
 {id:'reset-failure',resetFailure:true,packets:[]},
 {id:'no-reset-no-sync-observed',mode:'no_reset_no_sync',packets:[...sync(),info(9)]},
 ...[
  ['wrong-boot','boot:0x13 normal'],
  ['download-boot','boot:0x3 waiting for download'],
  ['no-boot','noise']
 ].map(([id,boot])=>({id,method:'_connectAttempt',boot,mode:'no_reset',packets:Array(5).fill(syntheticTimeout)}))
];
async function record(c){
 const events=[];let reads=0;
 const mode=c.mode??'default_reset',attempts=c.attempts??7;
 const reset=(kind,delay)=>({async reset(){events.push({op:'reset',kind,delay});if(c.resetFailure)throw Error('synthetic reset failure');}});
 const transport={
  getInfo:()=> 'synthetic port',tracing:false,
  getVid(){events.push({op:'getVid'});return c.vid;},
  getPid(){events.push({op:'getPid'});return c.pid;},
  async connect(baud,options){events.push({op:'connect',baud,options:options??null});if(c.openFailure)throw Error('synthetic open failure');},
  readLoop(){events.push({op:'readLoop'});},
  peek(){events.push({op:'peek'});return Uint8Array.from(c.boot??'',x=>x.charCodeAt(0));},
  flushInput(){events.push({op:'flush'});},
  async write(bytes){events.push({op:'write',bytes:[...bytes]});},
  async read(timeout){events.push({op:'read',timeout});const p=c.packets[reads++];if(p?.error){const cls=p.error==='TimeoutError'?TimeoutError:p.error==='ESPError'?ESPError:Error;throw new cls(p.message);}return Uint8Array.from(p??[]);},
  async drainInput(){events.push({op:'drain'});},
  async disconnect(){events.push({op:'disconnect'});if(c.disconnectFailure)throw Error('synthetic disconnect failure');}
 };
 const loader=new ESPLoader({transport,baudrate:460800,romBaudrate:115200,serialOptions:{bufferSize:4096},terminal:{clean(){},writeLine(){},write(){}},
 resetConstructors:{classicReset:(_,delay)=>reset('classic',delay),usbJTAGSerialReset:()=>reset('usb',null)}});
 let result;
 try{
  if(c.method==='_connectAttempt')result={diagnostic:await loader._connectAttempt(mode,null)};
  else {
   if(c.method==='detectChip')await loader.detectChip(mode,attempts);
   else await loader.connect(mode,attempts,c.det??true);
   result={name:loader.chip?.CHIP_NAME??null,secureDownloadMode:loader.secureDownloadMode,stubDetected:loader.syncStubDetected};
  }
 }catch(error){result={error:error.constructor.name,message:error.message};}
 return {...c,mode,attempts,result,events};
}
const cases=[];for(const c of specs)cases.push(await record(c));
console.log(JSON.stringify({upstream:sha,scope:'actual upstream connect/detectChip/_connectAttempt, reset strategies recorded not executed, fake packets only',cases},null,2));
