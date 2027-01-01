import {createRomSession,IdentityError,StaleRomSessionError} from './rom.mjs';
import {SessionError} from './session.mjs';
import {openSelectedPort,SerialTimeoutError} from './serial.mjs';
import {changeBaudOnHost} from './baud.mjs';

const MODES=Object.freeze({default_reset:0,usb_reset:1,no_reset:2,no_reset_no_sync:3});
const PROTOCOL_ERRORS=new Set([-3,-5,-6,-7,-8,-10]);
function classify(error,signal){
  if(signal?.aborted)return 4;
  if(error instanceof StaleRomSessionError)return 5;
  if(error instanceof IdentityError)return 3;
  if(error instanceof SerialTimeoutError)return 1;
  if(error instanceof SessionError)return PROTOCOL_ERRORS.has(error.code)?1:5;
  return 2;
}
export class ConnectError extends Error {
  constructor(code,diagnostic,cause){
    super(code===-2?'Failed to connect with the device':'Invalid ROM connection options',{cause});
    this.name='ConnectError';this.code=code;this.diagnostic=diagnostic;
  }
}
const normalizedId=id=>Number.isInteger(id)&&id>=0&&id<=65535?id:0xffffffff;

/** Drive the compiled Blood connect continuation using explicitly provided
 *  I/O. No implicit port selection, reset policy, retry counter, magic
 *  decision or boot parsing in JavaScript. Factory must return a new host
 *  over the same selected port when called after recovery disconnect.
 */
