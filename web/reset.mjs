/** Pure Blood decides reset plans. This bridge only marshals and invokes
 * explicitly supplied I/O capabilities. No automatic port selection.
 */
const MODES=Object.freeze({'classic':0,'usb-jtag':1,'hard':2,'hard-otg':3,'custom':4});
export async function loadResetPlanner(bytes){
  const {instance}=await WebAssembly.instantiate(bytes,{});
  const e=instance.exports;e.__wasm_call_ctors?.();
  return Object.freeze({
    plan(mode,delay=0,sequence=''){
      if(!Object.hasOwn(MODES,mode)||!Number.isInteger(delay)||delay<0||delay>60000||typeof sequence!=='string'||sequence.length>512)throw RangeError('invalid reset plan arguments');
      const input=new TextEncoder().encode(sequence);
      if(input.length>512)throw RangeError('invalid reset sequence length');
      const n=Math.max(input.length,1),capacity=192;
      let i=0,o=0;
      try{
        i=e.blood_alloc(n,16)>>>0;o=e.blood_alloc(capacity,16)>>>0;
        if(!i||!o)throw Error('WASM allocation failed');
        new Uint8Array(e.memory.buffer).set(input,i);
        const count=e.esp_reset_plan(MODES[mode],delay,i,input.length,o,capacity);
        if(count<1||count>64)throw RangeError('invalid reset plan: '+count);
        const m=new DataView(e.memory.buffer,o,count*3),actions=[];
        for(let k=0;k<count;k++){
          const code=m.getUint8(k*3),a=m.getUint16(k*3+1,true);
          if(code===1&&a<=3)actions.push(['both',Boolean(a&1),Boolean(a&2)]);
          else if(code===2&&a<=1)actions.push(['dtr',Boolean(a)]);
          else if(code===3&&a<=1)actions.push(['rts',Boolean(a)]);
          else if(code===4&&a<=60000)actions.push(['wait',a]);
          else throw Error('invalid WASM reset action');
        }
        return actions;
      }finally{if(o)e.blood_free(o,capacity);if(i)e.blood_free(i,n);}
    }
  });
}
