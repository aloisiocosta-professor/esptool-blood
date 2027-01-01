import {loadProtocol} from '../web/protocol.mjs';
import {createSession,SessionError} from '../web/session.mjs';
import {createRomSession,IdentityError} from '../web/rom.mjs';
import {openWebSerial} from '../web/serial.mjs';
function equal(a,b,which){const x=JSON.stringify(a),y=JSON.stringify(b);if(x!==y)throw Error(which+': '+x+' != '+y);}
function assert(condition,which){if(!condition)throw Error(which);}
async function capture(fn){try{return {ok:await fn()};}catch(error){return {error};}}
function synthetic(c){
  const events=[];let reads=0;
  const failure=new Error('synthetic timeout');
  const failAt=Array.isArray(c.failAt)?c.failAt:c.failAt>=0?[c.failAt]:[];
  const transport={
    generation:0,
    async flush(){events.push({op:'flush'});},
    async write(data){events.push({op:'write',bytes:[...data]});},
    async read(timeout){events.push({op:'read',timeout});const i=reads++;if(failAt.includes(i))throw failure;return Uint8Array.from(c.packets[i]??[]);},
    async drain(){events.push({op:'drain'});}
  };
  return {events,transport,failure};
}
function compareError(c,error,f){
  assert(error,c.id+' expected error');
  if(c.result.error==='Error'){assert(error===f.failure,c.id+' transport error preserved');return;}
  if(c.result.error==='UnsupportedCommandError'){assert(error instanceof SessionError&&error.code===-3,c.id+' typed unsupported');return;}
  if(c.result.error==='UnexpectedChipIdError'){assert(error instanceof IdentityError&&error.code===-12&&error.raw===0xffffffff,c.id+' raw unknown ID');return;}
  if(c.result.error==='UnexpectedChipMagicError'){assert(error instanceof IdentityError&&error.code===-13&&error.raw===0x12345678,c.id+' raw unknown magic');return;}
  assert(error instanceof SessionError&&error.code===-6,c.id+' typed short status');
}
export async function runCases(wasm,{rom,security,identity}){
  const core=await loadProtocol(wasm);
  let checks=0;
  for(const c of rom.registers){
    const f=synthetic(c),r=await capture(()=>createRomSession(core,f.transport).readReg(c.address,c.timeout));
    if(c.result.error)compareError(c,r.error,f);else equal(r.ok,c.result.value,c.id);
    equal(f.events,c.events,c.id+' exact trace');checks++;
  }
  for(const c of rom.sync){
    const f=synthetic(c),r=await capture(()=>createRomSession(core,f.transport).sync());
    if(c.result.error)compareError(c,r.error,f);
    else equal(r.ok,{value:c.result.value,bytes:Uint8Array.from(c.result.bytes),stubDetected:c.stubDetected},c.id);
    equal(f.events,c.events,c.id+' exact trace');checks++;
  }
  for(const c of security.security){
    const f=synthetic(c),r=await capture(()=>createRomSession(core,f.transport).getSecurityInfo(false));
    if(c.result.error)compareError(c,r.error,f);else equal(r.ok,c.result.info,c.id);
    equal(f.events,c.events,c.id+' exact trace');checks++;
  }
  for(const c of identity.identity){
    const f=synthetic(c),r=await capture(()=>createRomSession(core,f.transport).identifyChip());
    if(c.result.error)compareError(c,r.error,f);
    else {
      // Two deliberate native-port differences already accepted: legacy
      // magic without security info is unknown, observed S2 flag preserved.
      const secure=['legacy-magic','legacy-negative-magic'].includes(c.id)?null:c.id==='s2-magic-secure'?true:c.result.secureDownloadMode;
      const method=c.id.startsWith('known-id-')?'ById':c.id.includes('inference')?'InferredS2':'ByMagic';
      equal(r.ok,{name:c.result.name,method,secureDownloadMode:secure},c.id);
    }
    equal(f.events,c.events,c.id+' exact trace');checks++;
  }
  for(const c of identity.cache){
    const f=synthetic(c),loader=createRomSession(core,f.transport),result=[];
    for(let i=0;i<c.useCache.length;i++){
      if(i===c.clearAt)loader.clearCache();
      const r=await capture(()=>loader.getSecurityInfo(c.useCache[i]));
      if(r.error){assert(r.error===f.failure,c.id+' exact failure object');result.push({error:'Error',message:r.error.message});}
      else result.push({chipId:r.ok.chipId,flags:r.ok.flags});
    }
    equal(result,c.results,c.id);equal(f.events,c.events,c.id+' exact trace');checks++;
  }
  // Generation invalidates a successful cached result on reset/disconnect.
  {
    const f=synthetic(identity.cache.find(c=>c.id==='hit-refresh')),loader=createRomSession(core,f.transport);
    equal((await loader.getSecurityInfo()).chipId,9,'first');
    f.transport.generation++;
    equal((await loader.getSecurityInfo()).chipId,13,'new generation');
    equal(f.events.length,6,'cache cleared on generation');checks++;
  }
  // Concurrency at the transport boundary across command transaction.
  {
    const f=synthetic(rom.sync[0]),loader=createRomSession(core,f.transport);
    let go;const gate=new Promise(resolve=>go=resolve);let entered;const waiting=new Promise(resolve=>entered=resolve);
    const oldRead=f.transport.read;f.transport.read=async t=>{entered();await gate;return oldRead(t);};
    const active=loader.sync();await waiting;
    const overlap=await capture(()=>createSession(core,f.transport).command(8));
    assert(overlap.error?.message.includes('already active'),'transport transaction lock');
    let cleared=false;try{loader.clearCache();}catch{cleared=true;}assert(cleared,'clear during operation rejected');
    go();await active;checks++;
  }
  // Explicit cancellation shall not trigger GET_SECURITY_INFO fallback.
  {
    const c=security.security[0],f=synthetic(c),controller=new AbortController();
    f.transport.read=async timeout=>{f.events.push({op:'read',timeout});controller.abort();throw controller.signal.reason;};
    const r=await capture(()=>createRomSession(core,f.transport).getSecurityInfo(false,controller.signal));
    assert(r.error===controller.signal.reason,'abort identity');equal(f.events.length,3,'abort no retry');checks++;
  }
  // A transport generation change during I/O cannot cache a stale response.
  {
    const f=synthetic(identity.cache.find(c=>c.id==='hit-refresh')),loader=createRomSession(core,f.transport);
    const read=f.transport.read;let first=true;f.transport.read=async t=>{const x=await read(t);if(first){first=false;f.transport.generation++;}return x;};
    const r=await capture(()=>loader.getSecurityInfo());
    assert(r.error?.message.includes('connection changed'),'mid-operation generation rejected');
    equal((await loader.getSecurityInfo()).chipId,13,'next generation fresh');checks++;
  }
  // Full real Readable/WritableStream test, no browser navigator or hardware.
  {
    let controller;const events=[];const c=rom.sync[0];
    const port={
      readable:new ReadableStream({start(x){controller=x;}}),
      writable:new WritableStream({write(encoded){
        events.push([...encoded]);for(const packet of c.packets)controller.enqueue(core.slipEncode(Uint8Array.from(packet)));
      }}),
      async open(){},async close(){}
    };
    const transport=await openWebSerial({requestPort:async()=>port},core,{baudRate:115200});
    try{
      const result=await createRomSession(core,transport).sync();
      equal(result,{value:c.result.value,bytes:Uint8Array.from(c.result.bytes),stubDetected:true},'WebSerial sync final');
      equal(events,[Array.from(core.slipEncode(Uint8Array.from(c.events.find(x=>x.op==='write').bytes)))],'one SYNC request');checks++;
    }finally{await transport.disconnect();}
  }
  // A matching READ_ONLY path uses the same classifier/read budget. A
  // nonmatching frame during the second SYNC read must not count as a reply.
  {
    const c=rom.sync[0],packets=[c.packets[0],[1,9,0,0,77,0,0,0],...c.packets.slice(1)],f=synthetic({...c,packets});
    const r=await createRomSession(core,f.transport).sync();
    equal(r.value,0,'matched opcode read-only');equal(r.stubDetected,true,'wrong-op discarded');
    equal(f.events.filter(x=>x.op==='write').length,1,'no resend');equal(f.events.filter(x=>x.op==='read').length,9,'9 wire reads for 8 valid replies');checks++;
  }
  // Failed SYNC must not publish stub detection, release lock and allow a fresh command.
  {
    const c=rom.sync.find(x=>x.id==='last-read-error');
    const f=synthetic({...c,packets:[...c.packets,...rom.sync[0].packets]});
    const loader=createRomSession(core,f.transport),r=await capture(()=>loader.sync());
    assert(r.error===f.failure&&!('ok' in r),'incomplete sync result suppressed');
    const retry=await loader.sync();equal(retry.stubDetected,true,'fresh SYNC after failure');checks++;
  }
  // Transaction methods expire on callback return.
  {
    const f=synthetic(rom.registers[0]);let stale;
    const s=createSession(core,f.transport);
    await s.transaction(async tx=>{stale=tx;});
    const r=await capture(()=>stale.readPacket(8));
    assert(r.error?.message.includes('transaction unavailable'),'stale transaction denied');equal(f.events,[],'no stale I/O');checks++;
  }
  // Malformed ABI states fail without reading/writing anything.
  {
    const meta=new Uint8Array(21);meta[0]=1;meta[1]=7;
    equal(core.romAsyncStep(meta,new Uint8Array(),new Uint8Array()).status,-7,'invalid state');
    checks++;
  }
  return checks;
}