export async function connectRom(core,planner,openTransport,{
  mode='default_reset',attempts=7,detecting=true,baudRate=115200,serialOptions={},signal,wait,baudPlanner
}={}){
  if(typeof openTransport!=='function'||!Object.hasOwn(MODES,mode)||
    !Number.isInteger(attempts)||attempts<0||attempts>255||typeof detecting!=='boolean'||
    !Number.isSafeInteger(baudRate)||baudRate<=0||!serialOptions||typeof serialOptions!=='object'||Array.isArray(serialOptions)||
    (wait!==undefined&&typeof wait!=='function')||(baudPlanner!==undefined&&(typeof baudPlanner?.step!=='function'||typeof baudPlanner?.profile!=='function')))throw new RangeError('invalid ROM connection options');
  const meta=new Uint8Array(18),m=new DataView(meta.buffer);
  meta[0]=MODES[mode];meta[1]=Number(detecting);meta[2]=attempts;
  m.setUint32(8,0xffffffff,true);m.setUint32(12,0xffffffff,true);
  let transport,rom,diagnostic,identity,syncResult,previousError,expectedGeneration;
  function generation(){
    const value=transport?.generation;
    if(!Number.isSafeInteger(value)||value<0)throw new StaleRomSessionError();
    return value;
  }
  // Connection-wide epoch, never silently rebase on a new ROM transaction.
  function verifyGeneration(){if(generation()!==expectedGeneration)throw new StaleRomSessionError();}
  function verifyHostBaud(expected){if(baudPlanner&&transport?.baudRate!==expected)throw new StaleRomSessionError();}
  try{
    for(;;){
      signal?.throwIfAborted();
      const {action,metadata:o}=core.connectStep(meta);
      if(action<0){
        if(action===-1||action===-2)throw new ConnectError(action,diagnostic,previousError);
        if(previousError)throw previousError;
        throw new Error('ROM connection failed: '+action);
      }
      if(action!==1)verifyGeneration();
      if(action===8){
        verifyHostBaud(baudRate);
        // Ownership transfers to a guarded facade, never expose raw transport.
        const active=transport,loader=rom;
        let closed=false,closing,busy=false,switching=false,effectiveBaud=baudPlanner?baudRate:null;
        const requireOpen=()=>{if(closed)throw new Error('ROM connection closed');verifyGeneration();};
        const close=()=>{
          if(closing)return closing;
          closed=true;effectiveBaud=null;closing=Promise.resolve().then(()=>active.disconnect());return closing;
        };
        async function operation(fn,publish,finish){
          requireOpen();if(busy)throw new Error('ROM operation already active');busy=true;
          try{const result=await fn();return publish?publish(result):result;}finally{finish?.();busy=false;}
        }
        return Object.freeze({
          identity:identity?Object.freeze({...identity}):null,
          stubDetected:syncResult.stubDetected,
          get effectiveBaud(){if(closed||switching)return null;verifyGeneration();verifyHostBaud(effectiveBaud);return effectiveBaud;},
          readReg(address,timeout,abort){return operation(()=>loader.readReg(address,timeout,abort));},
          getSecurityInfo(useCache,abort){return operation(()=>loader.getSecurityInfo(useCache,abort));},
          identifyChip(abort){return operation(()=>loader.identifyChip(abort));},
          changeBaud(requested,{signal:abort,wait:settleWait}={}){
            return operation(async()=>{
              if(!baudPlanner)throw new Error('baud planner unavailable');switching=true;verifyHostBaud(effectiveBaud);
              return changeBaudOnHost(core,baudPlanner,active,loader,{
                requested,current:effectiveBaud,romBaud:baudRate,stub:syncResult.stubDetected,
                secure:identity?.secureDownloadMode??null,chipName:identity?.name,serialOptions,
                signal:abort,wait:settleWait??wait,verifyEpoch:verifyGeneration,
                adoptEpoch(){if(generation()!==expectedGeneration+1)throw new StaleRomSessionError();expectedGeneration++;},retire:close
              });
            },result=>{
              // Final outer publication gate: the helper can have returned a
              // verified result immediately before a queued external close.
              // Only its explicit, already-retired recovery outcome is valid
              // on a closed facade. Never publish an optimistic baud instead.
              try{
                abort?.throwIfAborted();
                if(closed){if(result.status==='recovery-required'&&result.retired)return result;throw new StaleRomSessionError();}
                verifyGeneration();verifyHostBaud(result.effectiveBaud);effectiveBaud=result.effectiveBaud;return result;
              }catch(error){
                if(result.status==='verified'||error instanceof StaleRomSessionError){
                  return close().then(()=>{throw error;},cleanup=>{throw new AggregateError([error,cleanup],'baud transition and cleanup failed',{cause:error});});
                }
                throw error;
              }
            },()=>{switching=false;});
          },
          disconnect:close
        });
      }
      meta[3]=o[0];meta[4]=o[1];meta[5]=o[2];meta[6]=o[3];
      try{
        switch(action){
          case 1: {
            transport=await openTransport({...serialOptions,baudRate},signal);
            signal?.throwIfAborted();
            for(const name of ['flush','write','read','drain','peek','resetPlan','disconnect']){
              if(typeof transport?.[name]!=='function')throw new TypeError('missing connection capability '+name);
            }
            expectedGeneration=generation();verifyHostBaud(baudRate);
            rom=createRomSession(core,transport,verifyGeneration);identity=undefined;syncResult=undefined;diagnostic=undefined;
            const info=transport.getInfo?.()??{};
            m.setUint32(8,normalizedId(info.usbVendorId),true);m.setUint32(12,normalizedId(info.usbProductId),true);
            break;
          }
          case 2: {
            const delay=o[5]|(o[6]<<8);
            const plan=planner.plan(o[4]===1?'usb-jtag':'classic',delay);
            rom.clearCache();identity=undefined;syncResult=undefined;
            const before=expectedGeneration;
            await transport.resetPlan(plan,{signal,wait});
            signal?.throwIfAborted();
            // resetPlan owns an exclusive transition and advances once. An
            // extra change must not be silently accepted as our own reset.
            if(generation()!==before+1)throw new StaleRomSessionError();
            expectedGeneration=before+1;
            break;
          }
          case 3: diagnostic=core.bootDiagnostic(await transport.peek(signal));break;
          case 4: await transport.flush(signal);break;
          case 5: syncResult=await rom.sync(signal);break;
          case 6: identity=o[7]===1?await rom.identifyByMagic(signal):await rom.identifyChip(signal);break;
          case 7: {
            const previous=transport;
            // No reconnect before a successful close; never reuse retired host.
            transport=undefined;rom=undefined;identity=undefined;syncResult=undefined;diagnostic=undefined;expectedGeneration=undefined;
            await previous.disconnect();break;
          }
          default: throw new Error('unknown Blood connection action');
        }
        signal?.throwIfAborted();if(transport)verifyGeneration();previousError=undefined;meta[7]=0;
      }catch(error){
        if(!signal?.aborted&&transport&&action!==1&&action!==2&&action!==7){
          try{verifyGeneration();}catch(stale){error=stale;}
        }
        previousError=error;meta[7]=classify(error,signal);
      }
    }
  } catch(error){
    if(transport&&typeof transport.disconnect==='function'){
      const previous=transport;transport=undefined;rom=undefined;
      try{await previous.disconnect();}catch(cleanup){throw new AggregateError([error,cleanup],'ROM connection and cleanup failed',{cause:error});}
    }
    throw error;
  }
}

/** Invoke from explicit user gesture. Lazy request only on the first OPEN
 *  action; a recovery OPEN reuses the same granted port. No default device.
 *  Invalid modes/counts fail before requestPort. */
export async function connectWebSerial(serial,core,planner,options={}){
  if(!serial||typeof serial.requestPort!=='function')throw new TypeError('Web Serial unavailable');
  let port;
  return connectRom(core,planner,async (openOptions,signal)=>{
    signal?.throwIfAborted();
    if(!port)port=await serial.requestPort();
    signal?.throwIfAborted();
    return openSelectedPort(port,core,openOptions);
  },options);
}
