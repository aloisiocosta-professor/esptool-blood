/** Browser/Node host bridge for the compiled Blood core. No serial access. */
export async function loadProtocol(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  const view = () => new Uint8Array(e.memory.buffer);
  let valid = true;
  function withBuffers(input, capacity, fn, inputLimit = 65535) {
    if (!valid) throw new Error('WASM instance retired after trap');
    if (!(input instanceof Uint8Array)) throw new TypeError('expected Uint8Array');
    if (input.length > inputLimit || capacity > 131072) throw new RangeError('protocol payload limit');
    const n = Math.max(1, input.length), m = Math.max(1, capacity);
    let i = 0, o = 0;
    try {
      i = e.blood_alloc(n, 16) >>> 0;
      if (!i) throw new Error('WASM allocation failed');
      o = e.blood_alloc(m, 16) >>> 0;
      if (!o) throw new Error('WASM allocation failed');
      view().set(input, i);
      return fn(i, o);
    } catch (error) { valid = false; throw error; }
    finally {
      if (valid) {
        if (o) e.blood_free(o, m);
        if (i) e.blood_free(i, n);
      }
    }
  }
  return Object.freeze({
    packetEncode(op, data, checksum = 0) {
      if (!Number.isInteger(op) || op < 0 || op > 255) throw new RangeError('invalid opcode');
      if (!Number.isInteger(checksum) || checksum < -2147483648 || checksum > 2147483647) throw new RangeError('invalid checksum');
      return withBuffers(data, data.length+8, (i,o) => {
        const n=e.esp_packet_encode(op,i,data.length,checksum,o,data.length+8);
        if (n !== data.length+8) throw new Error('invalid packet encoding: '+n);
        return view().slice(o,o+n);
      });
    },
    sessionStep(action, op, wait, reads, packet) {
      if (!Number.isInteger(action) || action < 0 || action > 6 || action === 5 ||
          !Number.isInteger(op) || op < -1 || op > 255 || typeof wait !== 'boolean' ||
          !Number.isInteger(reads) || reads < 0 || reads > 100) throw new RangeError('invalid session input');
      return withBuffers(packet,11,(i,o)=>{
        const next=e.esp_session_step(action,op,Number(wait),reads,i,packet.length,o,11);
        if (next < 0) return {error:next};
        if (next < 1 || next > 5) throw new Error('invalid action');
        const m=new DataView(e.memory.buffer,o,11);
        const result={action:next,reads:m.getUint8(0),value:m.getInt32(1,true),payloadLength:m.getUint32(5,true),declaredLength:m.getUint16(9,true)};
        if (result.reads > 100 || (next === 5 && result.payloadLength > packet.length)) throw new Error('invalid session metadata');
        return result;
      });
    },
    connectStep(meta) {
      if(!(meta instanceof Uint8Array)||meta.length!==18)throw new RangeError('invalid connect step metadata');
      return withBuffers(meta,8,(i,o)=>{
        const action=e.esp_connect_step(i,meta.length,o,8);
        if(action===0||action>8||action< -4)throw new Error('invalid connect action');
        const data=view().slice(o,o+8);
        if(action>0&&(data[0]!==action||data[4]>1||data[7]>1))throw new Error('invalid connect output');
        return {action,metadata:data};
      });
    },
    bootDiagnostic(bytes) {
      if(!(bytes instanceof Uint8Array)||bytes.length>262144)throw new RangeError('invalid boot log snapshot');
      return withBuffers(bytes,66,(i,o)=>{
        const kind=e.esp_boot_diagnostic(i,bytes.length,o,66);
        if(kind<0||kind>2)throw new Error('invalid boot diagnostic');
        const data=view().slice(o,o+66);
        if(data[0]>64||data[1]>1)throw new Error('invalid boot diagnostic metadata');
        return {kind,token:new TextDecoder().decode(data.slice(2,2+data[0])),truncated:data[1]===1};
      },262144);
    },
    securityFlag(flags, bit) {
      if(!Number.isInteger(flags)||flags<0||flags>0xffffffff||!Number.isInteger(bit)||bit<0||bit>10)throw new RangeError('invalid security flag');
      if(!valid)throw new Error('WASM instance retired after trap');
      const result=e.esp_security_flag(flags,bit);
      if(result!==0&&result!==1)throw new Error('invalid security flag result');
      return result===1;
    },
    romAsyncStep(meta, payload, cache) {
      if (!(meta instanceof Uint8Array) || meta.length !== 21 ||
          !(payload instanceof Uint8Array) || payload.length > 65535 ||
          !(cache instanceof Uint8Array) || ![0,12,20].includes(cache.length)) throw new RangeError('invalid ROM step buffers');
      const all = new Uint8Array(21 + payload.length + cache.length);
      all.set(meta); all.set(payload,21); all.set(cache,21+payload.length);
      return withBuffers(all,96,(i,o)=>{
        const status=e.esp_rom_async_step(i,21,i+21,payload.length,i+21+payload.length,cache.length,o,96);
        if(status===0 || status>4 || status< -13)throw new Error('invalid ROM step result');
        const result=view().slice(o,o+96);
        if(![0,12,20].includes(result[13])||result[36]>16||result[53]>36)throw new Error('invalid ROM metadata');
        return {status,metadata:result};
      },65535+41);
    },
    packetStatus(data, responseLength) {
      if (!Number.isSafeInteger(responseLength) || responseLength < 0) throw new RangeError('invalid response length');
      return withBuffers(data,0,i=>e.esp_packet_status(i,data.length,BigInt(responseLength)));
    },
    checksum(data, state = 0xef) {
      if (!Number.isInteger(state) || state < -2147483648 || state > 2147483647) throw new RangeError('signed 32-bit state required');
      return withBuffers(data, 0, (i) => e.esp_checksum(i, data.length, state));
    },
    slipDecodeChunk(data, state = 0) {
      if (!Number.isInteger(state) || state < 0 || state > 2) throw new RangeError('invalid decoder state');
      if (!(data instanceof Uint8Array)) throw new TypeError('expected Uint8Array');
      const capacity = 9 + data.length;
      return withBuffers(data, capacity, (i, o) => {
        const status = e.esp_slip_decode_chunk(i, data.length, state, o, capacity);
        if (status === -2) return {error: 'invalid-head'};
        if (status === -3) return {error: 'invalid-escape'};
        if (status !== 0 && status !== 1) throw new Error('invalid decoder result');
        const metadata = new DataView(e.memory.buffer, o, 9);
        const nextState = metadata.getUint8(0);
        const consumed = metadata.getUint32(1, true), written = metadata.getUint32(5, true);
        if (nextState > 2 || consumed > data.length || written > consumed ||
            (status === 0 && consumed !== data.length) || (status === 1 && nextState !== 0)) {
          throw new Error('invalid decoder metadata');
        }
        return {state: nextState, consumed, bytes: view().slice(o + 9, o + 9 + written), complete: status === 1};
      });
    },
    slipEncode(data) {
      const capacity = 2 * data.length + 2;
      return withBuffers(data, capacity, (i, o) => {
        const written = e.esp_slip_encode(i, data.length, o, capacity);
        if (written < 2 || written > capacity) throw new Error('invalid codec result');
        return view().slice(o, o + written);
      });
    },
  });
}
