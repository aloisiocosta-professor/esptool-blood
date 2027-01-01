import {createSession} from './session.mjs';
import {StaleRomSessionError} from './rom.mjs';
const CHIP_NAMES=['','ESP8266','ESP32','ESP32-S2','ESP32-S3','ESP32-S31','ESP32-C3','ESP32-C2','ESP32-C6','ESP32-C61','ESP32-C5','ESP32-E22','ESP32-H2','ESP32-H21','ESP32-P4','ESP32-H4'];
const REASONS=['','secure-download','usb-otg','unknown-eligibility','already-effective','command','settle','host-switch','drain','probe','flush','aborted','stale','usb-probe'];
const id=x=>Number.isInteger(x)&&x>=0&&x<=65535?x:0xffffffff;
const tri=x=>x===true?2:x===false?1:0;
const uint=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff;
/** Compiled Blood planner: use the existing protocol WASM, no JS policy fallback. */
export async function loadBaudPlanner(bytes){
 const {instance}=await WebAssembly.instantiate(bytes,{}),e=instance.exports;e.__wasm_call_ctors?.();
 function call(input,cap,fn){
  let i=0,o=0;try{
   i=e.blood_alloc(Math.max(1,input.length),16)>>>0;o=e.blood_alloc(cap,16)>>>0;
   if(!i||!o)throw Error('WASM allocation failed');new Uint8Array(e.memory.buffer).set(input,i);
   const action=fn(i,o);return {action,metadata:new Uint8Array(e.memory.buffer,o,cap).slice()};
  }finally{if(o)e.blood_free(o,cap);if(i)e.blood_free(i,Math.max(1,input.length));}
 }
 return Object.freeze({
  profile(name,vid,pid,observed=null){
   if(observed!==null&&!uint(observed))throw RangeError('invalid USB register observation');
   const {action,metadata:m}=call(new Uint8Array(),9,(_,o)=>e.esp_baud_profile(CHIP_NAMES.indexOf(name),id(vid),id(pid),Number(observed!==null),observed??0,o,9));
   if(action<0||action>3||m[0]!==action)throw Error('invalid baud profile');const v=new DataView(m.buffer);
   return {mode:action,probe:v.getUint32(1,true),usbProbe:v.getUint32(5,true)};
  },
  step(meta){
   if(!(meta instanceof Uint8Array)||meta.length!==24)throw RangeError('invalid baud step metadata');
   const {action,metadata:m}=call(meta,28,(i,o)=>e.esp_baud_step(i,meta.length,o,28));
   if(action===0||action>11||action< -5||action>0&&m[0]!==action)throw Error('invalid baud step result');
   return {action,metadata:m};
  }
 });
}
function delay(ms,signal){
 signal?.throwIfAborted();return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);
  function abort(){clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(signal.reason);}
  signal?.addEventListener('abort',abort,{once:true});
 });
}
/** Drive a connection-owned baud transition. Caller holds the facade lock,
 * verifies the epoch and adopts exactly one intentional transition. Retirement
 * idempotency is caller-owned. No reset/reconnect/runStub in this stage. */
