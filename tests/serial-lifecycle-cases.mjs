import {loadProtocol} from '../web/protocol.mjs';
import {openWebSerial} from '../web/serial.mjs';
import {loadResetPlanner} from '../web/reset.mjs';
function comparable(v){if(Array.isArray(v))return v.map(comparable);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,comparable(v[k])]));return v;}
function eq(a,b,what){if(JSON.stringify(comparable(a))!==JSON.stringify(comparable(b)))throw Error(what+': '+JSON.stringify(a)+' != '+JSON.stringify(b))}
async function rejects(fn,pattern){let e;try{await fn()}catch(x){e=x}if(!e||!pattern.test(e.message))throw Error('expected rejection '+pattern+', got '+e)}
function fake(inPlace=false){
  let controller,requests=0,failOpen=false;const events=[];
  const port={readable:null,writable:null,
    async open(options){events.push(['open',JSON.parse(JSON.stringify(options))]);if(failOpen)throw Error('synthetic reopen failure');port.readable=new ReadableStream({start(c){controller=c;}});port.writable=new WritableStream({write(bytes){events.push(['write',[...bytes]])}});},
    async close(){if(port.readable?.locked||port.writable?.locked)throw Error('locked');events.push(['close']);port.readable=null;port.writable=null;},
    async setSignals(signals){events.push(['signals',JSON.parse(JSON.stringify(signals))]);},
  };
  if(inPlace)port.setBaudRate=async baud=>events.push(['baud',baud]);
  return {port,serial:{async requestPort(){requests++;return port}},events,send(bytes){controller.enqueue(Uint8Array.from(bytes))},end(){controller.close()},fail(){failOpen=true},get requests(){return requests}};
}
export async function runLifecycleCases(bytes,baseline){
  const core=await loadProtocol(bytes),planner=await loadResetPlanner(bytes);
  let count=0;
  for(const c of baseline.cases){
    const f=fake(c.inPlace);
    if(c.name==='signals'){
      const h=await openWebSerial(f.serial,core,{baudRate:115200});try{await h.setSignals(true,false,true);await h.setSignals(undefined,true);await h.setRTS(false);}finally{await h.disconnect()}
    }else if(c.name==='raw'){
      const h=await openWebSerial(f.serial,core,{baudRate:115200});try{f.send([1,192,219,2]);eq([[...await h.rawRead(1000)]],c.received,c.name)}finally{await h.disconnect()}
    }else{
      const opts={dataBits:8,stopBits:1,parity:'none',flowControl:c.flow,bufferSize:4096};
      const h=await openWebSerial(f.serial,core,{baudRate:115200,...opts});try{
        const before=h.generation;
        await h.setDTR(true);if(c.explicitRts)await h.setRTS(false);
        if(h.generation<=before)throw Error('generation did not change');
        eq(await h.changeBaudrate(460800,undefined,c.restore),c.reopened,c.name+' reopened');
        eq(h.baudRate,460800,c.name+' baud');
      }finally{await h.disconnect();await h.disconnect()}
    }
    eq(f.requests,1,c.name+' explicit permission');eq(f.events,c.events,c.name+' trace');count++;
  }
  for(const c of baseline.resets){
    const request={classic:['classic',50,''],'usb-jtag':['usb-jtag',0,''],hard:['hard',0,''],'hard-otg':['hard-otg',0,''],custom:['custom',0,'D1|R0|W123|D0']}[c.name];
    const plan=planner.plan(...request);
    eq(plan,c.events,c.name+' exact reset trace');count++;
  }
  const f=fake(),h=await openWebSerial(f.serial,core,{baudRate:115200});
  try{
    const ac=new AbortController(), pending=h.rawRead(1000,ac.signal);
    await rejects(()=>h.changeBaudrate(460800),/active/);await rejects(()=>h.read(1000),/active/);
    const stopped=rejects(()=>pending,/abort/);ac.abort();await stopped;
    await rejects(()=>h.rawRead(4),/timeout/);
    f.send([1,192,219]);eq([...await h.rawRead(1000)],[1,192,219],'raw bytes');
    await rejects(()=>h.changeBaudrate(0),/baud/);
    eq(h.baudRate,115200,'invalid baud has no effect');
    await h.changeBaudrate(230400);
    f.send([192,8,192]);eq([...await h.read(1000)],[8],'frame after reopen');
    await h.write(Uint8Array.of(192));eq(f.events.at(-1),['write',[192,219,220,192]],'write after reopen');
  }finally{await h.disconnect()}
  count++;
  const g=fake(),j=await openWebSerial(g.serial,core,{baudRate:9600});
  g.fail();await rejects(()=>j.changeBaudrate(230400),/synthetic reopen failure/);await rejects(()=>j.rawRead(10),/disconnect/);await j.disconnect();eq(g.requests,1,'failed reopen not reselected');count++;
  for(const invalid of ['','D2','W0','W1junk','W60001','D1|','|D1','W9999999999999999999']){try{planner.plan('custom',0,invalid);throw Error('accepted invalid custom')}catch(e){if(e.message==='accepted invalid custom')throw e}}
  count++;
  const q=fake(),r=await openWebSerial(q.serial,core,{baudRate:115200});
  try{
    await r.resetPlan(planner.plan('classic',50),{wait:async ms=>q.events.push(['wait',ms])});
    eq(q.events.slice(1),[['signals',{dataTerminalReady:false,requestToSend:true}],['wait',100],['signals',{dataTerminalReady:true,requestToSend:false}],['wait',50],['signals',{dataTerminalReady:false,requestToSend:false}]],'execute pure plan');
    const before=q.events.length;
    await rejects(()=>r.resetPlan([['dtr',true],['bogus',0]]),/invalid reset action/);eq(q.events.length,before,'preflight entire reset');
    const ac=new AbortController();ac.abort();await rejects(()=>r.resetPlan(planner.plan('hard'),{signal:ac.signal}),/abort/i);
    eq(q.events.length,before,'pre-abort has no effects');
  }finally{await r.disconnect()}
  count++;
  const z=fake(),u=await openWebSerial(z.serial,core,{baudRate:9600});
  let waiting;
  const entered=new Promise(resolve=>{waiting=resolve;});
  const reset=u.resetPlan(planner.plan('custom',0,'D1|W60000|D0'),{wait:(_ms,signal)=>{waiting();return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));}});
  await entered;await rejects(()=>u.read(1000),/busy/);
  const canceled=rejects(()=>reset,/disconnect/);await u.disconnect();await canceled;
  eq(z.events.slice(1),[['signals',{dataTerminalReady:true}],['close']],'disconnect aborts plan before next signal');
  count++;
  return count;
}

