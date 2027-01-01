import {loadProtocol} from '../web/protocol.mjs';
import {loadBaudPlanner,changeBaudOnHost} from '../web/baud.mjs';
import {createRomSession,StaleRomSessionError} from '../web/rom.mjs';
import {connectRom,connectWebSerial} from '../web/connect.mjs';
import {loadResetPlanner} from '../web/reset.mjs';
const assert=(x,label)=>{if(!x)throw Error(label);};
const equal=(a,b,label)=>assert(JSON.stringify(a)===JSON.stringify(b),label+': '+JSON.stringify(a)+' != '+JSON.stringify(b));
const capture=async fn=>{try{return {ok:await fn()};}catch(error){return {error};}};
const packet=(op,val,status=0)=>Uint8Array.of(1,op,2,0,val&255,val>>>8&255,val>>>16&255,val>>>24&255,status,0);
const chipName=(s)=>s==='esp8266'?'ESP8266':s==='esp32'?'ESP32':'ESP32-'+s.slice(5).toUpperCase();
function fake(c,core){
 const events=[];let op,addr,probes=0,flushes=0,expected=0,retired=false;
 const t={generation:0,baudRate:c.rom,
  getInfo(){return {usbVendorId:c.vid,usbProductId:c.pid};},
  async flush(){events.push({op:'flush'});if(c.flushError&&++flushes===3)throw Error('flush failure');},
  async write(bytes){events.push({op:'write',bytes:[...bytes]});op=bytes[1];addr=bytes.length>=12?new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(8,true):null;},
  async read(timeout){events.push({op:'read',timeout});if(op===15&&c.commandError)throw Error('command ACK lost');
   if(op===10&&addr===0x3ffffd14)return packet(op,c.otgValue??0);
   if(op===10&&probes++<(c.probeFailures??0))throw Error('probe missing');return packet(op,0x12345678,(op===15&&c.ackStatus||op===10&&c.probeStatus)?1:0);},
  async changeBaudrate(baud,options){events.push({op:'host',baud,options});this.generation++;if(c.hostError)throw Error('host switch failure');this.baudRate=baud;return c.reopened;},
  async drain(){events.push({op:'drain'});if(c.drainError)throw Error('drain failure');},
  async disconnect(){events.push({op:'disconnect'});this.generation++;retired=true;if(c.closeError)throw Error('close failed');}
 };
 const verifyEpoch=()=>{if(t.generation!==expected)throw new StaleRomSessionError();};
 const rom=createRomSession(core,t,verifyEpoch);let cleared=0;const wrapped={...rom,clearCache(){cleared++;rom.clearCache();}};
 const context={requested:c.requested,current:c.rom,romBaud:c.rom,stub:c.stub,secure:c.secure,chipName:chipName(c.chip),serialOptions:{bufferSize:4096},
  verifyEpoch,adoptEpoch(){if(t.generation!==expected+1)throw new StaleRomSessionError();expected++;},
  retire:()=>t.disconnect(),wait:async ms=>events.push({op:'wait',ms})};
 return {t,rom:wrapped,context,events,cleared:()=>cleared,retired:()=>retired};
}
export async function runBaudCases(wasm,baseline,connectBaseline){
 const core=await loadProtocol(wasm),planner=await loadBaudPlanner(wasm);let count=0;
 for(const c of baseline.cases){
  const f=fake(c,core),r=await changeBaudOnHost(core,planner,f.t,f.rom,f.context);
  const original=c.events.filter(x=>!['vid','pid'].includes(x.op));
  const trace=f.events.filter(x=>x.op!=='wait');
  const expected=original.filter(x=>!['connect','postConnect','runStub'].includes(x.op));
  const mutated=expected.some(e=>e.op==='write'&&e.bytes[1]===15);
  const recovery=c.hostError||c.probeFailures===2||c.commandError||c.drainError||c.flushError;
  if(recovery&&expected.at(-1).op!=='disconnect')expected.push({op:'disconnect'});
  equal(trace,expected,c.id+' exact trace projection');
  equal(r.status,recovery?'recovery-required':mutated?'verified':'skipped',c.id+' result');
  equal(r.effectiveBaud,recovery?null:mutated?c.requested:c.rom,c.id+' effective baud');
  equal(f.cleared(),mutated?1:0,c.id+' clear cache before mutation');
  equal(f.retired(),Boolean(recovery),c.id+' retired');
  if(mutated&&!c.commandError)equal(f.events.filter(e=>e.op==='wait').map(e=>e.ms),[50],c.id+' source settle delay');count++;
 }
 const base=baseline.cases.find(c=>c.id==='uart-rom');
 for(const patch of [{secure:null},{stub:null},{chip:'esp32p4',vid:0x303a,pid:0x9999},{requested:base.rom}]){
  const f=fake({...base,...patch},core),r=await changeBaudOnHost(core,planner,f.t,f.rom,f.context);
  equal(r.status,'skipped','explicit unsupported evidence');equal(f.events,[],'no I/O before eligibility');count++;
 }
 {const f=fake({...base,ackStatus:true},core),r=await changeBaudOnHost(core,planner,f.t,f.rom,f.context);equal(r.status,'recovery-required','malformed ACK');assert(!f.events.some(e=>e.op==='host'),'no host switch on bad ACK');count++;}
 {const f=fake(base,core),original=f.t.changeBaudrate;f.t.changeBaudrate=async(...a)=>{const v=await original.call(f.t,...a);f.t.generation++;return v;};const r=await capture(()=>changeBaudOnHost(core,planner,f.t,f.rom,f.context));assert(r.error instanceof StaleRomSessionError,'extra host generation fails');assert(f.retired(),'retired after stale');count++;}
 {const f=fake(base,core),abort=new AbortController();abort.abort();f.context.signal=abort.signal;const r=await capture(()=>changeBaudOnHost(core,planner,f.t,f.rom,f.context));assert(r.error===abort.signal.reason,'preflight abort preserved');equal(f.events,[],'preflight abort no I/O');count++;}
 {const f=fake(base,core),abort=new AbortController();f.context.signal=abort.signal;f.context.wait=async()=>abort.abort();const r=await capture(()=>changeBaudOnHost(core,planner,f.t,f.rom,f.context));assert(r.error===abort.signal.reason,'mutation abort preserved');assert(f.retired(),'abort retired');count++;}
 {const f=fake({...base,hostError:true,closeError:true},core),r=await capture(()=>changeBaudOnHost(core,planner,f.t,f.rom,f.context));assert(r.error instanceof AggregateError&&r.error.errors.length===2,'retire failure preserves cause');equal(f.events.filter(e=>e.op==='disconnect').length,1,'no second close');count++;}
 {const f=fake({...base,probeStatus:true},core),r=await changeBaudOnHost(core,planner,f.t,f.rom,f.context);equal(r.status,'recovery-required','failed register status is not verified');equal(f.events.filter(e=>e.op==='write'&&e.bytes[1]===10).length,2,'bounded failed status probes');count++;}
 {const f=fake(base,core),switchHost=f.t.changeBaudrate;f.t.changeBaudrate=async(...a)=>{const r=await switchHost.call(f.t,...a);f.t.baudRate=115200;return r;};const r=await changeBaudOnHost(core,planner,f.t,f.rom,f.context);equal(r.status,'recovery-required','reported host baud mismatch');assert(f.retired(),'wrong host baud retired');count++;}
 {const f=fake(base,core),drain=f.t.drain;f.t.drain=async()=>{await drain.call(f.t);f.t.generation++;};const r=await capture(()=>changeBaudOnHost(core,planner,f.t,f.rom,f.context));assert(r.error instanceof StaleRomSessionError,'stale after drain');assert(!f.events.some(e=>e.op==='write'&&e.bytes[1]===10),'no stale probe');count++;}
 {const f=fake(base,core),abort=new AbortController(),switchHost=f.t.changeBaudrate;f.context.signal=abort.signal;f.t.changeBaudrate=async(...a)=>{const r=await switchHost.call(f.t,...a);abort.abort();return r;};const r=await capture(()=>changeBaudOnHost(core,planner,f.t,f.rom,f.context));assert(r.error===abort.signal.reason,'abort during host transition preserved');assert(f.retired(),'host abort retired');count++;}
 // Real connection facade with original SYNC/identity packets, then actual
 // guarded command/host/probe progression; no automatic device selection.
 const reset=await loadResetPlanner(wasm),c=connectBaseline.cases.find(x=>x.id==='detectChip-stub');
 for(const fail of [false,true]){
  let host,op,readIndex=0,closes=0,securityReads=0,writes=[];
  const facade=await connectRom(core,reset,async()=>host={generation:0,baudRate:115200,
   getInfo(){return {usbVendorId:0x10c4,usbProductId:0xea60};},async resetPlan(){this.generation++;},async peek(){return new Uint8Array();},async flush(){},async drain(){},
   async write(bytes){op=bytes[1];writes.push(op);if(op===20)securityReads++;},
   async read(){if(readIndex<c.packets.length)return Uint8Array.from(c.packets[readIndex++]);if(op===20)return Uint8Array.from(c.packets.at(-1));if(fail&&op===10)throw Error('probe failure');return packet(op,0x12345678);},
   async changeBaudrate(baud){this.generation++;this.baudRate=baud;return false;},async disconnect(){closes++;this.generation++;}
  },{mode:'no_reset',baudPlanner:planner,wait:async()=>{}});
  equal(facade.effectiveBaud,115200,'initial verified baud');equal(facade.stubDetected,true,'stub observation');
  const gate={};const pending=new Promise(r=>gate.resolve=r);let inWait=false;
  const changing=facade.changeBaud(460800,{wait:async()=>{inWait=true;await pending;}});
  for(let i=0;i<100&&!inWait;i++)await Promise.resolve();assert(inWait,'wait action reached');
  equal(facade.effectiveBaud,null,'effective unreported while changing');
  const busy=await capture(()=>facade.readReg(0));assert(busy.error?.message.includes('operation already active'),'exclusive facade');gate.resolve();
  const result=await changing;equal(result.status,fail?'recovery-required':'verified','facade final outcome');equal(facade.effectiveBaud,fail?null:460800,'facade final baud');
  if(!fail){await facade.getSecurityInfo(true);equal(securityReads,2,'cache invalidated across baud');}else{const r=await capture(()=>facade.readReg(0));assert(r.error?.message.includes('connection closed'),'retired facade rejects read');}
  await facade.disconnect();await facade.disconnect();equal(closes,1,'facade close once');count++;
 }
 // Actual Web Serial lifecycle over fake Readable/WritableStreams. Both
 // nonstandard in-place switch and standard close/reopen retain selection.
 for(const inPlace of [true,false]){
  let requests=0,opens=[],closes=0,switches=[],commands=[];
  const port={
   getInfo(){return {usbVendorId:0x10c4,usbProductId:0xea60};},
   async open(options){opens.push(options.baudRate);let controller;
    this.readable=new ReadableStream({start(x){controller=x;}});
    this.writable=new WritableStream({write(encoded){
      const data=core.slipDecodeChunk(encoded,0).bytes,op=data[1];commands.push(op);
      const replies=op===8?c.packets.slice(0,8):op===20?[c.packets.at(-1)]:[packet(op,0x12345678)];
      for(const response of replies)controller.enqueue(core.slipEncode(Uint8Array.from(response)));
    }});
   },async close(){closes++;},async setSignals(){}
  };
  if(inPlace)port.setBaudRate=async baud=>switches.push(baud);
  const connection=await connectWebSerial({async requestPort(){requests++;return port;}},core,reset,{mode:'no_reset',baudPlanner:planner,wait:async()=>{}});
  const outcome=await connection.changeBaud(460800);equal(outcome.status,'verified','actual Streams baud');
  equal(outcome.reopened,!inPlace,'host reopening observation');equal(requests,1,'one explicit permission');
  equal(opens,inPlace?[115200]:[115200,460800],'same selected port open lifecycle');equal(switches,inPlace?[460800]:[],'in-place capability');
  equal(commands,[8,20,15,10],'actual SLIP opcode trace');equal(connection.effectiveBaud,460800,'actual Streams verified baud');
  await connection.disconnect();equal(closes,inPlace?1:2,'one close per open');count++;
 }
 {const f=fake(base,core);f.t.baudRate=9600;const r=await capture(()=>changeBaudOnHost(core,planner,f.t,f.rom,f.context));assert(r.error instanceof StaleRomSessionError,'direct host initial mismatch');equal(f.events,[],'direct mismatch no I/O');count++;}
 // Independent reviewer regressions: initial host speed is evidence, not a
 // copied caller option; late disconnect cannot publish successful transition.
 for(const mismatch of [false,true]){
  let op,readIndex=0,closes=0,writes=[],facade;
  const observed={...planner,step(meta){const result=planner.step(meta);if(!mismatch&&result.action===8)queueMicrotask(()=>{void facade.disconnect();});return result;}};
  const connected=await capture(()=>connectRom(core,reset,async()=>({generation:0,baudRate:mismatch?9600:115200,
   getInfo(){return {usbVendorId:0x10c4,usbProductId:0xea60};},async resetPlan(){this.generation++;},async peek(){return new Uint8Array();},async flush(){},async drain(){},
   async write(bytes){op=bytes[1];writes.push(op);},async read(){if(readIndex<c.packets.length)return Uint8Array.from(c.packets[readIndex++]);return packet(op,0x12345678);},
   async changeBaudrate(baud){this.generation++;this.baudRate=baud;return false;},async disconnect(){closes++;this.generation++;}
  }),{mode:'no_reset',baudPlanner:observed,wait:async()=>{}}));
  if(mismatch){if(connected.ok)await connected.ok.disconnect();assert(connected.error instanceof StaleRomSessionError,'mismatched initial host rate rejected');equal(writes,[],'no I/O for mismatched rate');equal(closes,1,'mismatched host retired');}
  else{assert(connected.ok,'connect before race');facade=connected.ok;const r=await capture(()=>facade.changeBaud(460800));assert(r.error instanceof StaleRomSessionError,'closed facade must reject late verified result');equal(facade.effectiveBaud,null,'closed baud unknown');await facade.disconnect();equal(closes,1,'late close once');}
  count++;
 }
 return count;
}
