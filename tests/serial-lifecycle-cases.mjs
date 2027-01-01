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
