import {loadProtocol} from '../web/protocol.mjs';
import {createSession,SessionError} from '../web/session.mjs';
import {openWebSerial} from '../web/serial.mjs';
function equal(a,b,where) { if(JSON.stringify(a)!==JSON.stringify(b))throw Error(where+': '+JSON.stringify(a)+' != '+JSON.stringify(b)); }
export async function runCases(wasm,baseline) {
  const core=await loadProtocol(wasm);
  let count=0;
  for(const c of baseline.responses) {
    let reads=0,drains=0,events=[];
    const host={async flush(){events.push('flush');},async write(p){events.push([...p]);},
      async read(t){equal(t,123,'timeout');reads++;return Uint8Array.from(c.packets[reads-1]??[]);},
      async drain(){drains++;}};
    const session=createSession(core,host);
    let result;
    try { const r=await session.command(c.op??-1,Uint8Array.of(42),0,true,123);result={value:r.value,bytes:[...r.bytes]};equal(r.reads,c.reads,c.id+' reads'); }
    catch(e) {
      if(!(e instanceof SessionError))throw e;
      result=e.code===-3?{error:'UnsupportedCommandError',message:'unsupported command error'}:e.code===-7?{error:'ESPError',message:'invalid response'}:{error:e.code};
    }
    equal({result,reads,drains},{result:c.result,reads:c.reads,drains:c.drains},c.id);
    equal(events,c.op===null?[]:['flush',[0,c.op,1,0,0,0,0,0,42]],c.id+' request');
    count++;
  }
  for(const c of baseline.checks){
    let read=0;
    const session=createSession(core,{async flush(){},async write(){},async drain(){throw Error('unexpected drain');},async read(){read++;return Uint8Array.of(1,8,c.bytes.length,0,0,0,0,0,...c.bytes);}});
    let code=0;
    try {await session.checkCommand(8,new Uint8Array(),0,c.n,123);}
    catch(e){if(!(e instanceof SessionError))throw e;code=e.code;}
    equal(code,c.result.error?(c.result.message.includes('Only got')?-6:-5):0,c.id);
    equal(read,1,'check reads');count++;
  }
  let release,entered;
  const waiting=new Promise(r=>entered=r),block=new Promise(r=>release=r);
  const session=createSession(core,{async flush(){},async write(){},async drain(){},async read(){entered();await block;return Uint8Array.of(1,8,0,0,0,0,0,0);}});
  const ongoing=session.command(8);await waiting;
  let busy=false;try{await session.command(8);}catch(e){busy=e.message.includes('already active');}
  equal(busy,true,'overlap refused');release();await ongoing;count++;
  const ac=new AbortController();let writes=0;
  const canceled=createSession(core,{async flush(){ac.abort();},async write(){writes++;},async read(){throw Error('unexpected read');},async drain(){}});
  let aborted=false;try{await canceled.command(8,new Uint8Array(),0,true,123,ac.signal);}catch(e){aborted=e.name==='AbortError';}
  equal([aborted,writes],[true,0],'abort between effects');count++;
  const fault=new Error('synthetic link lost');
  const broken=createSession(core,{async flush(){},async write(){throw fault;},async read(){throw Error('unexpected read');},async drain(){}});
  let observed;try{await broken.command(8);}catch(e){observed=e;}
  equal(observed===fault,true,'transport error preserved');count++;
  const sent=[];
  const noWait=createSession(core,{async flush(){sent.push('flush');},async write(){sent.push('write');},async read(){throw Error('unexpected read');},async drain(){}});
  const r=await noWait.command(8,new Uint8Array(),0,false);
  equal([r.reads,...sent],[0,'flush','write'],'no wait');count++;
  const n=await noWait.command(-1,new Uint8Array(),0,false);
  equal([n.reads,...sent],[0,'flush','write'],'null no wait');count++;
  let limit=false;try{await noWait.command(8,new Uint8Array(65528),0,false);}catch(e){limit=e instanceof RangeError;}
  equal([limit,...sent],[true,'flush','write'],'preflight browser size before I/O');count++;
  // Full host boundary: real Streams API + simulated port, actual Blood
  // encoder/decoder and transition exports. No navigator.serial or hardware.
  let controller, writesOnPort=[], closes=0, requests=0, commandIndex=0;
  const port={
    readable:new ReadableStream({start(c){controller=c;}}),
    writable:new WritableStream({write(bytes){
      writesOnPort.push([...bytes]);commandIndex++;
      const response=commandIndex===2?Uint8Array.of(1,9,2,0,0,0,0,0,1,5):Uint8Array.of(1,8,2,0,192,0,0,0,0,0);
      const encoded=core.slipEncode(response);
      controller.enqueue(encoded.slice(0,5));controller.enqueue(encoded.slice(5));
      if(commandIndex===2)controller.enqueue(encoded);
    }}),
    async open(){},async close(){closes++;}
  };
  const serial=await openWebSerial({async requestPort(){requests++;return port;}},core,{baudRate:115200});
  try {
    const real=createSession(core,serial);
    // Stale same-op reply must not complete the next command; no intervening tick.
    controller.enqueue(core.slipEncode(Uint8Array.of(1,8,2,0,99,0,0,0,0,0)));
    const first=await real.command(8,Uint8Array.of(192),0,true,123);
    equal([first.value,[...first.bytes],first.reads],[192,[0,0],1],'stream end-to-end');
    equal(writesOnPort[0],[192,0,8,1,0,0,0,0,0,219,220,192],'encoded request');count++;
    let unsupported=0;
    try{await real.command(8);}catch(e){unsupported=e.code;}
    equal(unsupported,-3,'unsupported drains');
    const again=await real.command(8);
    equal([again.value,again.reads],[192,1],'drain then next request');
    equal(requests,1,'one explicit port');count++;
  } finally {await serial.disconnect();}
  equal([closes,port.readable.locked],[1,false],'serial lock release');count++;
  return count;
}
