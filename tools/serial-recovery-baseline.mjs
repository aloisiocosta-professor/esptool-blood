/** Pinned upstream Transport against fake serial streams; no browser hardware. */
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const source=resolve(process.argv[2]??'../upstream');
const {Transport}=await import(pathToFileURL(resolve(source,'lib/webserial.js')));
const cases=[];
function fixture(name){
  const trace=[],port={readable:null,writable:null},host=new Transport(port,false);
  let slot;
  function stream(label){
    let controller;
    const s=new ReadableStream({start(c){controller=c;},cancel(){trace.push(['cancel',label]);}});
    const get=s.getReader.bind(s);
    s.getReader=()=>{trace.push(['acquire',label]);const reader=get();const release=reader.releaseLock.bind(reader);reader.releaseLock=()=>{trace.push(['release',label]);return release();};return reader;};
    slot={s,controller,label};port.readable=s;return slot;
  }
  host.trace=message=>trace.push(['trace',message]);
  host.setDeviceLostCallback(()=>trace.push(['device-lost']));
  port.open=async()=>{port.writable=new WritableStream();stream('first');trace.push(['open']);};
  port.close=async()=>{trace.push(['close',port.readable?.locked??false,port.writable?.locked??false]);port.readable=null;port.writable=null;};
  return {name,trace,host,port,stream,get slot(){return slot;}};
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await sleep(1);}throw Error('fixture timed out');}
async function result(p){try{return {value:[...await p]};}catch(e){return {name:e.name,message:e.message};}}
for(const name of ['BufferOverrunError','FramingError','BreakError','ParityError','NetworkError','SecurityError']){
  const f=fixture(name);await f.host.connect();
  const loop=f.host.readLoop(),first=f.slot;
  first.controller.enqueue(Uint8Array.of(0xc0,1));
  await until(()=>f.host.inWaiting()===2);
  const next=f.stream('replacement');
  first.controller.error(new DOMException('synthetic transient',name));
  const recoverable=['BufferOverrunError','FramingError','BreakError','ParityError'].includes(name);
  if(recoverable){await until(()=>next.s.locked);next.controller.enqueue(Uint8Array.of(2,0xc0));}
  else await loop;
  const read=await result(f.host.read(20));
  await f.host.disconnect();await loop;
  cases.push({name,read,trace:f.trace});
}
{
 const f=fixture('clean-end');await f.host.connect();const loop=f.host.readLoop(),first=f.slot;
 const next=f.stream('replacement');first.controller.close();await until(()=>next.s.locked);
 next.controller.enqueue(Uint8Array.of(0xc0,9,0xc0));
 const read=await result(f.host.read(50));await f.host.disconnect();await loop;
 cases.push({name:f.name,read,trace:f.trace});
}
{
 const f=fixture('timeout');await f.host.connect();const loop=f.host.readLoop();
 const read=await result(f.host.read(5));
 f.slot.controller.enqueue(Uint8Array.of(0xc0,9,0xc0));
 const readAgain=await result(f.host.read(50));await f.host.disconnect();await loop;
 cases.push({name:f.name,read,readAgain,trace:f.trace});
}
{
 const f=fixture('pending-disconnect');await f.host.connect();const loop=f.host.readLoop();
 const readPromise=result(f.host.read(1000));await f.host.disconnect();await loop;
 cases.push({name:f.name,read:await readPromise,trace:f.trace});
}
{
 const f=fixture('raw-network-error');await f.host.connect();const first=f.slot,received=[];
 const raw=f.host.rawRead(bytes=>received.push([...bytes]),()=>false);
 first.controller.enqueue(Uint8Array.of(9));await until(()=>received.length===1);
 first.controller.error(new DOMException('device has been lost','NetworkError'));await raw;
 await f.host.disconnect();cases.push({name:f.name,received,trace:f.trace});
}
console.log(JSON.stringify({upstream:'a7d2f6ff48eafa1a51b13986d9ea4a975e565912',scope:'actual upstream Transport with synthetic streams only',cases},null,2));
