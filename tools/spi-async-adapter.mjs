/** Harness-only async provider boundary. All register selection, sequencing
 *  poll bounds, typed recovery and size mapping are compiled Blood. No hardware
 *  binding. The caller supplies one exclusive provider epoch. */
export function createSpiMockSession(core,provider) {
 let retired=false,busy=false;
 const epoch=provider.generation;
 function retire(){if(!retired){retired=true;provider.retire();}}
 return Object.freeze({async run(args,signal){
  if(retired)throw Error('SPI epoch retired');
  if(busy)throw Error('SPI transaction active');
  if(!Array.isArray(args)||args.length!==8||args.some(x=>!Number.isInteger(x)||x<0||x>0xffffffff))throw RangeError('invalid SPI ABI input');
  const request=args.slice(); // immutable snapshot while awaiting provider
  const verify=()=>{if(provider.generation!==epoch||signal?.aborted){retire();throw Error('SPI epoch changed or aborted');}};
  busy=true;
  let effectIssued=false;
  try {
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
    effectIssued=true;
    try {reply=await provider.effect(r.code,r.address,r.value);}
    catch(e){retire();throw e;}
    verify();
    if(!reply||![0,1,2,3].includes(reply.error)||!Number.isInteger(reply.value)||reply.value<0||reply.value>0xffffffff){retire();throw Error('invalid SPI effect reply');}
    error=reply.error;value=reply.value;
   }
  }finally{busy=false;}
 }});
}
