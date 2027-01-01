/** Exact pinned upstream WebUSBSerialPort, fake USBDevice only. */
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const upstream=resolve(process.argv[2]??'../upstream');
const {WebUSBSerialPort}=await import(pathToFileURL(resolve(upstream,'lib/webusb.js')));
const key=(name,data)=>data===undefined?[name]:[name,data];
const fullEndpoints=[{type:'bulk',direction:'in',endpointNumber:2},{type:'interrupt',direction:'in',endpointNumber:1},{type:'bulk',direction:'out',endpointNumber:3}];
function configuration(variant='valid'){
  return {configurationValue:1,interfaces:variant==='missing'?[]:[
    {interfaceNumber:1,alternates:[{alternateSetting:0,interfaceClass:2,endpoints:fullEndpoints}]},
    {interfaceNumber:4,alternates:[{alternateSetting:0,interfaceClass:255,endpoints:variant==='alternate'?[]:fullEndpoints},...(variant==='alternate'?[{alternateSetting:1,interfaceClass:255,endpoints:fullEndpoints}]:[])]}
  ]};
}
function fake({pid=0x7523,variant='valid',failure='',preconfigured=false}={}){
  const control=[],data=[];let pending;
  const device={vendorId:0x1a86,productId:pid,opened:false,configuration:preconfigured?configuration(variant):null,
    async open(){control.push(key('open'));this.opened=true;},
    async selectConfiguration(n){control.push(key('configuration',n));this.configuration=configuration(variant);},
    async claimInterface(n){control.push(key('claim',n));if(failure==='claim')throw Error('synthetic claim denied');},
    async selectAlternateInterface(n,a){control.push(key('alternate',[n,a]));},
    async releaseInterface(n){control.push(key('release',n));},
    async close(){control.push(key('close'));this.opened=false;if(pending)pending({status:'ok',data:new DataView(new ArrayBuffer(0))});},
    async controlTransferOut(req){control.push(key('control',req));return {status:failure==='init'&&req.request===0xa1?'stall':'ok',bytesWritten:0};},
    transferIn(ep,len){data.push(key('in',[ep,len]));return new Promise(resolve=>{pending=resolve;});},
    async clearHalt(direction,ep){data.push(key('clearHalt',[direction,ep]));},
    async transferOut(ep,bytes){data.push(key('out',[ep,[...bytes]]));return {status:failure==='write'?'stall':'ok',bytesWritten:bytes.length};},
  };
  return {device,control,data,deliver(status,bytes=[]){if(!pending)throw Error('no pending transfer');const r=pending;pending=undefined;const backing=Uint8Array.of(77,...bytes,88);r({status,data:new DataView(backing.buffer,1,bytes.length)});}};
}
const tick=()=>new Promise(r=>setTimeout(r,0));
const cases=[];
{
  const {device}=fake();const requested=[];
  const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  try{
    Object.defineProperty(globalThis,'navigator',{value:{usb:{async requestDevice(opts){requested.push(opts);return device;}}},configurable:true});
    const p=await WebUSBSerialPort.requestPort();cases.push({name:'permission',requested:[...requested],info:p.getInfo(),opened:device.opened});
    const bad=fake({pid:0x55d3}).device;
    Object.defineProperty(globalThis,'navigator',{value:{usb:{async requestDevice(opts){requested.push(opts);return bad;}}},configurable:true});
    let error;try{await WebUSBSerialPort.requestPort();}catch(e){error=e.message;}
    cases.push({name:'ch343-rejected',error,opened:bad.opened});
    Object.defineProperty(globalThis,'navigator',{value:{},configurable:true});
    try{await WebUSBSerialPort.requestPort();}catch(e){cases.push({name:'unavailable',error:e.message});}
  }finally{if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;}
}
{
  const f=fake(),p=new WebUSBSerialPort(f.device);
  await p.open({baudRate:115200});await p.setBaudRate(9600);await p.setBaudRate(460800);
  await p.setSignals({dataTerminalReady:true});await p.setSignals({requestToSend:true});await p.setSignals({dataTerminalReady:false});await p.setSignals({requestToSend:false});
  const reader=p.readable.getReader(),writer=p.writable.getWriter();
  const pending=reader.read();await tick();f.deliver('stall');await tick();f.deliver('ok',[0xc0,0xdb,0xdc,0xc0]);
  const received=await pending;await writer.write(Uint8Array.of(1,0xc0,0xdb));
  await reader.cancel();reader.releaseLock();writer.releaseLock();await p.close();
  cases.push({name:'bulk-baud-signals',control:f.control,data:f.data,received:[...received.value],opened:f.device.opened});
}
for(const [name,opts] of [['preconfigured-alt',{variant:'alternate',preconfigured:true}],['missing-interface',{variant:'missing'}],['claim-failure',{failure:'claim'}],['init-stall',{failure:'init'}]]){
  const f=fake(opts),p=new WebUSBSerialPort(f.device);let error;
  try{await p.open({baudRate:115200});}catch(e){error=e.message;}
  const openedBeforeCleanup=f.device.opened;
  await p.close();cases.push({name,control:f.control,error,openedBeforeCleanup,opened:f.device.opened});
}
{
 const f=fake({failure:'write'}),p=new WebUSBSerialPort(f.device);await p.open();
 const writer=p.writable.getWriter();let error;try{await writer.write(Uint8Array.of(1,2));}catch(e){error=e.message;}writer.releaseLock();
 await p.close();cases.push({name:'write-stall',error,data:f.data,control:f.control});
}
{
  const f=fake(),p=new WebUSBSerialPort(f.device);await p.open();let error;
  try{await p.setBaudRate(1);}catch(e){error=e.message;}
  await p.close();cases.push({name:'unsupported-baud',error,control:f.control});
}
{
 const f=fake(),p=new WebUSBSerialPort(f.device);await p.open();
 const sweep=[];let seed=6502;
 const rates=[50,110,300,1200,2400,4800,19200,57600,230400,921600,1000000,3000000];
 for(let i=0;i<24;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;rates.push(110+(seed%2999891));}
 for(const baud of rates){
   const before=f.control.length;let error;
   try{await p.setBaudRate(baud);}catch(e){error=e.message;}
   sweep.push({baud,control:f.control.slice(before),error});
 }
 await p.close();cases.push({name:'baud-sweep',seed:6502,sweep});
}
console.log(JSON.stringify({upstream:'a7d2f6ff48eafa1a51b13986d9ea4a975e565912',scope:'actual WebUSBSerialPort fake USBDevice and navigator, WCH CH340/CH341 nominal; no real device',cases},null,2));
