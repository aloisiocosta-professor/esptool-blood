/** Async I/O host for Blood's command state machine. No protocol decisions here.
 * A transport must provide flush/write/read/drain; no automatic device access.
 * A command owns its state across awaits; overlapping commands are rejected.
 */
const EMPTY = new Uint8Array();
const activeTransports = new WeakSet();
export class SessionError extends Error {
  constructor(code) { super('ROM session error '+code); this.name='SessionError'; this.code=code; }
}
export function createSession(core, transport) {
  for (const key of ['flush','write','read','drain']) {
    if (typeof transport?.[key] !== 'function') throw new TypeError('missing transport operation '+key);
  }
  async function run(op,data,checksum,wait,timeout,signal,statusLength) {
    if (activeTransports.has(transport)) throw new Error('session command already active');
    if (!Number.isInteger(op) || op < -1 || op > 255 || !(data instanceof Uint8Array) ||
        typeof wait !== 'boolean' || !Number.isSafeInteger(timeout) || timeout <= 0 || timeout > 2147483647) throw new RangeError('invalid command arguments');
    // The existing browser framing ABI is bounded to 65535 bytes including header.
    // Fail before flush rather than rejecting in the serial writer after a side effect.
    if (op !== -1 && data.length > 65527) throw new RangeError("browser packet limit");
    if (statusLength !== undefined && (!Number.isSafeInteger(statusLength) || statusLength < 0)) throw new RangeError('invalid response length');
    activeTransports.add(transport);
    try {
      const request=op===-1?EMPTY:core.packetEncode(op,data,checksum);
      signal?.throwIfAborted();
      let step=core.sessionStep(0,op,wait,0,EMPTY), packet=EMPTY;
      for (;;) {
        signal?.throwIfAborted();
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
        signal?.throwIfAborted();
        if (!(packet instanceof Uint8Array)) throw new TypeError('invalid transport packet');
        step=core.sessionStep(step.action,op,wait,step.reads,packet);
      }
    } finally { activeTransports.delete(transport); }
  }
  return Object.freeze({
    command(op,data=EMPTY,checksum=0,wait=true,timeout=3000,signal) {
      return run(op,data,checksum,wait,timeout,signal,undefined);
    },
    checkCommand(op,data=EMPTY,checksum=0,responseLength=0,timeout=3000,signal) {
      return run(op,data,checksum,true,timeout,signal,responseLength);
    }
  });
}
