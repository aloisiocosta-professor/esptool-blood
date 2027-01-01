import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadStreamPump} from '../web/read-stream-recovery.mjs';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await wait(1);}throw Error('fixture timed out');}
function fixture(){
 const trace=[],port={readable:null};let current;
 function replace(name){
   let controller;
   const stream=new ReadableStream({start(c){controller=c;},cancel(){trace.push(['cancel',name]);}});
   const get=stream.getReader.bind(stream);
   stream.getReader=()=>{trace.push(['acquire',name]);const r=get();const release=r.releaseLock.bind(r);r.releaseLock=()=>{trace.push(['release',name]);release();};return r;};
   current={stream,controller};port.readable=stream;return current;
 }
 replace('first');
 const callbacks={onChunk:value=>trace.push(['chunk',...value]),onDiscontinuity:reason=>trace.push(['gap',reason.name]),onEnd:error=>trace.push(['end',error?.name??null])};
 return {port,replace,trace,callbacks,get current(){return current;}};
}
for(const name of ['BufferOverrunError','FramingError','BreakError','ParityError'])test(name+' releases old lock, signals gap, reads replacement',async()=>{
 const f=fixture(),first=f.current,pump=createReadStreamPump(f.port,f.callbacks);
 first.controller.enqueue(Uint8Array.of(1));await until(()=>f.trace.some(e=>e[0]==='chunk'));
 const next=f.replace('next');first.controller.error(new DOMException('synthetic',name));
 await until(()=>next.stream.locked);next.controller.enqueue(Uint8Array.of(2));await until(()=>f.trace.some(e=>e[1]===2));
 await pump.stop();
 assert.deepEqual(f.trace,[['acquire','first'],['chunk',1],['release','first'],['gap',name],['acquire','next'],['chunk',2],['cancel','next'],['release','next'],['end',null]]);
});
test('fatal errors release lock and do not acquire replacement',async()=>{
 const f=fixture(),first=f.current,pump=createReadStreamPump(f.port,f.callbacks);
 f.replace('next');first.controller.error(new DOMException('lost','NetworkError'));
 await pump.done;assert.deepEqual(f.trace,[['acquire','first'],['release','first'],['end','NetworkError']]);
});
test('clean EOF recovers only on a distinct stream',async()=>{
 const f=fixture(),first=f.current,pump=createReadStreamPump(f.port,f.callbacks);
 const next=f.replace('next');first.controller.close();await until(()=>next.stream.locked);
 await pump.stop();assert.deepEqual(f.trace,[['acquire','first'],['release','first'],['gap','SerialStreamEnded'],['acquire','next'],['cancel','next'],['release','next'],['end',null]]);
});
test('EOF with no replacement terminates without reacquiring same stream',async()=>{
 const f=fixture(),pump=createReadStreamPump(f.port,f.callbacks);
 f.current.controller.close();await pump.done;
 assert.deepEqual(f.trace,[['acquire','first'],['release','first'],['end',null]]);
});
test('recoverable error without replacement is terminal',async()=>{
 const f=fixture(),pump=createReadStreamPump(f.port,f.callbacks);
 f.current.controller.error(new DOMException('synthetic','BreakError'));await pump.done;
 assert.deepEqual(f.trace,[['acquire','first'],['release','first'],['end','BreakError']]);
});
test('stop cancels pending read exactly once and releases lock',async()=>{
 const f=fixture(),pump=createReadStreamPump(f.port,f.callbacks);
 await Promise.all([pump.stop(),pump.stop()]);assert.equal(f.current.stream.locked,false);
 assert.deepEqual(f.trace,[['acquire','first'],['cancel','first'],['release','first'],['end',null]]);
});
test('stop during gap callback prevents any replacement acquisition',async()=>{
 const f=fixture(),first=f.current;
 let pump;const callbacks={...f.callbacks,onDiscontinuity(reason){f.callbacks.onDiscontinuity(reason);pump.stop();}};
 pump=createReadStreamPump(f.port,callbacks);
 const next=f.replace('next');first.controller.error(new DOMException('synthetic','ParityError'));
 await pump.done;assert.equal(next.stream.locked,false);assert.deepEqual(f.trace,[['acquire','first'],['release','first'],['gap','ParityError'],['end',null]]);
});
test('non-read callback errors are terminal even if named recoverable',async()=>{
 const f=fixture(),pump=createReadStreamPump(f.port,{...f.callbacks,onChunk(){throw new DOMException('callback','ParityError');}});
 f.current.controller.enqueue(Uint8Array.of(1));await pump.done;
 assert.deepEqual(f.trace,[['acquire','first'],['release','first'],['end','ParityError']]);
});
test('100 no-progress recoveries terminate, cannot spin forever',async()=>{
 let acquisitions=0,releases=0,gaps=0,end;
 const port={get readable(){return {getReader(){acquisitions++;return {async read(){throw new DOMException('synthetic','BreakError');},releaseLock(){releases++;}};}};}};
 const pump=createReadStreamPump(port,{onChunk(){assert.fail('unexpected data');},onDiscontinuity(){gaps++;},onEnd(error){end=error;}});
 await pump.done;assert.equal(acquisitions,100);assert.equal(releases,100);assert.equal(gaps,99);assert.equal(end.name,'SerialRecoveryLimit');
});
test('stop does not await a driver cancellation promise that never settles',async()=>{
 const trace=[],stream=new ReadableStream({cancel(){trace.push('cancel');return new Promise(()=>{});}});
 const pump=createReadStreamPump({readable:stream},{onChunk(){},onDiscontinuity(){},onEnd(){trace.push('end');}});
 await Promise.race([pump.stop(),wait(100).then(()=>assert.fail('stop hung'))]);
 assert.equal(stream.locked,false);assert.deepEqual(trace,['cancel','end']);
});
test('empty chunks cannot spin indefinitely',async()=>{
 let reads=0,released=false,end;
 const port={readable:{getReader(){return {async read(){reads++;return {value:new Uint8Array(),done:false};},releaseLock(){released=true;}};}}};
 await createReadStreamPump(port,{onChunk(){assert.fail('empty chunk');},onDiscontinuity(){},onEnd(error){end=error;}}).done;
 assert.equal(reads,100);assert.equal(released,true);assert.equal(end.name,'SerialRecoveryLimit');
});
test('non-byte input is terminal',async()=>{
 const f=fixture(),pump=createReadStreamPump(f.port,f.callbacks);
 f.current.controller.enqueue('not bytes');await pump.done;
 assert.deepEqual(f.trace,[['acquire','first'],['release','first'],['end','TypeError']]);
});
