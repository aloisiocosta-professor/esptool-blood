/** Harness-only async provider boundary. All register selection, sequencing
 *  poll bounds, typed recovery and size mapping are compiled Blood. No hardware
 *  binding. The caller supplies one exclusive provider epoch. */
import {isProxy} from 'node:util/types';
const abortedGetter=Object.getOwnPropertyDescriptor(AbortSignal.prototype,'aborted').get;
export function createSpiMockSession(core,provider) {
 let retired=false,busy=false;
 const epoch=provider.generation;
 function retire(){if(!retired){retired=true;provider.retire();}}
 return Object.freeze({async run(args,signal){
  if(retired)throw Error('SPI epoch retired');
  if(busy)throw Error('SPI transaction active');
  // Acquire before *any* caller-owned property access or proxy trap. The
  // finally below releases only this invocation's lock.
  busy=true;
  let effectIssued=false;
  try {
   const badInput=()=>{throw RangeError('invalid SPI ABI input');};
   if(!Array.isArray(args)||Object.getOwnPropertyDescriptor(args,'length')?.value!==8)badInput();
   // Copy exactly eight own data properties into a fresh dense literal.
   // No caller .some/.slice, iterator, species, inherited indices or getters.
   // Validate each copied scalar, never the mutable source on a second pass.
   const request=[0,0,0,0,0,0,0,0];
   for(let i=0;i<8;i++){
    const field=Object.getOwnPropertyDescriptor(args,String(i));
    if(!field||!Object.hasOwn(field,'value'))badInput();
    const value=field.value;
    if(!Number.isInteger(value)||value<0||value>0xffffffff)badInput();
    request[i]=value;
   }
   Object.freeze(request);
   // This test adapter runs on Node: the Node intrinsic reads symbol-backed
   // state, so reject proxy receivers rather than letting traps spoof it.
   // Only an omitted signal or a direct native AbortSignal is accepted.
   const verify=()=>{
    let aborted=false;
    try {
     if(signal!==undefined){
      if(signal===null||typeof signal!=='object'||isProxy(signal)||Object.getPrototypeOf(signal)!==AbortSignal.prototype)throw TypeError('invalid receiver');
      // Node's intrinsic accesses symbol properties. Do not allow a caller
      // to replace their data descriptors with executable getters mid-flight.
      for(const key of Object.getOwnPropertySymbols(signal)){
       if(!Object.hasOwn(Object.getOwnPropertyDescriptor(signal,key),'value'))throw TypeError('invalid signal symbol');
      }
      aborted=Reflect.apply(abortedGetter,signal,[]);
     }
    }
    catch(e){if(effectIssued)retire();throw TypeError('invalid SPI AbortSignal',{cause:e});}
    // Check the epoch AFTER reading cancellation, before a fake effect.
    if(aborted||provider.generation!==epoch){retire();throw Error('SPI epoch changed or aborted');}
   };
   let state=[0,0,0,0,0,0],error=0,value=0;
   for(;;){
    verify();
    let r;
    try {r=core.step(request,state,error,value);}
    catch(e){if(effectIssued)retire();throw e;}
    if(r.code<0){
     if(r.retire)retire();
     throw Object.assign(Error('SPI failure '+r.code),{code:r.code,detail:r.detail});
    }
    if(r.code===3){verify();return {raw:r.state[5],size:r.size||null};}
    if(r.code!==1&&r.code!==2){retire();throw Error('invalid SPI effect');}
    state=r.state;
    let reply;
    try {
     const effect=provider.effect,kind=r.code,address=r.address,data=r.value;
     verify();
     effectIssued=true;
     reply=await Reflect.apply(effect,provider,[kind,address,data]);
    }
    catch(e){retire();throw e;}
    verify();
    if(!reply||![0,1,2,3].includes(reply.error)||!Number.isInteger(reply.value)||reply.value<0||reply.value>0xffffffff){retire();throw Error('invalid SPI effect reply');}
    error=reply.error;value=reply.value;
   }
  }finally{busy=false;}
 }});
}
