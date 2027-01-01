/** Actual compiled production Blood and fake USBDevice/Streams only. */
import {loadWebUSBPlanner,WebUSBSerialPort,requestWebUSBSerialPort} from '../web/webusb.mjs';
const check=(v,label)=>{if(!v)throw Error(label);};
const equal=(a,b,label)=>check(JSON.stringify(a)===JSON.stringify(b),label+': '+JSON.stringify(a)+' != '+JSON.stringify(b));
const capture=async fn=>{try{return {ok:await fn()};}catch(error){return {error};}};
const tick=()=>new Promise(r=>setTimeout(r,0));
async function waitFor(fn){for(let i=0;i<100;i++){if(fn())return;await tick();}throw Error('fake transfer timeout');}
function fake(interfaces,sequence=[],{vendorId=0x1a86,productId=0x7523}={}){
  const control=[],reads=[],writes=[],clears=[];let pending,consumed=0;
  const configuration={configurationValue:1,interfaces};
  const device={vendorId,productId,opened:false,configuration,
    async open(){control.push(['open']);this.opened=true;},
    async selectConfiguration(n){control.push(['configuration',n]);this.configuration=configuration;},
    async claimInterface(n){control.push(['claim',n]);},
    async selectAlternateInterface(n,a){control.push(['alternate',n,a]);},
    async releaseInterface(n){control.push(['release',n]);},
    async close(){control.push(['close']);this.opened=false;if(pending){pending({status:'ok',data:new DataView(new ArrayBuffer(0))});pending=undefined;}},
    async controlTransferOut(req){control.push(['control',req.request]);return {status:'ok',bytesWritten:0};},
    async transferIn(ep,n){
      reads.push([ep,n]);
      if(consumed<sequence.length){
        const [status,length]=sequence[consumed++];
        const backing=Uint8Array.from({length:length+2},(_,i)=>i===0||i===length+1?7:42);
        return {status,data:new DataView(backing.buffer,1,length)};
      }
      return new Promise(resolve=>{pending=resolve;});
    },
    async clearHalt(d,ep){clears.push([d,ep]);},
    async transferOut(ep,bytes){writes.push([ep,[...bytes]]);return {status:'ok',bytesWritten:bytes.length};}
  };
  return {device,control,reads,writes,clears,consumed:()=>consumed};
}
const nominal=()=>[{interfaceNumber:4,alternate:{alternateSetting:0},alternates:[{alternateSetting:0,interfaceClass:255,endpoints:[{type:'bulk',direction:'in',endpointNumber:2},{type:'bulk',direction:'out',endpointNumber:3}]}]}];
const observed=(planner,events)=>Object.freeze({
  ...planner,
  requestVendor(...a){events.push(['requestVendor',...a]);return planner.requestVendor(...a);},
  admitDevice(...a){events.push(['admitDevice',...a]);return planner.admitDevice(...a);},
  descriptorBounds(...a){events.push(['descriptorBounds',...a]);return planner.descriptorBounds(...a);},
  selectInterface(input){events.push(['selectInterface',[...input]]);return planner.selectInterface(input);},
  readLimit(...a){events.push(['readLimit',...a]);return planner.readLimit(...a);},
  readStep(...a){events.push(['readStep',...a]);return planner.readStep(...a);}
});
const newPort=(f,planner)=>new WebUSBSerialPort(f.device,planner,{wait:async()=>{}});
const absentCurrent=new Set(['skip-nonvendor-and-partial','max-ids']);
export async function runWebUSBPolicyHostCases(bytes,fixture){
  const planner=await loadWebUSBPlanner(bytes);let matched=0,deliberate=0,guards=0;
  check(typeof planner.admitDevice==='function'&&typeof planner.selectInterface==='function'&&typeof planner.readStep==='function','production Blood policy exports required');
  for(const record of fixture.descriptorCases){
    const f=fake(record.interfaces),events=[],port=newPort(f,observed(planner,events));
    const malformed=Boolean(record.divergence||absentCurrent.has(record.name));
    const result=await capture(()=>port.open());
    equal(events.filter(x=>x[0]==='admitDevice'),[['admitDevice',0x1a86,0x7523]],record.name+' Blood device policy');
    equal(events.filter(x=>x[0]==='selectInterface'),[['selectInterface',record.bytes]],record.name+' exact normalized descriptor bytes to Blood');
    if(malformed||!record.original){
      check(result.error,record.name+' invalid/no target must reject');
      equal(f.control,[['open'],['close']],record.name+' no claim/control on failure');
      check(!f.device.opened&&!port.readable&&!port.writable,record.name+' no live streams');
      await port.close();
      if(malformed)deliberate++;else matched++;
      continue;
    }
    check(!result.error,record.name+' open success '+result.error);
    const [iface,input,output]=record.original;
    const row=record.interfaces.find(i=>i.interfaceNumber===iface),alt=row.alternates.find(a=>a.interfaceClass===255&&a.endpoints.some(x=>x.type==='bulk'&&x.direction==='in')&&a.endpoints.some(x=>x.type==='bulk'&&x.direction==='out'));
    equal(f.control.filter(x=>x[0]==='claim'),[['claim',iface]],record.name+' original first interface');
    equal(f.control.filter(x=>x[0]==='alternate'),alt.alternateSetting!==row.alternate.alternateSetting?[['alternate',iface,alt.alternateSetting]]:[],record.name+' explicit alternate only as needed');
    await waitFor(()=>f.reads.length>0);
    equal(f.reads[0],[input,64],record.name+' original endpoint + Blood read limit');
    const writer=port.writable.getWriter();await writer.write(Uint8Array.of(6));writer.releaseLock();
    equal(f.writes,[[output,[6]]],record.name+' original output endpoint');
    await port.close();check(!f.device.opened,record.name+' closed');
    matched++;
  }
  for(const d of fixture.devices){
    const f=fake(nominal(),[],d),events=[],requested=[];
    const result=await capture(()=>requestWebUSBSerialPort({async requestDevice(opts){requested.push(opts);return f.device;}},observed(planner,events),{wait:async()=>{}}));
    equal(requested,d.requested,'actual original permission filter');
    equal(events.filter(x=>x[0]==='requestVendor'),[['requestVendor']],'Blood filter invoked once');
    equal(events.filter(x=>x[0]==='admitDevice'),[['admitDevice',d.vendorId,d.productId]],'Blood admission invoked once');
    const accepted=d.vendorId===0x1a86&&d.productId!==0x55d3;
    equal(Boolean(result.ok),accepted,'admission result');
    check(!f.device.opened,'no open during permission');
    if(d.vendorId!==0x1a86)deliberate++;else{equal(accepted,d.accepted,'original acceptance');matched++;}
  }
  for(const r of fixture.reads){
    const f=fake(nominal(),r.sequence),events=[],port=newPort(f,observed(planner,events));
    await port.open();const reader=port.readable.getReader();
    const result=await capture(()=>reader.read());
    const calls=events.filter(x=>x[0]==='readStep');
    if(r.divergence){
      check(result.error,r.name+' hardening rejects');
      const n=r.divergence==='bounded-retry'?101:1;
      const cleared=r.divergence==='bounded-retry'?r.sequence.slice(0,100).filter(x=>x[0]==='stall').length:0;
      equal(calls.length,n,r.name+' Blood terminal bound');
      equal(f.clears.length,cleared,r.name+' no excess clear effects');
      equal(f.consumed(),n,r.name+' no excess transfers');
      deliberate++;
    }else{
      check(result.ok&&!result.ok.done,r.name+' data delivered');
      equal([...result.ok.value],Array(r.original.length).fill(42),r.name+' exact DataView slice');
      equal(calls.length,r.original.consumed,r.name+' actual original observations');
      equal(f.clears.length,r.original.clears,r.name+' exact clears');
      matched++;
    }
    await reader.cancel().catch(()=>{});reader.releaseLock();await port.close();
    check(!f.device.opened,r.name+' closed');
  }
  // Host-specific admission/marshalling: malformed before any claim/control,
  // even if valid first target would otherwise be selected.
  for(const make of [
    ()=>[{...nominal()[0],interfaceNumber:256}],
    ()=>[{...nominal()[0],alternate:undefined}],
    ()=>[{...nominal()[0],alternates:[]}],
    ()=>[{...nominal()[0],alternates:[{...nominal()[0].alternates[0],endpoints:[{type:'bulk',direction:'in',endpointNumber:258}]}]}],
    ()=>[{...nominal()[0],alternates:[{...nominal()[0].alternates[0],endpoints:[{type:'mystery',direction:'in',endpointNumber:2}]}]}],
    ()=>[...nominal(),{...nominal()[0],alternate:{alternateSetting:1},alternates:[{...nominal()[0].alternates[0],alternateSetting:1}]}],
    ()=>[...nominal(),{interfaceNumber:7,alternate:{alternateSetting:0},alternates:[]}],
    ()=>[{...nominal()[0],alternates:[{...nominal()[0].alternates[0],endpoints:Array(31).fill({type:'bulk',direction:'in',endpointNumber:1})}]}],
    ()=>Array.from({length:257},(_,i)=>({...nominal()[0],interfaceNumber:i%256}))
  ]){
    const f=fake(make()),port=newPort(f,planner),result=await capture(()=>port.open());
    check(result.error,'malformed JS descriptor rejected');equal(f.control,[['open'],['close']],'no claim/control after malformed normalization');guards++;
  }
  {
    const f=fake(nominal());let port;
    const wrapped={...planner,selectInterface(bytes){const t=planner.selectInterface(bytes);void port.close();return t;}};
    port=newPort(f,wrapped);const result=await capture(()=>port.open());
    check(result.error,'close during pure selection fences claim');equal(f.control,[['open'],['close']],'no stale claim after planner close');guards++;
  }
  {
    const f=fake(nominal(),[['stall',0]]);let port,triggered=false;
    const wrapped={...planner,readStep(...args){const r=planner.readStep(...args);triggered=true;void port.close();return r;}};
    port=newPort(f,wrapped);const opened=await capture(()=>port.open());
    if(!opened.error&&port.readable){const reader=port.readable.getReader();await reader.read().catch(()=>{});reader.releaseLock();}
    await waitFor(()=>triggered);await port.close();
    equal(f.clears,[],'no stale clearHalt after planner closes');guards++;
  }
  {
    const f=fake(nominal());const events=[],port=newPort(f,observed(planner,events));
    await port.open();await waitFor(()=>f.reads.length>0);await port.close();
    equal(events.filter(x=>x[0]==='readStep'),[],'no Blood action on stale pending result after close');guards++;
  }
  {
    const f=fake(nominal());f.device.transferIn=async()=>({status:'ok',data:{byteLength:1,buffer:new ArrayBuffer(1),byteOffset:0}});
    const port=newPort(f,planner);await port.open();const reader=port.readable.getReader();const r=await capture(()=>reader.read());
    check(r.error,'spoofed DataView rejected');reader.releaseLock();await port.close();guards++;
  }
  {
    const interfaces=nominal();interfaces[Symbol.iterator]=()=>{throw Error('iterator must not define descriptor order');};
    const f=fake(interfaces),port=newPort(f,planner);await port.open();await port.close();
    equal(f.control.filter(x=>x[0]==='claim'),[['claim',4]],'indexed configuration order');guards++;
  }
  {
    let reads=0;const mutable=new Proxy(nominal(),{get(t,k,r){if(k==='length')return ++reads===1?1:2;return Reflect.get(t,k,r);}});
    const f=fake(mutable),port=newPort(f,planner),r=await capture(()=>port.open());
    check(r.error,'mutating descriptor group length rejected');equal(f.control,[['open'],['close']],'no claim on mutated group');guards++;
  }
  {
    const f=fake(nominal()),wrapped={...planner,descriptorBounds(){return {bytes:0xffffffff,rows:256,endpoints:30};}},port=newPort(f,wrapped),r=await capture(()=>port.open());
    check(r.error,'corrupt/bogus planner allocation bound rejected');equal(f.control,[['open'],['close']],'no claim on bogus bound');guards++;
  }
  {
    const source=Uint8Array.of(4,0,0,255,0);structuredClone(source,{transfer:[source.buffer]});
    const r=await capture(()=>planner.selectInterface(source));check(r.error,'detached normalized descriptor rejected');guards++;
  }
  {
    const f=fake(nominal());let port;
    const wrapped={...planner,selectInterface(b){const selected=planner.selectInterface(b);return {...selected,get interfaceNumber(){void port.close();return selected.interfaceNumber;}};}};
    port=newPort(f,wrapped);const r=await capture(()=>port.open());
    check(r.error,'stale target metadata getter cannot claim');equal(f.control,[['open'],['close']],'no claim after metadata close');guards++;
  }
  {
    class Spoofed extends DataView{get byteLength(){return 0;}get byteOffset(){return 0;}get buffer(){return Uint8Array.of(7).buffer;}}
    const f=fake(nominal());f.device.transferIn=async()=>({status:'ok',data:new Spoofed(Uint8Array.of(7,42,7).buffer,1,1)});
    const port=newPort(f,planner);await port.open();const reader=port.readable.getReader();const r=await reader.read();
    equal([...r.value],[42],'intrinsic DataView brand/offset/length used');await reader.cancel();reader.releaseLock();await port.close();guards++;
  }
  {
    let requests=0;const r=await capture(()=>requestWebUSBSerialPort({async requestDevice(){requests++;return fake(nominal()).device;}},planner,null));
    check(r.error&&requests===0,'invalid options rejected before permission');guards++;
  }
  const missing=await capture(()=>loadWebUSBPlanner(Uint8Array.of(0,97,115,109,1,0,0,0)));
  check(missing.error,'missing compiled policy exports never fall back to JS');guards++;
  return {matched,deliberate,guards};
}
export async function reproduceMembershipBypass(bytes){
  const planner=await loadWebUSBPlanner(bytes),f=fake([{...nominal()[0],alternate:{alternateSetting:99}}]),port=newPort(f,planner);
  const result=await capture(()=>port.open());await port.close();
  check(result.error,'missing current alternate must never be claimed');
  equal(f.control,[['open'],['close']],'invalid current no effects');
}