export async function changeBaudOnHost(core,planner,transport,rom,{
 requested,current,romBaud,stub,secure,chipName,serialOptions={},verifyEpoch,adoptEpoch,retire,signal,wait=delay
}){
 if(!uint(requested)||!requested||!uint(current)||!current||!uint(romBaud)||!romBaud||
 ![true,false,null].includes(stub)||![true,false,null].includes(secure)||typeof verifyEpoch!=='function'||typeof adoptEpoch!=='function'||typeof retire!=='function'||typeof wait!=='function'||!serialOptions||typeof serialOptions!=='object'||Array.isArray(serialOptions))throw RangeError('invalid baud arguments');
 const check=()=>{signal?.throwIfAborted();verifyEpoch();};check();
 if(transport.baudRate!==current)throw new StaleRomSessionError();
 const meta=new Uint8Array(24),m=new DataView(meta.buffer);meta[1]=tri(secure);meta[3]=tri(stub);
 m.setUint32(8,requested,true);m.setUint32(12,romBaud,true);m.setUint32(16,current,true);
 const info=transport.getInfo?.()??{};let profile=planner.profile(chipName,info.usbVendorId,info.usbProductId);
 meta[2]=profile.mode;m.setUint32(20,profile.probe,true);
 const session=createSession(core,transport,verifyEpoch);
 // Register request opcode/address/timeout come from Blood. Unlike the
 // original raw readReg, require a successful status for a verified probe.
 async function readObserved(o,v){const data=new Uint8Array(4);new DataView(data.buffer).setUint32(0,v.getUint32(16,true),true);
  return (await session.checkCommand(o[5],data,0,0,v.getUint32(12,true),signal)).value;
 }
 let attempted=false,retired=false,problem,cleanup;
 function event(error){if(signal?.aborted)return 2;if(error instanceof StaleRomSessionError)return 3;return 1;}
 async function close(){if(retired)return;retired=true;await retire();}
 try{
  for(;;){
   // Catch races between awaited effects and the next pure decision, before
   // publication or subsequent I/O. After mutation this routes through retire.
   if(!retired&&!(meta[0]===3&&meta[5]!==0)){try{check();}catch(error){problem=error;meta[5]=event(error);}}
   const {action,metadata:o}=planner.step(meta),v=new DataView(o.buffer,o.byteOffset,o.byteLength);
   const reason=REASONS[o[4]]??'unknown';
   if(action<0){
    if(cleanup)throw new AggregateError([problem??Error(reason),cleanup],'baud transition and cleanup failed',{cause:problem});
    if(action===-4&&signal?.aborted)throw signal.reason;
    if(action===-5)throw problem instanceof StaleRomSessionError?problem:new StaleRomSessionError();
    throw problem??Error('invalid baud continuation '+action);
   }
   if(action===8||action===9||action===10){
    if(!retired){check();if(transport.baudRate!==v.getUint32(8,true))throw new StaleRomSessionError();}
    return Object.freeze({status:action===8?'verified':action===9?'skipped':'recovery-required',effectiveBaud:v.getUint32(8,true)||null,reason:reason||null,reopened:Boolean(o[6]),retired:Boolean(o[3]),cause:action===10||o[4]===13?problem:undefined});
   }
   meta[0]=action;meta[4]=o[1];meta[5]=0;
   try{
    if(action!==7)check();
    switch(action){
     case 1:{
      if(typeof transport.changeBaudrate!=='function')throw Error('host baud capability unavailable');
      attempted=true;rom.clearCache();
      await session.checkCommand(o[5],o.slice(20,28),0,0,v.getUint32(12,true),signal);break;
     }
     case 2:await wait(v.getUint32(12,true),signal);break;
     case 3:{
      const reopened=await transport.changeBaudrate(requested,serialOptions);
      signal?.throwIfAborted();adoptEpoch();verifyEpoch();
      if(typeof reopened!=='boolean'||transport.baudRate!==requested)throw Error('unverified host baud');
      meta[6]=Number(reopened);break;
     }
     case 4:await transport.drain(signal);break;
     case 5:await readObserved(o,v);break;
     case 6:await transport.flush(signal);break;
     case 7:meta[7]=o[4];await close();break;
     case 11:{
      const raw=await readObserved(o,v);check();
      profile=planner.profile(chipName,info.usbVendorId,info.usbProductId,raw>>>0);
      meta[2]=profile.mode;m.setUint32(20,profile.probe,true);break;
     }
     default:throw Error('unknown baud action');
    }
    if(action!==7)check();
   }catch(error){
    if(action===7){cleanup=error;meta[5]=1;}
    else{
     // A driver error during the *expected* baud change may itself have
     // incremented the epoch. Preserve that host failure category; other
     // unsolicited generation changes are stale, never a retry.
     if(action!==3&&!signal?.aborted){try{verifyEpoch();}catch(stale){error=stale;}}
     problem=error;meta[5]=event(error);
    }
   }
  }
 }catch(error){
  if((attempted||error instanceof StaleRomSessionError)&&!retired){
   try{await close();}catch(closeError){throw new AggregateError([error,closeError],'baud transition and cleanup failed',{cause:error});}
  }
  throw error;
 }
}