// Review-derived regression tests, each independently executable for RED.
export async function runReviewCases(bytes){
  const core=await loadProtocol(bytes);
  const cases=[
    ['sparse reset preflight',async()=>{
      const f=fake(),h=await openWebSerial(f.serial,core,{baudRate:9600});
      try{const before=f.events.length;let error;try{await h.resetPlan([['dtr',true], ,['dtr',false]])}catch(e){error=e}eq(f.events.slice(before),[],'sparse reset had no effects');if(!error||!/invalid reset action/.test(error.message))throw Error('invalid reset did not reject during preflight');}finally{await h.disconnect();}
    }],
    ['disconnect during baud restore',async()=>{
      const f=fake(),h=await openWebSerial(f.serial,core,{baudRate:9600});
      await h.setDTR(true);await h.setRTS(false);
      let notify,release;const entered=new Promise(resolve=>{notify=resolve}),barrier=new Promise(resolve=>{release=resolve});
      const original=f.port.setSignals;
      f.port.setSignals=async signals=>{await original(signals);if(Object.hasOwn(signals,'requestToSend')){notify();await barrier;}};
      const pending=rejects(()=>h.changeBaudrate(230400),/disconnect/);await entered;
      const before=f.events.length,closed=h.disconnect();release();await Promise.all([pending,closed]);
      eq(f.events.slice(before),[['close']],'no new control effects after disconnect');
    }],
    ['disconnect during RTS workaround',async()=>{
      const f=fake(),h=await openWebSerial(f.serial,core,{baudRate:9600});
      await h.setDTR(true);
      let notify,release;const entered=new Promise(resolve=>{notify=resolve}),barrier=new Promise(resolve=>{release=resolve});
      const original=f.port.setSignals;
      f.port.setSignals=async signals=>{await original(signals);if(Object.hasOwn(signals,'requestToSend')){notify();await barrier;}};
      const pending=h.setRTS(true).then(()=>undefined,e=>e);await entered;
      const before=f.events.length,closed=h.disconnect();release();const [error]=await Promise.all([pending,closed]);
      eq(f.events.slice(before),[['close']],'no workaround DTR after disconnect');if(!error||!/disconnect/.test(error.message))throw Error('RTS did not reject on disconnect');
    }],
  ];
  let count=0;const failures=[];
  for(const [name,run] of cases){
    try{await run();count++;console.log('PASS:',name);}
    catch(e){failures.push(name+': '+e.message);console.error('RED:',name,e.message);}
  }
  if(failures.length)throw Error(failures.join('; '));
  return count;
}

// Check queued exclusive work is not dispatched after synchronous disconnect request.
export async function runDispatchCases(bytes){
  const core=await loadProtocol(bytes);
  const ops=[
    ['DTR',h=>h.setDTR(true)],
    ['RTS',h=>h.setRTS(true)],
    ['combined',h=>h.setSignals(true,false,true)],
    ['baud capability',h=>h.changeBaudrate(230400)],
    ['reset',h=>h.resetPlan([['dtr',true]])],
  ];
  let count=0;const failures=[];
  for(const [name,invoke] of ops){
    const f=fake(true),h=await openWebSerial(f.serial,core,{baudRate:9600});
    const pending=invoke(h).then(()=>undefined,e=>e);
    const before=f.events.length,close=h.disconnect();
    try{
      const [error]=await Promise.all([pending,close]);
      eq(f.events.slice(before),[['close']],'no queued '+name+' dispatch after disconnect');
      if(!error||!/disconnect/.test(error.message))throw Error('queued '+name+' did not reject');
      count++;console.log('PASS: queued',name);
    }catch(e){failures.push(name+': '+e.message);console.error('RED: queued',name,e.message);}
  }
  if(failures.length)throw Error(failures.join('; '));
  return count;
}

// A caller can abort an explicit reset without disconnecting the transport.
export async function runAbortCase(bytes){
  const core=await loadProtocol(bytes),f=fake(),h=await openWebSerial(f.serial,core,{baudRate:9600});
  try{
    await h.setDTR(true);
    let notify,release;const entered=new Promise(resolve=>{notify=resolve}),barrier=new Promise(resolve=>{release=resolve});
    const original=f.port.setSignals;
    f.port.setSignals=async signals=>{await original(signals);if(Object.hasOwn(signals,'requestToSend')){notify();await barrier;}};
    const ac=new AbortController(),pending=h.resetPlan([['rts',true],['dtr',false]],{signal:ac.signal}).then(()=>undefined,e=>e);
    await entered;const before=f.events.length;ac.abort();release();const error=await pending;
    eq(f.events.slice(before),[],'no new DTR after reset abort');
    if(!error||error.name!=='AbortError')throw Error('reset did not reject on abort');
    console.log('PASS: reset abort while RTS pending');return 1;
  }finally{await h.disconnect();}
}
