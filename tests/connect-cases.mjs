import {loadProtocol} from '../web/protocol.mjs';
import {loadResetPlanner} from '../web/reset.mjs';
import {connectRom,connectWebSerial,ConnectError} from '../web/connect.mjs';
import {openSelectedPort,SerialTimeoutError} from '../web/serial.mjs';
import {IdentityError,StaleRomSessionError} from '../web/rom.mjs';
function equal(a,b,which){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(which+': '+JSON.stringify(a)+' != '+JSON.stringify(b));}
function assert(condition,which){if(!condition)throw Error(which);}
async function capture(fn){try{return {ok:await fn()};}catch(error){return {error};}}
const b=value=>Uint8Array.from(value??[]);
function matchError(c,error){
 assert(error,c.id+' expected failure');
 switch(c.result.error){
  case 'UnexpectedChipIdError': assert(error instanceof IdentityError&&error.code===-12&&error.raw===0xffffffff,c.id);break;
  case 'UnexpectedChipMagicError': assert(error instanceof IdentityError&&error.code===-13&&error.raw===0x12345678,c.id);break;
  case 'ESPError': assert(error instanceof ConnectError&&error.code===-2,c.id);break;
  default: equal(error.message,c.result.message,c.id+' error');
 }
}
function synthetic(c,planner){
 const events=[];let index=0;
 const resetOptions=[['classic',50],['classic',550],['usb-jtag',0]].map(([mode,delay])=>({mode,delay,plan:planner.plan(mode,delay)}));
 async function factory(options){
  const {baudRate,...other}=options;
  events.push({op:'connect',baud:baudRate,options:other});
  if(c.openFailure)throw Error('synthetic open failure');
  let closed=false;
  return {
   generation:0,
   getInfo(){return {usbVendorId:c.vid,usbProductId:c.pid};},
   async resetPlan(actions){
    const found=resetOptions.find(x=>JSON.stringify(x.plan)===JSON.stringify(actions));
    assert(found,'actual Blood reset plan');
    events.push({op:'reset',kind:found.mode==='classic'?'classic':'usb',delay:found.mode==='classic'?found.delay:null});
    this.generation++;
    if(c.resetFailure)throw Error('synthetic reset failure');
   },
   async peek(){events.push({op:'peek'});return Uint8Array.from(c.boot??'',ch=>ch.charCodeAt(0));},
   async flush(){assert(!closed,'not closed');events.push({op:'flush'});},
   async write(data){assert(!closed,'not closed');events.push({op:'write',bytes:[...data]});},
   async read(timeout){
    assert(!closed,'not closed');events.push({op:'read',timeout});
    const p=c.packets[index++];
    if(p?.error){if(p.error==='TimeoutError'){const e=new SerialTimeoutError();e.message=p.message;throw e;}throw Error(p.message);}
    return b(p);
   },
   async drain(){events.push({op:'drain'});},
   async disconnect(){
    if(closed)return;closed=true;this.generation++;
    events.push({op:'disconnect'});if(c.disconnectFailure)throw Error('synthetic disconnect failure');
   }
  };
 }
 return {events,factory};
}
const originalTrace=c=>c.events.filter(e=>!['getVid','getPid','readLoop'].includes(e.op));
const opts=c=>({mode:c.mode,attempts:c.attempts,detecting:c.det??true,baudRate:115200,serialOptions:{bufferSize:4096}});
const tick=()=>new Promise(r=>setTimeout(r,0));

