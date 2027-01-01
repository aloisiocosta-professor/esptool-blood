/** Browser/Node host bridge for the compiled Blood core. No serial access. */
export async function loadProtocol(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  const view = () => new Uint8Array(e.memory.buffer);
  let valid = true;
  function withBuffers(input, capacity, fn) {
    if (!valid) throw new Error('WASM instance retired after trap');
    if (!(input instanceof Uint8Array)) throw new TypeError('expected Uint8Array');
    if (input.length > 65535 || capacity > 131072) throw new RangeError('protocol payload limit');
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
    checksum(data, state = 0xef) {
      if (!Number.isInteger(state) || state < -2147483648 || state > 2147483647) throw new RangeError('signed 32-bit state required');
      return withBuffers(data, 0, (i) => e.esp_checksum(i, data.length, state));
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
