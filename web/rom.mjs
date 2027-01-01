import {createSession,SessionError} from './session.mjs';
const EMPTY=new Uint8Array();
export class StaleRomSessionError extends Error {
  constructor(){super('ROM connection changed during operation');this.name='StaleRomSessionError';}
}
export class IdentityError extends Error {
  constructor(code,raw){super(code===-12?'Unknown chip ID '+raw:'Unknown magic '+raw);this.name='IdentityError';this.code=code;this.raw=raw;}
}
const FLAG_NAMES=['SECURE_BOOT_EN','SECURE_BOOT_AGGRESSIVE_REVOKE','SECURE_DOWNLOAD_ENABLE','SECURE_BOOT_KEY_REVOKE0','SECURE_BOOT_KEY_REVOKE1','SECURE_BOOT_KEY_REVOKE2','SOFT_DIS_JTAG','HARD_DIS_JTAG','DIS_USB','DIS_DOWNLOAD_DCACHE','DIS_DOWNLOAD_ICACHE'];
function decodeSecurity(core,cache) {
  const view=new DataView(cache.buffer,cache.byteOffset,cache.byteLength);
  const flags=view.getUint32(0,true);
  return {flags,flashCryptCnt:cache[4],keyPurposes:[...cache.slice(5,12)],
    chipId:cache.length===20?view.getUint32(12,true):null,apiVersion:cache.length===20?view.getUint32(16,true):null,
    parsedFlags:Object.fromEntries(FLAG_NAMES.map((name,bit)=>[name,core.securityFlag(flags,bit)]))};
}
/** Experimental ROM session. The Blood continuation chooses commands, retry,
 *  response length, chip and cache. JS only marshals and awaits host I/O.
 *  One object per device connection. Explicitly clear cache after reset,
 *  baud/reconnect/disconnect until lifecycle generation is supplied.
 */
export function createRomSession(core,transport,verifyConnection=()=>{}) {
  const session=createSession(core,transport,verifyConnection);
  let cache=EMPTY,busy=false;
  let generation=transport.generation;
  function invalidateGeneration(){
    if(transport.generation!==generation){cache=EMPTY;generation=transport.generation;}
  }
  async function run(kind,{address=0,timeout=3000,useCache=true,signal}={}) {
    if(busy)throw new Error('ROM operation already active');
    if(!Number.isInteger(address)||address<0||address>0xffffffff ||
       !Number.isInteger(timeout)||timeout<=0||timeout>2147483647||typeof useCache!=='boolean')throw new RangeError('invalid ROM input');
    busy=true;
    try {
      verifyConnection();
      const result=await session.transaction(async tx=>{
        verifyConnection();invalidateGeneration();
        const currentGeneration=generation;
        const verifyGeneration=()=>{
          verifyConnection();
          if(transport.generation!==currentGeneration){invalidateGeneration();throw new StaleRomSessionError();}
        };
        const meta=new Uint8Array(21),m=new DataView(meta.buffer);
        meta[0]=kind;meta[4]=Number(useCache);
        m.setUint32(13,address,true);m.setUint32(17,timeout,true);
        let payload=EMPTY,originalError;
        for(;;){
          verifyGeneration();signal?.throwIfAborted();
          const step=core.romAsyncStep(meta,payload,cache),o=step.metadata;
          const v=new DataView(o.buffer,o.byteOffset,o.byteLength);
          cache=o.slice(14,14+o[13]);
          if(step.status<0){
            if(step.status===-12||step.status===-13)throw new IdentityError(step.status,v.getUint32(9,true));
            if(originalError)throw originalError;
            throw new SessionError(step.status);
          }
          if(step.status===4){
            if(kind===1)return {value:v.getInt32(9,true),bytes:payload,stubDetected:o[2]===1};
            if(kind===2)return v.getInt32(9,true);
            if(kind===3)return decodeSecurity(core,cache);
            return {name:new TextDecoder().decode(o.slice(37,37+o[36])),method:['','ById','ByMagic','InferredS2'][o[34]],secureDownloadMode:[null,false,true][o[35]]};
          }
          meta[1]=o[0];meta[2]=o[1];meta[3]=o[2];
          const op=o[3],wait=v.getUint32(5,true),data=o.slice(54,54+o[53]);
          try {
            const reply=step.status===1?await tx.command(op,data,0,true,wait,signal):
              step.status===2?await tx.readPacket(op,wait,signal):
              await tx.checkCommand(op,data,0,o[4],wait,signal);
            payload=reply.bytes;originalError=undefined;m.setInt32(5,0,true);m.setInt32(9,reply.value,true);
          } catch(error){
            signal?.throwIfAborted();verifyGeneration();
            originalError=error;payload=EMPTY;
            // Existing SessionError stores typed Blood result. Other transport
            // exceptions are Io for the continuation; preserve object on failure.
            m.setInt32(5,error instanceof SessionError?error.code:-11,true);m.setInt32(9,0,true);
          }
        }
      });
      signal?.throwIfAborted();verifyConnection();return result;
    } finally {busy=false;}
  }
  return Object.freeze({
    sync(signal){return run(1,{signal});},
    readReg(address,timeout=3000,signal){return run(2,{address,timeout,signal});},
    getSecurityInfo(useCache=true,signal){return run(3,{useCache,signal});},
    identifyChip(signal){return run(4,{signal});},
    identifyByMagic(signal){return run(5,{signal});},
    clearCache(){if(busy)throw new Error('ROM operation already active');cache=EMPTY;generation=transport.generation;}
  });
}
