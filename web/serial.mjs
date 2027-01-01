/** Minimal browser host boundary: permission, streams, clock and cancellation.
 * Framing/escaping is performed by the compiled Blood module, never by JS.
 * Experimental, no loader/flash API and no automatic device selection. */
const CHUNK_LIMIT = 65535;
const QUEUE_LIMIT = 262144;
const FRAME_LIMIT = 65535;

/** Call from an explicit user gesture; `serial` can be a fake for testing. */
export async function openWebSerial(serial, core, options) {
  if (!serial || typeof serial.requestPort !== 'function') throw new Error('Web Serial unavailable');
  const baudRate = options?.baudRate;
  if (!Number.isSafeInteger(baudRate) || baudRate <= 0) throw new RangeError('invalid baud rate');
  const port = await serial.requestPort();
  await port.open({bufferSize:65536,...options,baudRate});
  try { return createHost(port,core); }
  catch (error) { await port.close(); throw error; }
}

function createHost(port,core) {
  if (!port.readable || !port.writable) throw new Error('serial streams unavailable');
  const reader = port.readable.getReader();
  const queue = [];
  let queued = 0, ended = false, closed = false, fault, activeRead = false, activeWriter, writeTask, closeTask;
  const waiters = new Set();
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
      timer=setTimeout(()=>{cleanup();if(quiet)resolve();else reject(new Error('serial read timeout'));},timeout);
      if(signal?.aborted)onAbort();
    });
  }
  const pump = (async()=>{
    try {
      while (!closed) {
        const {value,done} = await reader.read();
        if (done || closed) break;
        if (!(value instanceof Uint8Array)) throw new TypeError('invalid serial chunk');
        // During flush/drain, discard even single chunks larger than queue limit.
        // Record receipt activity independently; no frame data is buffered.
        if(discarding){if(value.length)lastArrival=performance.now();wake();continue;}
        if (queued + value.length > QUEUE_LIMIT) throw new RangeError('serial receive queue limit');
        for(let at=0;at<value.length;at+=CHUNK_LIMIT){const chunk=value.slice(at,at+CHUNK_LIMIT);queue.push(chunk);queued+=chunk.length;}
        wake();
      }
    } catch (error) { fault=error;queue.length=0;queued=0; }
    finally {reader.releaseLock();ended=true;wake();}
  })();
  function ensureInput(signal) {
    if(closed)throw new Error('serial disconnected');
    if(signal?.aborted)throw new Error('serial read aborted');
    if(fault)throw fault;
    if(ended)throw new Error('serial stream ended');
  }
  return Object.freeze({
    async flush(signal) {
      ensureInput(signal);
      if(activeRead)throw new Error('read already active');
      activeRead=true;discarding=true;
      try {
        queue.length=0;queued=0;
        // Yield a task turn: pending reader.read() fulfillments and queued
        // stream chunks can resume while discard mode is active.
        // This is not a guarantee about unread OS/device buffers.
        await pumpBarrier();
        ensureInput(signal);
      } finally {discarding=false;activeRead=false;}
    },
    async drain(signal) {
      ensureInput(signal);
      if(activeRead)throw new Error('read already active');
      activeRead=true;discarding=true;
      try {
        queue.length=0;queued=0;
        // Same nominal quiet/max windows as upstream, but discard arrival
        // traffic immediately rather than growing the receive queue.
        lastArrival=performance.now();
        const deadline=lastArrival+400;
        while(true) {
          ensureInput(signal);
          const remaining=Math.min(deadline,lastArrival+100)-performance.now();
          if(remaining<=0)break;
          await wait(remaining,signal,true);
        }
        // Also discard any already pending stream deliveries before returning.
        await pumpBarrier();
        ensureInput(signal);
      } finally {discarding=false;activeRead=false;}
    },
    async read(timeout, signal) {
      if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 2147483647) throw new RangeError('invalid timeout');
      if (activeRead) throw new Error('read already active');
      activeRead=true;
      try {
        let state=0,total=0,parts=[];
        while(true){
          if(closed)throw new Error('serial disconnected');
          if(signal?.aborted)throw new Error('serial read aborted');
          if(fault)throw fault;
          if(queue.length===0){if(ended)throw new Error('serial stream ended');await wait(timeout,signal);continue;}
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
      return writeTask;
    },
    disconnect() {
      if(closeTask)return closeTask;
      closed=true;queue.length=0;queued=0;wake();
      closeTask=(async()=>{
        // Cancel the outstanding browser read, then wait for the lock release.
        // A write already handed to the device cannot be undone.
        if(!ended){try{await reader.cancel();}catch(error){fault=error;}}
        await pump;
        if(activeWriter){try{await activeWriter.abort();}catch(error){fault=error;}}
        if(writeTask){try{await writeTask;}catch{/* caller sees write rejection */}}
        await port.close();
      })();
      return closeTask;
    },
  });
}
