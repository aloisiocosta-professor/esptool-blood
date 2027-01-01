/** Host ABI only. The digest algorithm is the compiled Blood std implementation.
 * MD5 is retained for esptool compatibility, not security or authentication. */
export async function loadDigest(bytes) {
  const {instance}=await WebAssembly.instantiate(bytes,{});
  const e=instance.exports;e.__wasm_call_ctors?.();let valid=true;
  return Object.freeze({md5(data){
    if(!valid)throw new Error('WASM instance retired after trap');
    if(!(data instanceof Uint8Array))throw new TypeError('expected Uint8Array');
    if(data.length>64*1024*1024)throw new RangeError('experimental 64 MiB digest limit');
    const n=Math.max(data.length,1);let i=0,o=0;
    try{
      i=e.blood_alloc(n,16)>>>0;if(!i)throw new Error('WASM input allocation failed');
      o=e.blood_alloc(16,16)>>>0;if(!o)throw new Error('WASM digest allocation failed');
      new Uint8Array(e.memory.buffer).set(data,i);
      if(e.esp_md5(i,data.length,o,16)!==0)throw new Error('invalid digest status');
      return new Uint8Array(e.memory.buffer).slice(o,o+16);
    }catch(error){valid=false;throw error;}
    finally{if(valid){if(o)e.blood_free(o,16);if(i)e.blood_free(i,n);}}
  }});
}
