/** Minimal browser host boundary: permission, streams, clock and cancellation.
 * Framing/escaping is performed by the compiled Blood module, never by JS.
 * Experimental, no loader/flash API and no automatic device selection. */
import {createReadStreamPump} from './read-stream-recovery.mjs';
const CHUNK_LIMIT = 65535;
const QUEUE_LIMIT = 262144;
const FRAME_LIMIT = 65535;
export class SerialDiscontinuityError extends Error {
  constructor(cause){super('serial stream changed',{cause});this.name='SerialDiscontinuityError';}
}
export class SerialTimeoutError extends Error {
  constructor(){super('serial read timeout');this.name='SerialTimeoutError';}
}

/** Call from an explicit user gesture; `serial` can be a fake for testing. */
export async function openWebSerial(serial, core, options) {
  if (!serial || typeof serial.requestPort !== 'function') throw new Error('Web Serial unavailable');
  const baudRate = options?.baudRate;
  if (!Number.isSafeInteger(baudRate) || baudRate <= 0) throw new RangeError('invalid baud rate');
  const port = await serial.requestPort();
  return openSelectedPort(port,core,options);
}

/** Open a port already granted by an explicit user gesture. No requestPort. */
export async function openSelectedPort(port,core,options) {
  if(!port||typeof port.open!=='function'||typeof port.close!=='function')throw new TypeError('invalid selected port');
  const baudRate=options?.baudRate;
  if(!Number.isSafeInteger(baudRate)||baudRate<=0)throw new RangeError('invalid baud rate');
  await port.open({bufferSize:65536,...options,baudRate});
  try { return createLifecycle(port,core,{bufferSize:65536,...options,baudRate}); }
  catch (error) { await port.close(); throw error; }
}

/** Host lifecycle uses a single explicitly selected port, never requests another.
 * Any generation change invalidates ROM cache; caller must serialize whole ROM
 * commands against lifecycle operations (only individual I/O calls are guarded).
 */
