import {loadWebUSBPlanner,WebUSBSerialPort,requestWebUSBSerialPort} from '../web/webusb.mjs';
import {loadProtocol} from '../web/protocol.mjs';
import {openWebSerial} from '../web/serial.mjs';
function stable(v){if(Array.isArray(v))return v.map(stable);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));return v;}
function eq(a,b,what){if(JSON.stringify(stable(a))!==JSON.stringify(stable(b)))throw Error(what+': '+JSON.stringify(a)+' != '+JSON.stringify(b))}
async function rejects(fn,pattern){let e;try{await fn()}catch(x){e=x}if(!e||!pattern.test(e.message))throw Error('expected rejection '+pattern+', got '+e)}
const key=(name,data)=>data===undefined?[name]:[name,data];
const endpoints=[{type:'bulk',direction:'in',endpointNumber:2},{type:'interrupt',direction:'in',endpointNumber:1},{type:'bulk',direction:'out',endpointNumber:3}];
function config(variant){
 return {configurationValue:1,interfaces:variant==='missing'?[]:[
  {interfaceNumber:1,alternate:{alternateSetting:0},alternates:[{alternateSetting:0,interfaceClass:2,endpoints}]},
  {interfaceNumber:4,alternate:{alternateSetting:0},alternates:[{alternateSetting:0,interfaceClass:255,endpoints:variant==='alternate'?[]:endpoints},...(variant==='alternate'?[{alternateSetting:1,interfaceClass:255,endpoints}]:[])]}
 ]};
}
function fake({pid=0x7523,vid=0x1a86,variant='valid',failure='',preconfigured=false}={}){
 let pending;const control=[],data=[];
 const device={vendorId:vid,productId:pid,opened:false,configuration:preconfigured?config(variant):null,
  async open(){control.push(key('open'));this.opened=true;},
  async selectConfiguration(n){control.push(key('configuration',n));this.configuration=config(variant);},
  async claimInterface(n){control.push(key('claim',n));if(failure==='claim')throw Error('synthetic claim denied');},
  async selectAlternateInterface(n,a){control.push(key('alternate',[n,a]));},
  async releaseInterface(n){control.push(key('release',n));},
  async close(){control.push(key('close'));this.opened=false;if(pending){const r=pending;pending=undefined;r({status:'ok',data:new DataView(new ArrayBuffer(0))});}},
  async controlTransferOut(req){control.push(key('control',req));return {status:failure==='init'&&req.request===0xa1?'stall':'ok',bytesWritten:0};},
  transferIn(ep,len){data.push(key('in',[ep,len]));return new Promise(resolve=>{pending=resolve;});},
  async clearHalt(direction,ep){data.push(key('clearHalt',[direction,ep]));},
  async transferOut(ep,bytes){data.push(key('out',[ep,[...bytes]]));return {status:failure==='write'?'stall':'ok',bytesWritten:failure==='short-write'?bytes.length-1:bytes.length};},
 };
 return {device,control,data,deliver(status,bytes=[]){if(!pending)throw Error('no pending transfer');const r=pending;pending=undefined;const backing=Uint8Array.of(77,...bytes,88);r({status,data:new DataView(backing.buffer,1,bytes.length)});},get pending(){return Boolean(pending)}};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
async function waitPending(f){for(let i=0;i<100&&!f.pending;i++)await tick();if(!f.pending)throw Error('fake pending transfer missing')}
export async function runWebUSBCases(bytes,baseline){
 const planner=await loadWebUSBPlanner(bytes),core=await loadProtocol(bytes);
 const record=name=>baseline.cases.find(c=>c.name===name);
 const newPort=f=>{const waits=[];return {port:new WebUSBSerialPort(f.device,planner,{wait:async ms=>waits.push(ms)}),waits}};
 let count=0;
 {
  const f=fake(),requested=[];
  const p=await requestWebUSBSerialPort({async requestDevice(opts){requested.push(opts);return f.device;}},planner);
  eq(requested,record('permission').requested,'permission filter');eq(p.getInfo(),record('permission').info,'device info');eq(f.device.opened,false,'no automatic open');count++;
  await rejects(()=>requestWebUSBSerialPort({async requestDevice(){return fake({pid:0x55d3}).device}},planner),/CH343/);count++;
  await rejects(()=>requestWebUSBSerialPort(undefined,planner),/WebUSB/);count++;
  await rejects(()=>requestWebUSBSerialPort({async requestDevice(){return fake({vid:7}).device}},planner),/vendor/i);count++;
  await rejects(()=>requestWebUSBSerialPort({async requestDevice(){throw Error('permission denied')}},planner),/denied/);count++;
 }
 {
  const f=fake(),{port:p,waits}=newPort(f),c=record('bulk-baud-signals');
  await p.open({baudRate:115200});await p.setBaudRate(9600);await p.setBaudRate(460800);
  await p.setSignals({dataTerminalReady:true});await p.setSignals({requestToSend:true});await p.setSignals({dataTerminalReady:false});await p.setSignals({requestToSend:false});
  const reader=p.readable.getReader(),writer=p.writable.getWriter();
  const received=reader.read();await waitPending(f);f.deliver('stall');await waitPending(f);f.deliver('ok',[0xc0,0xdb,0xdc,0xc0]);
  eq([...(await received).value],c.received,'bulk data view offset');await writer.write(Uint8Array.of(1,0xc0,0xdb));
  await reader.cancel();reader.releaseLock();writer.releaseLock();await p.close();await p.close();
  eq(f.control,c.control,'exact upstream control trace');eq(waits,[50,50,50],'Blood planned delays');
  eq(f.data.filter(x=>x[0]!=='out'),c.data.filter(x=>x[0]!=='out'),'bulk IN and stall trace');
  eq(f.data.filter(x=>x[0]==='out'),c.data.filter(x=>x[0]==='out'),'bulk OUT trace');
  eq(f.device.opened,false,'close');count++;
 }
 {
  const f=fake({variant:'alternate',preconfigured:true}),{port:p}=newPort(f);
  await p.open();await p.close();
  const expected=[...record('preconfigured-alt').control];expected.splice(2,0,['alternate',[4,1]]);
  eq(f.control,expected,'explicit alternate selection divergence');count++;
 }
 for(const [name,opts,pattern] of [['missing-interface',{variant:'missing'},/vendor bulk/],['claim-failure',{failure:'claim'},/claim/],['init-stall',{failure:'init'},/stall/]]){
  const f=fake(opts),{port:p}=newPort(f);await rejects(()=>p.open(),pattern);
  eq(f.device.opened,false,name+' cleanup');eq(p.readable,null,name+' no stream');await p.close();
  const expected=record(name).control.filter(x=>!(name==='claim-failure'&&x[0]==='release'));
  eq(f.control,expected,name+' controls');count++;
 }
 for(const failure of ['write','short-write']){
  const f=fake({failure}),{port:p}=newPort(f);await p.open();
  const writer=p.writable.getWriter();await rejects(()=>writer.write(Uint8Array.of(1,2)),failure==='write'?/stall/:/short/i);
  writer.releaseLock();await p.close();if(failure==='write')eq(f.control,record('write-stall').control,'write stall control parity');count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  for(const baud of [1,0,-1,1.5,2147483647])await rejects(()=>p.setBaudRate(baud),/baud/i);
  await p.close();eq(f.control,record('unsupported-baud').control,'unsupported baud no vendor effects');count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await rejects(()=>p.open({baudRate:0}),/baud/i);eq(f.control,[],'invalid baud fails before open');count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  const reader=p.readable.getReader(),pending=reader.read();await waitPending(f);f.deliver('babble');await rejects(()=>pending,/babble/);reader.releaseLock();await p.close();count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  const reader=p.readable.getReader(),pending=reader.read();await waitPending(f);await p.close();const r=await pending;eq(r.done,true,'close releases pending reader');reader.releaseLock();count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  const pending=p.setBaudRate(9600).then(()=>undefined,e=>e),before=f.control.length;
  const close=p.close();const [e]=await Promise.all([pending,close]);if(!e)throw Error('queued baud did not reject');
  eq(f.control.slice(before),[['release',4],['close']],'no deferred control after close');count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  let notify,release;const entered=new Promise(r=>notify=r),barrier=new Promise(r=>release=r),original=f.device.controlTransferOut;
  f.device.controlTransferOut=async req=>{const result=await original(req);notify();await barrier;return result;};
  const baud=p.setBaudRate(9600).then(()=>undefined,e=>e);await entered;const before=f.control.length,closed=p.close();release();
  const [error]=await Promise.all([baud,closed]);if(!error)throw Error('in-flight baud did not reject');
  eq(f.control.slice(before),[['release',4],['close']],'no second control transfer after close');count++;
 }
 {
  const f=fake(),{port:p}=newPort(f),h=await openWebSerial({async requestPort(){return p}},core,{baudRate:115200});
  try{
   const first=h.read(1000);await waitPending(f);f.deliver('ok',[0xc0,7,0xc0]);eq([...await first],[7],'actual Blood decoder over USB');
   await h.write(Uint8Array.of(0xc0));eq(f.data.filter(x=>x[0]==='out').at(-1),['out',[3,[0xc0,0xdb,0xdc,0xc0]]],'actual Blood SLIP over USB');
   eq(await h.changeBaudrate(460800),false,'in-place USB baud through serial lifecycle');
  }finally{await h.disconnect()}
  eq(f.device.opened,false,'composed host cleanup');count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  for(const c of record('baud-sweep').sweep){
    const before=f.control.length;let error;try{await p.setBaudRate(c.baud)}catch(e){error=e;}
    eq(Boolean(error),Boolean(c.error),'baud sweep '+c.baud);
    eq(f.control.slice(before),c.control,'baud sweep exact '+c.baud);
  }
  await p.close();count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  const before=f.control.length;
  await Promise.all([p.setSignals({dataTerminalReady:true}),p.setSignals({requestToSend:true})]);
  eq(f.control.slice(before).map(x=>x[1].value),[65503,65439],'queued updates preserve both flags');
  const after=f.control.length;await rejects(()=>p.setSignals({dataTerminalReady:1}),/signal/);eq(f.control.length,after,'invalid flag no control');
  await p.close();count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);
  let enter,release;const entered=new Promise(r=>enter=r),barrier=new Promise(r=>release=r),original=f.device.open;
  f.device.open=async function(){await original.call(this);enter();await barrier;};
  const opening=p.open().then(()=>undefined,e=>e);await entered;const before=f.control.length,closing=p.close();release();
  const [error]=await Promise.all([opening,closing]);if(!error)throw Error('opening after close did not reject');
  eq(f.control.slice(before),[['close']],'no claim/init after close during open');eq(f.device.opened,false,'opening close cleanup');count++;
 }
 {
  const f=fake(),{port:p}=newPort(f);await p.open();
  const reader=p.readable.getReader(),pending=reader.read();await waitPending(f);
  const before=f.data.length,closing=p.close();f.deliver('stall');
  eq((await pending).done,true,'close wins pending stall');await closing;reader.releaseLock();
  eq(f.data.slice(before),[],'no clearHalt after close');count++;
 }
 return count;
}