/** Adversarial bulk OUT snapshots, fake only. Each independent Node RED/GREEN
 * test also runs in the reusable real Chromium harness (except shared storage). */
export function outBoundaryChecks(planner){
  return [
    ['OUT oversized subclass cannot bypass actual bytes cap',async()=>{
      const f=fake(nominal()),port=newPort(f,planner);let effects=0;
      f.device.transferOut=async(_ep,bytes)=>{effects++;return {status:'ok',bytesWritten:Reflect.get(Object.getPrototypeOf(Uint8Array.prototype),'byteLength',bytes)};};
      class Oversized extends Uint8Array{get length(){return 1;}}
      await port.open();const writer=port.writable.getWriter();
      try{const r=await capture(()=>writer.write(new Oversized(131089)));check(r.error&&effects===0,'oversized actual input must fail before transferOut');}
      finally{writer.releaseLock();await port.close();}
    }],
    ['OUT reentrant length getter is not invoked before transfer',async()=>{
      const f=fake(nominal()),port=newPort(f,planner);let getters=0,staleEffects=0;
      f.device.transferOut=async()=>{if(getters)staleEffects++;return {status:'ok',bytesWritten:1};};
      class Reentrant extends Uint8Array{get length(){getters++;void port.close();return 1;}}
      await port.open();const writer=port.writable.getWriter();
      try{
        const r=await capture(()=>writer.write(new Reentrant([1])));
        check(!r.error&&getters===0&&staleEffects===0,'intrinsic snapshot must not invoke attacker getter or transfer after reentrant close');
      }finally{writer.releaseLock();await port.close();}
    }],
    ['OUT transfer uses owned snapshot across async mutation',async()=>{
      const f=fake(nominal()),port=newPort(f,planner);let entered,release,observed;
      const start=new Promise(r=>entered=r),barrier=new Promise(r=>release=r);
      f.device.transferOut=async(_ep,bytes)=>{entered();await barrier;observed=[...bytes];return {status:'ok',bytesWritten:bytes.length};};
      await port.open();const writer=port.writable.getWriter(),source=Uint8Array.of(1,2,3);
      try{const pending=writer.write(source);await start;source.fill(9);release();await pending;equal(observed,[1,2,3],'owned snapshot mutation isolation');}
      finally{release();writer.releaseLock();await port.close();}
    }],
    ['OUT detached storage rejected before effects',async()=>{
      const f=fake(nominal()),port=newPort(f,planner);let effects=0;f.device.transferOut=async()=>{effects++;return {status:'ok',bytesWritten:0};};
      await port.open();const writer=port.writable.getWriter(),source=Uint8Array.of(1);structuredClone(source,{transfer:[source.buffer]});
      try{const r=await capture(()=>writer.write(source));check(r.error&&effects===0,'detached storage must never reach transferOut');}
      finally{writer.releaseLock();await port.close();}
    }],
    ['OUT method getter close fences stale effect',async()=>{
      const f=fake(nominal()),port=newPort(f,planner);let effects=0;
      Object.defineProperty(f.device,'transferOut',{get(){void port.close();return async()=>{effects++;return {status:'ok',bytesWritten:1};};}});
      await port.open();const writer=port.writable.getWriter();
      try{const r=await capture(()=>writer.write(Uint8Array.of(1)));check(r.error&&effects===0,'epoch must guard after method lookup, before actual call');}
      finally{writer.releaseLock();await port.close();}
    }],
    ['OUT result getter close cannot publish stale success',async()=>{
      const f=fake(nominal()),port=newPort(f,planner);let effects=0;
      f.device.transferOut=async()=>{effects++;return {status:'ok',get bytesWritten(){void port.close();return 1;}};};
      await port.open();const writer=port.writable.getWriter();
      try{const r=await capture(()=>writer.write(Uint8Array.of(1)));check(r.error&&effects===1,'post-effect status observation cannot publish success after close');}
      finally{writer.releaseLock();await port.close();}
    }]
  ];
}
export async function sharedOutBoundary(planner){
  const f=fake(nominal()),port=newPort(f,planner);let effects=0;f.device.transferOut=async()=>{effects++;return {status:'ok',bytesWritten:1};};
  await port.open();const writer=port.writable.getWriter();
  try{const r=await capture(()=>writer.write(new Uint8Array(new SharedArrayBuffer(1))));check(r.error&&effects===0,'shared storage must never reach transferOut');}
  finally{writer.releaseLock();await port.close();}
}