function createLifecycle(port,core,initial) {
  let terminal=false, transition, closing, active=0, generation=0, dtr=false, rts;
  const invalidate=()=>{generation++;};
  let inner=createHost(port,core,invalidate), options={...initial}, baudRate=initial.baudRate;
  const lifetime=new AbortController();
  function ensure(){if(terminal||!inner)throw Error('serial disconnected');if(transition)throw Error('serial lifecycle busy');}
  function io(method,...args){
    try{ensure();active++;}catch(e){return Promise.reject(e);}
    return (async()=>{try{return await inner[method](...args);}finally{active--;}})();
  }
  function exclusive(fn){
    try{ensure();if(active||inner.busyWriting)throw Error('serial operation active');}catch(e){return Promise.reject(e);}
    // Assign the promise before running fn: synchronous capability methods cannot
    // race with a second lifecycle request, and callers see the transition guard.
    const task=Promise.resolve().then(()=>{
      // The synchronous guard reserved the transition, but disconnect may have
      // made the host terminal before this microtask starts. Do not call fn.
      if(terminal||!inner)throw Error('serial disconnected');
      return fn();
    });
    transition=task;
    return task.finally(()=>{if(transition===task)transition=undefined;});
  }
  function flag(value){if(typeof value!=='boolean')throw TypeError('signal must be boolean');}
  function verifyLifecycle(expected){
    if(terminal)throw Error('serial disconnected');
    if(expected!==undefined&&generation!==expected)throw new SerialDiscontinuityError();
  }
  async function updateDTR(value,expected){
    verifyLifecycle(expected);await port.setSignals({dataTerminalReady:value});dtr=value;verifyLifecycle(expected);
  }
  async function updateRTS(value,signal,expected){
    verifyLifecycle(expected);await port.setSignals({requestToSend:value});rts=value;
    signal?.throwIfAborted();verifyLifecycle(expected);await updateDTR(dtr,expected);
  }
  return Object.freeze({
    get generation(){return generation;},get baudRate(){return baudRate;},
    read:(...args)=>io('read',...args),write:(...args)=>io('write',...args),
    flush:(...args)=>io('flush',...args),drain:(...args)=>io('drain',...args),
    rawRead:(...args)=>io('rawRead',...args),
    peek:(...args)=>io('peek',...args),
    getInfo(){ensure();const info=typeof port.getInfo==='function'?port.getInfo():{};return {usbVendorId:info?.usbVendorId,usbProductId:info?.usbProductId};},
    async setDTR(value){flag(value);return exclusive(async()=>{const owned=++generation;await updateDTR(value,owned);});},
    async setRTS(value){flag(value);return exclusive(async()=>{const owned=++generation;await updateRTS(value,undefined,owned);});},
    async setSignals(d,r,b){
      if(d!==undefined)flag(d);if(r!==undefined)flag(r);if(b!==undefined)flag(b);
      return exclusive(async()=>{const owned=++generation;verifyLifecycle(owned);await port.setSignals({dataTerminalReady:d,requestToSend:r,break:b});if(d!==undefined)dtr=d;if(r!==undefined)rts=r;verifyLifecycle(owned);});
    },
    /** Execute a caller-requested Blood reset plan, exclusively. The delay
     * capability can be injected for synthetic tests. No reset on open.
     */
    async resetPlan(actions,{signal,wait=resetDelay}={}){
      if(!Array.isArray(actions)||!actions.length||actions.length>64||typeof wait!=='function')throw TypeError('invalid reset plan');
      // Snapshot and validate all actions before any control-line side effects.
      const plan=Array.from({length:actions.length},(_,index)=>{
        const a=actions[index];
        if(!Array.isArray(a))throw TypeError('invalid reset action');
        const [kind,value,other]=a;
        if(kind==='both'&&a.length===3){flag(value);flag(other);}
        else if((kind==='dtr'||kind==='rts')&&a.length===2)flag(value);
        else if(kind!=='wait'||a.length!==2||!Number.isInteger(value)||value<0||value>60000)throw TypeError('invalid reset action');
        return a.slice();
      });
      const combined=signal?AbortSignal.any([signal,lifetime.signal]):lifetime.signal;
      return exclusive(async()=>{
        combined.throwIfAborted();const owned=++generation;
        for(const [kind,value,other] of plan){
          combined.throwIfAborted();verifyLifecycle(owned);
          if(kind==='both'){await port.setSignals({dataTerminalReady:value,requestToSend:other});dtr=value;rts=other;}
          else if(kind==='dtr')await updateDTR(value,owned);
          else if(kind==='rts')await updateRTS(value,combined,owned);
          else await wait(value,combined);
          combined.throwIfAborted();verifyLifecycle(owned);
        }
      });
    },
    async changeBaudrate(baud, overrides={}, restoreSignals=true){
      if(!Number.isSafeInteger(baud)||baud<=0)throw RangeError('invalid baud rate');
      if(overrides===undefined)overrides={};
      if(!overrides||typeof overrides!=='object'||Array.isArray(overrides)||typeof restoreSignals!=='boolean')throw TypeError('invalid baud options');
      return exclusive(async()=>{
        const owned=++generation;
        // Nonstandard capability used by some transports, not ordinary SerialPort.
        if(typeof port.setBaudRate==='function'){
          try{verifyLifecycle(owned);await port.setBaudRate(baud);verifyLifecycle(owned);baudRate=baud;options={...options,baudRate:baud};return false;}
          catch(error){
            // Do not publish a successful new baud or reuse an uncertain port,
            // even when driver cleanup itself fails.
            const failed=inner;inner=undefined;baudRate=0;
            try{await failed.disconnect();}catch(cleanup){throw new AggregateError([error,cleanup],'serial baud change and cleanup failed',{cause:error});}
            throw error;
          }
        }
        const previous=inner;
        await previous.disconnect();
        inner=undefined;baudRate=0;
        if(terminal)throw Error('serial disconnected');
        const next={...options,...overrides,baudRate:baud};
        let opened=false;
        try{
          await port.open(next);opened=true;
          if(terminal)throw Error('serial disconnected');
          if(restoreSignals&&rts!==undefined&&next.flowControl!=='hardware'){
            // Preserve upstream UART ordering (RTS then DTR); never toggle if
            // caller disables restoration (e.g. USB-OTG).
            await port.setSignals({requestToSend:rts});
            if(terminal)throw Error('serial disconnected');
            await updateDTR(dtr);
          }
          if(terminal)throw Error('serial disconnected');
          inner=createHost(port,core,invalidate);options=next;baudRate=baud;return true;
        }catch(error){if(opened)await port.close();throw error;}
      });
    },
    disconnect(){
      if(closing)return closing;
      terminal=true;generation++;lifetime.abort(new Error("serial disconnected"));
      closing=(async()=>{try{if(transition)await transition.catch(()=>{});if(inner)await inner.disconnect();}finally{inner=undefined;baudRate=0;}})();
      return closing;
    }
  });
}