export async function runCases(wasm,baseline){
 const core=await loadProtocol(wasm),planner=await loadResetPlanner(wasm);
 let count=0;
 for(const c of baseline.cases){
  const f=synthetic(c,planner);
  if(c.method==='_connectAttempt'){
   const r=await capture(()=>connectRom(core,planner,f.factory,{...opts(c),attempts:1}));
   assert(r.error instanceof ConnectError&&r.error.code===-2,c.id+' connect exhaustion');
   const diagnostic=r.error.diagnostic;
   equal(diagnostic.kind,c.id==='wrong-boot'?1:c.id==='download-boot'?2:0,c.id+' diagnostic');
   if(diagnostic.kind)equal(diagnostic.token,c.id==='wrong-boot'?'0x13':'0x3',c.id+' token');
   else equal(r.error.cause.message,c.result.diagnostic,c.id+' original error');
   equal(f.events.slice(1,-1),originalTrace(c),c.id+' inner attempt trace');
   count++;continue;
  }
  const r=await capture(()=>connectRom(core,planner,f.factory,opts(c)));
  // Original unsafe modes/zero attempts performed I/O; guarded candidate rejects.
  if(c.id==='zero-attempts'||c.id==='no-reset-no-sync-observed'){
   assert(r.error instanceof ConnectError&&r.error.code===-1,c.id+' safe rejection');
   equal(f.events,[],c.id+' no I/O');count++;continue;
  }
  if(c.result.error){
   matchError(c,r.error);
   // Candidate retires any opened host on terminal failure. A failed open or
   // already-failed recovery close is not retried. Original left host open.
   const extra=c.openFailure||c.disconnectFailure?[]:[{op:'disconnect'}];
   equal(f.events,[...originalTrace(c),...extra],c.id+' effect trace + cleanup');
  }else{
   assert(r.ok,c.id+' expected successful connection: '+r.error);
   const secure=c.id.includes('by-magic')||c.id.startsWith('reconnect-')?null:c.result.secureDownloadMode;
   equal(r.ok.identity?.name??null,c.result.name,c.id+' identity');
   if(c.result.name)equal(r.ok.identity.secureDownloadMode,secure,c.id+' security evidence');
   equal(r.ok.stubDetected,c.result.stubDetected,c.id+' stub detection');
   equal(f.events,originalTrace(c),c.id+' exact effect trace');
   await r.ok.disconnect();const closed=await capture(()=>r.ok.readReg(0));
   assert(closed.error?.message.includes('connection closed'),'closed session rejected');
  }
  count++;
 }
 // Actual Streams host: original typed protocol failure and same-port
 // recovery use one explicit permission selection, two opens, two closes
 // including caller disconnect, and magic-only on second session.
 {
  let opens=0,closes=0,requests=0,controller;const commands=[];
  const c=baseline.cases.find(x=>x.id==='reconnect-after-status');
  const port={
    async open(){
      opens++;
      this.readable=new ReadableStream({start(ctrl){controller=ctrl;}});
      this.writable=new WritableStream({write(encoded){
        const packet=core.slipDecodeChunk(encoded,0).bytes,op=packet[1];commands.push([opens,op]);
        let responses;
        if(op===8)responses=c.packets.slice(0,8);
        else if(op===20)responses=[c.packets[8]];
        else if(op===10)responses=[c.packets.at(-1)];
        else throw Error('unexpected opcode '+op);
        for(const response of responses)controller.enqueue(core.slipEncode(Uint8Array.from(response)));
      }});
    },
    async close(){closes++;},async setSignals(){},
    getInfo(){return {usbVendorId:0x10c4,usbProductId:0xea60};}
  };
  const session=await connectWebSerial({async requestPort(){requests++;return port;}},core,planner,{mode:'no_reset',wait:async()=>{}});
  equal([requests,opens,closes],[1,2,1],'one permission and same port reopen');
  equal(commands,[[1,8],[1,20],[1,20],[2,8],[2,10]],'actual SLIP command progression');
  equal(session.identity.name,'ESP32','magic-only recovery identity');
  equal(session.identity.secureDownloadMode,null,'legacy secure state unknown');
  await session.disconnect();await session.disconnect();equal(closes,2,'close once per open');count++;
 }
 // Non-consuming snapshot and typed timeout of actual Streams host.
 {
  let input;const port={readable:new ReadableStream({start(x){input=x;}}),writable:new WritableStream(),async open(){},async close(){}};
  const transport=await openSelectedPort(port,core,{baudRate:115200});
  try{
    input.enqueue(Uint8Array.of(5,6,7));await tick();
    equal(await transport.peek(),Uint8Array.of(5,6,7),'peek');equal(await transport.peek(),Uint8Array.of(5,6,7),'peek again');
    equal(await transport.rawRead(1000),Uint8Array.of(5,6,7),'raw unchanged');
    const r=await capture(()=>transport.read(5));assert(r.error instanceof SerialTimeoutError,'typed read timeout');count++;
  }finally{await transport.disconnect();}
 }
 // Invalid mode/count before permission; abort after request permission but
 // before selection resolves prevents opening the granted port.
 {
  let requests=0,opens=0;
  const port={async open(){opens++;},async close(){}};
  const serial={async requestPort(){requests++;return port;}};
  for(const options of [{mode:'no_reset_no_sync'},{attempts:0},{attempts:65}]){
    const r=await capture(()=>connectWebSerial(serial,core,planner,options));assert(r.error instanceof ConnectError,'preflight rejection');
  }
  equal([requests,opens],[0,0],'no permission request for unsafe mode');
  const abort=new AbortController(),gate={};const pending=new Promise(resolve=>gate.resolve=resolve);
  const active=capture(()=>connectWebSerial({async requestPort(){requests++;return pending;}},core,planner,{signal:abort.signal}));
  await tick();abort.abort();gate.resolve(port);
  const r=await active;assert(r.error===abort.signal.reason,'cancel after permission before open');equal([requests,opens],[1,0],'no port open');count++;
 }
 // Abort during reset, before SYNC. Caller abort cannot become a retry.
 {
  const c=baseline.cases.find(x=>x.id==='default-known-id'),f=synthetic(c,planner),abort=new AbortController();
  const r=await capture(()=>connectRom(core,planner,async options=>{
    const t=await f.factory(options),original=t.resetPlan;
    t.resetPlan=async (...args)=>{await original.call(t,...args);abort.abort();throw abort.signal.reason;};
    return t;
  },{...opts(c),signal:abort.signal}));
  assert(r.error===abort.signal.reason,'abort preserved');
  equal(f.events.map(x=>x.op),['connect','reset','disconnect'],'abort cleanup no SYNC');count++;
 }
 // Recovery magic-only unsupported (ESP32-S2 secure inference). The
 // ID-first retry must not be reissued before the magic register request.
 {
  const base=baseline.cases.find(x=>x.id==='reconnect-after-status');
  const flags=Uint8Array.of(4,0,0,0,37,0,1,2,7,15,31,255);
  const s2=[1,20,14,0,0,0,0,0,...flags,0,0];
  const c={...base,packets:[...base.packets.slice(0,-1),[1,11,2,0,0,0,0,0,1,5],s2,s2]};
  const f=synthetic(c,planner),r=await connectRom(core,planner,f.factory,opts(c));
  equal(r.identity,{name:'ESP32-S2',method:'InferredS2',secureDownloadMode:true},'magic-only S2 inference');
  equal(f.events.filter(x=>x.op==='write').map(x=>x.bytes[1]),[8,20,20,8,10,20,20],'second open starts magic');
  await r.disconnect();count++;
 }
 // A generation change in the middle of SYNC is fatal, not an ordinary
 // timeout retry. The connection must retire and not publish stub state.
 {
  const c=baseline.cases.find(x=>x.id==='default-known-id'),f=synthetic(c,planner);
  const r=await capture(()=>connectRom(core,planner,async options=>{
    const t=await f.factory(options),read=t.read;
    t.read=async timeout=>{const data=await read.call(t,timeout);t.generation++;return data;};
    return t;
  },opts(c)));
  assert(r.error?.message.includes('connection changed'),'stale generation fails');
  equal(f.events.filter(x=>x.op==='write').length,1,'no stale retry');
  equal(f.events.at(-1).op,'disconnect','retired stale connection');count++;
 }
 // Regression: lifecycle changes after the eighth SYNC response, including
 // gaps between per-ROM transactions and final connection publication.
 for(const visits of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17]){
  const c=baseline.cases.find(x=>x.id==='detectChip-stub'),f=synthetic(c,planner);
  const r=await capture(()=>connectRom(core,planner,async options=>{
    const t=await f.factory(options),read=t.read;let i=0;
    t.read=async timeout=>{const data=await read.call(t,timeout);if(++i===8){let n=visits;function change(){if(--n<=0)t.generation++;else queueMicrotask(change);}queueMicrotask(change);}return data;};
    return t;
  },opts(c)));
  if(r.ok)await r.ok.disconnect();
  assert(r.error instanceof StaleRomSessionError,'connection-wide SYNC race visits '+visits+' must reject');
  equal(f.events.filter(x=>x.op==='disconnect').length,1,'stale SYNC race cleaned once');
  count++;
 }
 // Generation changes after command preflush must prevent the actual write.
 {
  const c=baseline.cases.find(x=>x.id==='default-known-id'),f=synthetic(c,planner);
  const r=await capture(()=>connectRom(core,planner,async options=>{
    const t=await f.factory(options),flush=t.flush;let n=0;
    t.flush=async (...args)=>{await flush.call(t,...args);if(++n===2)t.generation++;};return t;
  },opts(c)));
  assert(r.error instanceof StaleRomSessionError,'stale command preflush');
  equal(f.events.filter(x=>x.op==='write').length,0,'no write after stale preflush');count++;
 }
 // Generation changed during final pure step: before publication, not retry.
 {
  const c=baseline.cases.find(x=>x.id==='detectChip-stub'),f=synthetic(c,planner);let t;
  const wrapped={...core,connectStep(meta){const r=core.connectStep(meta);if(r.action===8)t.generation++;return r;}};
  const r=await capture(()=>connectRom(wrapped,planner,async options=>t=await f.factory(options),opts(c)));
  if(r.ok)await r.ok.disconnect();assert(r.error instanceof StaleRomSessionError,'stale final publication');count++;
 }
 // A deliberate reset accounts for exactly one generation advance, never
 // adopts an extra external transition or a host without generation tracking.
 {
  const c=baseline.cases.find(x=>x.id==='default-known-id'),f=synthetic(c,planner);
  const r=await capture(()=>connectRom(core,planner,async options=>{
    const t=await f.factory(options),reset=t.resetPlan;
    t.resetPlan=async (...args)=>{await reset.call(t,...args);t.generation++;};return t;
  },opts(c)));
  if(r.ok)await r.ok.disconnect();assert(r.error instanceof StaleRomSessionError,'extra reset generation');
  equal(f.events.filter(x=>x.op==='write').length,0,'no SYNC after extra generation');count++;
 }
 // A host lacking a valid epoch cannot prove a coherent connection.
 {
  const c=baseline.cases.find(x=>x.id==='default-known-id'),f=synthetic(c,planner);
  const r=await capture(()=>connectRom(core,planner,async options=>{
    const t=await f.factory(options);delete t.generation;return t;
  },opts(c)));
  assert(r.error instanceof StaleRomSessionError,'missing host generation');
  equal(f.events.map(x=>x.op),['connect','disconnect'],'untracked host retired before I/O');count++;
 }
 // The published facade remains bound to its proven epoch. A subsequent
 // external transition must not use a stale chip identity to issue commands.
 {
  const c=baseline.cases.find(x=>x.id==='detectChip-stub'),f=synthetic(c,planner);let t;
  const r=await connectRom(core,planner,async options=>t=await f.factory(options),opts(c));
  const writes=f.events.filter(x=>x.op==='write').length;t.generation++;
  const result=await capture(()=>r.readReg(0));assert(result.error instanceof StaleRomSessionError,'facade stale');
  equal(f.events.filter(x=>x.op==='write').length,writes,'no facade I/O on stale host');await r.disconnect();count++;
 }
 // An abort queued at the final identify response retains the caller reason.
 {
  const c=baseline.cases.find(x=>x.id==='detectChip-stub'),f=synthetic(c,planner),abort=new AbortController();
  const r=await capture(()=>connectRom(core,planner,async options=>{
    const t=await f.factory(options),read=t.read;let i=0;
    t.read=async (...args)=>{const data=await read.call(t,...args);if(++i===9)queueMicrotask(()=>abort.abort());return data;};return t;
  },{...opts(c),signal:abort.signal}));
  assert(r.error===abort.signal.reason,'abort at identity response preserved');
  equal(f.events.filter(x=>x.op==='disconnect').length,1,'abort cleanup once');count++;
 }
 // A cleanup error must not hide an unknown-chip failure.
 {
  const c={...baseline.cases.find(x=>x.id==='unknown-id-no-reconnect'),disconnectFailure:true},f=synthetic(c,planner);
  const r=await capture(()=>connectRom(core,planner,f.factory,opts(c)));
  assert(r.error instanceof AggregateError&&r.error.cause instanceof IdentityError,'both errors retained');
  equal(r.error.errors.length,2,'primary and cleanup error');count++;
 }
 return count;
}
