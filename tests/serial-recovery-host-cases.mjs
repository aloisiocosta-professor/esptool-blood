import {loadProtocol} from '../web/protocol.mjs';
import {loadResetPlanner} from '../web/reset.mjs';
import {openWebSerial} from '../web/serial.mjs';
import {createRomSession,StaleRomSessionError} from '../web/rom.mjs';
import {connectWebSerial} from '../web/connect.mjs';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function check(value,label){if(!value)throw Error(label);}
async function capture(fn){try{return {ok:await fn()};}catch(error){return {error};}}
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await delay(1);}throw Error('fixture timeout');}
function fixture(core,onWrite){
 let current,requests=0,opens=0,closes=0;
 const writes=[],port={readable:null,writable:new WritableStream({write(bytes){writes.push([...bytes]);onWrite?.(current,writes.length);}}),async open(){opens++;},async close(){check(!port.readable?.locked,'port close unlocked');closes++;},getInfo(){return {usbVendorId:0x303a,usbProductId:0x1001};},async setSignals(){}};
 function replace(){let controller;const stream=new ReadableStream({start(c){controller=c;}});port.readable=stream;current={stream,controller};return current;}
 const first=replace(),serial={async requestPort(){requests++;return port;}};
 return {first,serial,replace,writes,counts:()=>[requests,opens,closes],async open(){return openWebSerial(serial,core,{baudRate:115200});}};
}
export async function runCases(wasm,identity,connect){
 const core=await loadProtocol(wasm),planner=await loadResetPlanner(wasm);
 const sample=identity.cache.find(c=>c.id==='hit-refresh');
 const packet1=core.slipEncode(Uint8Array.from(sample.packets[0])),packet2=core.slipEncode(Uint8Array.from(sample.packets[1]));
 let checks=0;
 // A partial frame must never be completed by bytes in a replacement stream.
 {
  const f=fixture(core),host=await f.open();
  try{
   const pending=capture(()=>host.read(1000));
   f.first.controller.enqueue(packet1.slice(0,10));await delay(0);
   const n=f.replace();f.first.controller.error(new DOMException('synthetic','FramingError'));
   n.controller.enqueue(packet1.slice(10));
   const r=await pending;check(r.error?.name==='SerialDiscontinuityError','fragmented stale frame rejected');
   await until(()=>n.stream.locked);await host.flush();n.controller.enqueue(packet2);
   const next=await host.read(1000);check(JSON.stringify([...next])===JSON.stringify(sample.packets[1]),'fresh frame after explicit flush');
   check(host.generation===1,'one generation for gap');checks++;
  }finally{await host.disconnect();}
 }
 // Real Blood ROM continuation: partial stale security reply rejected with no fallback,
 // no resend and no stale cache; explicit fresh command can use the replacement.
 {
  const f=fixture(core,(s,n)=>s.controller.enqueue(n===1?packet1.slice(0,10):packet2)),host=await f.open();
  try{
   const rom=createRomSession(core,host),pending=capture(()=>rom.getSecurityInfo(false));
   await until(()=>f.writes.length===1);await delay(0);
   const n=f.replace();f.first.controller.error(new DOMException('synthetic','ParityError'));
   n.controller.enqueue(packet1.slice(10));
   const r=await pending;check(r.error instanceof StaleRomSessionError,'ROM rejects stale generation');
   await until(()=>n.stream.locked);
   check(f.writes.length===1,'no automatic replay or fallback');
   const next=await rom.getSecurityInfo();check(next.chipId===13&&next.flags===0,'fresh reply after gap');
   check(f.writes.length===2,'one explicit fresh write');checks++;
  }finally{await host.disconnect();}
 }
 // Already-cached security must invalidate even when no read was active.
 {
  const f=fixture(core,(s,n)=>s.controller.enqueue(n===1?packet1:packet2)),host=await f.open();
  try{
   const rom=createRomSession(core,host);
   check((await rom.getSecurityInfo()).chipId===9,'initial cached security');
   check((await rom.getSecurityInfo()).chipId===9&&f.writes.length===1,'cache hit');
   const n=f.replace();f.first.controller.close();await until(()=>n.stream.locked);
   check((await rom.getSecurityInfo()).chipId===13&&f.writes.length===2,'cache invalidation on idle EOF gap');checks++;
  }finally{await host.disconnect();}
 }
 // Already-published connected facade is retired by physical-stream epoch change.
 {
  const sample=connect.cases.find(c=>c.id==='detectChip-stub');
  const f=fixture(core,(s,n)=>{
    const packets=n===1?sample.packets.slice(0,8):sample.packets.slice(8);
    for(const packet of packets)s.controller.enqueue(core.slipEncode(Uint8Array.from(packet)));
  });
  const connection=await connectWebSerial(f.serial,core,planner,{mode:'no_reset',attempts:1,detecting:true});
  try{
   check(connection.identity?.name===sample.result.name,'initial actual identity');
   const before=f.writes.length,n=f.replace();f.first.controller.error(new DOMException('synthetic','BufferOverrunError'));
   await until(()=>n.stream.locked);
   const r=await capture(()=>connection.readReg(0));
   check(r.error instanceof StaleRomSessionError,'connected facade retired');
   check(f.writes.length===before,'stale facade has no wire effects');checks++;
  }finally{await connection.disconnect();}
  check(JSON.stringify(f.counts())==='[1,1,1]','one explicit request/open/close');
 }
 return checks;
}