function resetDelay(ms,signal){
  return new Promise((resolve,reject)=>{
    let timer;
    function cleanup(){clearTimeout(timer);signal.removeEventListener('abort',abort);}
    function abort(){cleanup();reject(signal.reason);}
    signal.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>{cleanup();resolve();},ms);
    if(signal.aborted)abort();
  });
}

function createHost(port,core,invalidate) {
  if (!port.readable || !port.writable) throw new Error('serial streams unavailable');
  if(port.readable.locked)throw Error('serial readable already locked');
  const queue = [];
  let queued = 0, ended = false, closed = false, fault, activeRead = false, activeWriter, writeTask, closeTask;
  const waiters = new Set(), writeInvalidators=new Set();
  let epoch=0, gap;
  let discarding = false, lastArrival = 0;
  const pumpBarrier = () => new Promise(resolve=>setTimeout(resolve,0));
  function wake() { for (const waiter of [...waiters]) waiter(); }
  function wait(timeout,signal,quiet=false) {
    return new Promise((resolve,reject)=>{
      let timer;
      function cleanup(){clearTimeout(timer);waiters.delete(onWake);signal?.removeEventListener('abort',onAbort);}
      function onWake(){cleanup();resolve();}
      function onAbort(){cleanup();reject(new Error('serial read aborted'));}
      waiters.add(onWake);signal?.addEventListener('abort',onAbort,{once:true});
      timer=setTimeout(()=>{cleanup();if(quiet)resolve();else reject(new SerialTimeoutError());},timeout);
      if(signal?.aborted)onAbort();
    });
  }
  function clearQueue(){queue.length=0;queued=0;}
  function invalidateWrites(error){for(const reject of [...writeInvalidators])reject(error);}
  const pump=createReadStreamPump(port,{
    onChunk(value){
      if(closed)return;
      // During flush/drain discard arrivals, including chunks exceeding the bound.
      if(discarding){if(value.length)lastArrival=performance.now();wake();return;}
      if(queued+value.length>QUEUE_LIMIT)throw new RangeError('serial receive queue limit');
      for(let at=0;at<value.length;at+=CHUNK_LIMIT){const chunk=value.slice(at,at+CHUNK_LIMIT);queue.push(chunk);queued+=chunk.length;}
      wake();
    },
    onDiscontinuity(reason){
      if(closed)return;
      gap=new SerialDiscontinuityError(reason);epoch++;invalidate();
      clearQueue();invalidateWrites(gap);wake();
    },
    onEnd(error){
      ended=true;
      if(!closed){fault=error;clearQueue();invalidate();invalidateWrites(error??new Error('serial stream ended'));}
      wake();
    }
  });
  function ensureInput(signal,expected=epoch) {
    if(closed)throw new Error('serial disconnected');
    if(signal?.aborted)throw new Error('serial read aborted');
    if(expected!==epoch)throw gap;
    if(fault)throw fault;
    if(ended)throw new Error('serial stream ended');
  }
  return Object.freeze({
    get busyWriting(){return activeWriter!==undefined;},
    peek(signal) {
      ensureInput(signal);
      if(activeRead)throw new Error('read already active');
      const snapshot=new Uint8Array(queued);
      let offset=0;for(const chunk of queue){snapshot.set(chunk,offset);offset+=chunk.length;}
      return snapshot;
    },
    async flush(signal) {
      ensureInput(signal);
      if(activeRead)throw new Error('read already active');
      activeRead=true;discarding=true;const expected=epoch;
      try {
        queue.length=0;queued=0;
        // Yield a task turn: pending reader.read() fulfillments and queued
        // stream chunks can resume while discard mode is active.
        // This is not a guarantee about unread OS/device buffers.
        await pumpBarrier();
        ensureInput(signal,expected);
      } finally {discarding=false;activeRead=false;}
    },
    async drain(signal) {
      ensureInput(signal);
      if(activeRead)throw new Error('read already active');
      activeRead=true;discarding=true;const expected=epoch;
      try {
        queue.length=0;queued=0;
        // Same nominal quiet/max windows as upstream, but discard arrival
        // traffic immediately rather than growing the receive queue.
        lastArrival=performance.now();
        const deadline=lastArrival+400;
        while(true) {
          ensureInput(signal,expected);
          const remaining=Math.min(deadline,lastArrival+100)-performance.now();
          if(remaining<=0)break;
          await wait(remaining,signal,true);
        }
        // Also discard any already pending stream deliveries before returning.
        await pumpBarrier();
        ensureInput(signal,expected);
      } finally {discarding=false;activeRead=false;}
    },
    async rawRead(timeout,signal) {
      if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 2147483647) throw new RangeError('invalid timeout');
      if(activeRead)throw Error('read already active');
      activeRead=true;const expected=epoch;
      try{
        const deadline=performance.now()+timeout;
        for(;;){
          ensureInput(signal,expected);
          if(queue.length){const chunk=queue.shift();queued-=chunk.length;return chunk;}
          const remaining=deadline-performance.now();if(remaining<=0)throw new SerialTimeoutError();
          await wait(remaining,signal);
        }
      }finally{activeRead=false;}
    },
    async read(timeout, signal) {
      if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 2147483647) throw new RangeError('invalid timeout');
      if (activeRead) throw new Error('read already active');
      activeRead=true;const expected=epoch;
      try {
        let state=0,total=0,parts=[];
        while(true){
          ensureInput(signal,expected);
          if(queue.length===0){await wait(timeout,signal);continue;}
          const chunk=queue.shift();queued-=chunk.length;
          const result=core.slipDecodeChunk(chunk,state);
          if(result.error)throw new Error(result.error);
          state=result.state;
          if(result.consumed<chunk.length){const rest=chunk.subarray(result.consumed);queue.unshift(rest);queued+=rest.length;}
          total+=result.bytes.length;
          if(total>FRAME_LIMIT)throw new RangeError('serial frame limit');
          parts.push(result.bytes);
          if(result.complete){const packet=new Uint8Array(total);let at=0;for(const part of parts){packet.set(part,at);at+=part.length;}return packet;}
        }
      } finally {activeRead=false;}
    },
    async write(data) {
      if(closed||ended)throw new Error('serial disconnected');
      if(activeWriter)throw new Error('write already active');
      const encoded=core.slipEncode(data);
      const writer=port.writable.getWriter();activeWriter=writer;
      writeTask=(async()=>{try{await writer.write(encoded);}finally{writer.releaseLock();activeWriter=undefined;}})();
      // The driver write cannot be undone. Reject the caller immediately on gap,
      // while retaining the lock/task until the actual browser write settles.
      let rejectGap;
      const discontinuity=new Promise((_,reject)=>{rejectGap=reject;writeInvalidators.add(reject);});
      try{return await Promise.race([writeTask,discontinuity]);}
      finally{writeInvalidators.delete(rejectGap);}
    },
    disconnect() {
      if(closeTask)return closeTask;
      closed=true;clearQueue();invalidateWrites(new Error('serial disconnected'));wake();
      closeTask=(async()=>{
        // Cancel the outstanding browser read, then wait for the lock release.
        // A write already handed to the device cannot be undone.
        await pump.stop();
        if(activeWriter){try{await activeWriter.abort();}catch(error){fault=error;}}
        if(writeTask){try{await writeTask;}catch{/* caller sees write rejection */}}
        await port.close();
      })();
      return closeTask;
    },
  });
}
