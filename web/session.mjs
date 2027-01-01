/** Async I/O host for Blood's command state machine. No protocol decisions here.
 * A transport must provide flush/write/read/drain; no automatic device access.
 * A command owns its state across awaits; overlapping commands are rejected.
 */
const EMPTY = new Uint8Array();
const activeTransports = new WeakSet();
export class StaleSessionError extends Error {
  constructor(){super('serial connection changed during command');this.name='StaleSessionError';}
}
export class SessionError extends Error {
  constructor(code) { super('ROM session error '+code); this.name='SessionError'; this.code=code; }
}
export function createSession(core, transport, verifyGeneration=()=>{}) {
  if(typeof verifyGeneration!=='function')throw new TypeError('expected generation guard');
  for (const key of ['flush','write','read','drain']) {
    if (typeof transport?.[key] !== 'function') throw new TypeError('missing transport operation '+key);
  }
  async function run(op,data,checksum,wait,timeout,signal,statusLength,readOnly=false) {
    if (!Number.isInteger(op) || op < -1 || op > 255 || !(data instanceof Uint8Array) ||
        typeof wait !== 'boolean' || !Number.isSafeInteger(timeout) || timeout <= 0 || timeout > 2147483647) throw new RangeError('invalid command arguments');
    // The existing browser framing ABI is bounded to 65535 bytes including header.
    // Fail before flush rather than rejecting in the serial writer after a side effect.
    if (op !== -1 && data.length > 65527) throw new RangeError("browser packet limit");
    if (statusLength !== undefined && (!Number.isSafeInteger(statusLength) || statusLength < 0)) throw new RangeError('invalid response length');
    {
      const generation=transport.generation;
      const verify=()=>{verifyGeneration();if(transport.generation!==generation)throw new StaleSessionError();};
      const request=op===-1||readOnly?EMPTY:core.packetEncode(op,data,checksum);
      signal?.throwIfAborted();verify();
      let step=core.sessionStep(readOnly?6:0,op,wait,0,EMPTY), packet=EMPTY;
      for (;;) {
        signal?.throwIfAborted();verify();
        if (step.error) throw new SessionError(step.error);
        if (step.action===5) {
          const bytes=packet.slice(8,8+step.payloadLength);
          if (statusLength!==undefined) {
            const status=core.packetStatus(bytes,statusLength);
            if(status!==0)throw new SessionError(status);
          }
          return {value:step.value,bytes,declaredLength:step.declaredLength,reads:step.reads};
        }
        packet=EMPTY;
        switch (step.action) {
          case 1: await transport.flush(signal); break;
          case 2: await transport.write(request,signal); break;
          case 3: packet=await transport.read(timeout,signal); break;
          case 4: await transport.drain(signal); break;
          default: throw new Error('unknown Blood action');
        }
        signal?.throwIfAborted();verify();
        if (!(packet instanceof Uint8Array)) throw new TypeError('invalid transport packet');
        step=core.sessionStep(step.action,op,wait,step.reads,packet);
      }
    }
  }
  async function exclusive(callback) {
    if(activeTransports.has(transport))throw new Error('session command already active');
    activeTransports.add(transport);
    try {return await callback();}
    finally {activeTransports.delete(transport);}
  }
  // The sequence owns the transport between commands, not just during awaits.
  // Transaction methods cannot be reused after callback completion or overlap.
  async function transaction(callback) {
    if(typeof callback!=='function')throw new TypeError('expected transaction callback');
    return exclusive(async ()=>{
      let closed=false,pending;
      const transactionGeneration=transport.generation;
      const verifyTransaction=()=>{verifyGeneration();if(transport.generation!==transactionGeneration)throw new StaleSessionError();};
      function invoke(...args) {
        if(closed||pending)return Promise.reject(new Error('transaction unavailable'));
        try{verifyTransaction();}catch(error){return Promise.reject(error);}
        const active=run(...args);
        pending=active;
        active.then(()=>{if(pending===active)pending=undefined;},()=>{if(pending===active)pending=undefined;});
        return active;
      }
      const tx=Object.freeze({
        command(op,data=EMPTY,checksum=0,wait=true,timeout=3000,signal){
          return invoke(op,data,checksum,wait,timeout,signal,undefined);
        },
        checkCommand(op,data=EMPTY,checksum=0,responseLength=0,timeout=3000,signal){
          return invoke(op,data,checksum,true,timeout,signal,responseLength);
        },
        readPacket(op,timeout=3000,signal){
          return invoke(op,EMPTY,0,true,timeout,signal,undefined,true);
        }
      });
      let value,problem,failed=false;
      try {value=await callback(tx);} catch(error){failed=true;problem=error;}
      finally {closed=true;}
      if(pending){try{await pending;}catch(error){if(!failed){failed=true;problem=error;}}if(!failed){failed=true;problem=new Error('transaction returned before command completed');}}
      if(failed)throw problem;
      verifyTransaction();return value;
    });
  }
  return Object.freeze({
    command(op,data=EMPTY,checksum=0,wait=true,timeout=3000,signal) {
      return exclusive(()=>run(op,data,checksum,wait,timeout,signal,undefined));
    },
    checkCommand(op,data=EMPTY,checksum=0,responseLength=0,timeout=3000,signal) {
      return exclusive(()=>run(op,data,checksum,true,timeout,signal,responseLength));
    },
    readPacket(op,timeout=3000,signal) {
      return exclusive(()=>run(op,EMPTY,0,true,timeout,signal,undefined,true));
    },
    transaction
  });
}
