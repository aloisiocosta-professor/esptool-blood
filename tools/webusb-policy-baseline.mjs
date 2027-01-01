/** Execute original pinned WebUSBSerialPort's emitted private methods against
 * synthetic config/USBDevice objects, no WebUSB hardware or permission call. */
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {execFileSync} from "node:child_process";
const root=resolve(process.argv[2]??'../upstream');
const sha=execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim();
if(sha!=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912")throw Error("wrong pinned upstream");
const {WebUSBSerialPort}=await import(pathToFileURL(resolve(root,"lib/webusb.js")));
const ep=(type,direction,endpointNumber)=>({type,direction,endpointNumber});
const alt=(alternateSetting,interfaceClass,endpoints)=>({alternateSetting,interfaceClass,endpoints});
const iface=(interfaceNumber,current,alternates)=>({interfaceNumber,alternate:{alternateSetting:current},alternates});
const standard=[ep("bulk","in",2),ep("interrupt","in",1),ep("bulk","out",3)];
const descriptorCases=[];
function record(name,interfaces,divergence=null){
  const device={configuration:{configurationValue:1,interfaces}};
  const p=new WebUSBSerialPort(device);p.claimBulkInterface();
  const original=p.interfaceNumber===null?null:[p.interfaceNumber,p.endpointIn,p.endpointOut];
  // Preserve raw descriptor order, encoding here is host marshalling, not selection.
  const bytes=[];
  for(const i of interfaces)for(const a of i.alternates){
    bytes.push(i.interfaceNumber,a.alternateSetting,i.alternate.alternateSetting,a.interfaceClass,a.endpoints.length);
    for(const e of a.endpoints)bytes.push(e.type==="bulk"?0:1,e.direction==="in"?0:1,e.endpointNumber);
  }
  descriptorCases.push({name,interfaces,bytes,original,divergence});
}
record("empty",[]);
record("nominal",[iface(4,0,[alt(0,255,standard)])]);
record("skip-nonvendor-and-partial",[iface(1,0,[alt(0,2,standard),alt(1,255,[ep("bulk","in",1)]),alt(2,255,[ep("bulk","out",2)])]),iface(8,0,[alt(3,255,standard)])]);
record("first-complete-no-second",[iface(3,2,[alt(1,255,standard),alt(2,255,[ep("bulk","in",6),ep("bulk","out",7)])]),iface(4,0,[alt(0,255,standard)])]);
record("last-direction-wins",[iface(4,1,[alt(1,255,[ep("bulk","in",2),ep("bulk","out",3),ep("bulk","in",7),ep("bulk","out",9)])])]);
record("nonbulk-ignored",[iface(4,0,[alt(0,255,[ep("interrupt","in",2),ep("bulk","out",3),ep("isochronous","in",8)])])]);
record("max-ids",[iface(255,254,[alt(255,255,[ep("bulk","in",15),ep("bulk","out",15)])])]);
record("endpoint-zero",[iface(4,0,[alt(0,255,[ep("bulk","in",0),ep("bulk","out",3)])])],"malformed-endpoint");
record("endpoint-16",[iface(4,0,[alt(0,255,[ep("bulk","in",16),ep("bulk","out",3)])])],"malformed-endpoint");
record("late-invalid",[iface(4,0,[alt(0,255,standard),alt(1,255,[ep("bulk","in",0)])])],"malformed-endpoint");
let seed=0x43483130;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let c=0;c<128;c++){
  const interfaces=[];
  for(let i=0,n=1+random()%4;i<n;i++){
    const alternates=[];
    for(let j=0,m=1+random()%4;j<m;j++){
      const endpoints=[],used=new Set();
      for(let k=0,l=random()%7;k<l;k++){
        const t=random()%3,d=random()%2,num=1+random()%15,key=d*16+num;
        if(!used.has(key)){used.add(key);endpoints.push(ep(["bulk","interrupt","isochronous"][t],d?"out":"in",num));}
      }
      alternates.push(alt(j,random()%3===0?2:255,endpoints));
    }
    interfaces.push(iface(i,0,alternates));
  }
  record("seed-"+c,interfaces);
}
const devices=[];
const old=Object.getOwnPropertyDescriptor(globalThis,"navigator");
try{
  for(const [vendorId,productId] of [[0x1a86,0x7523],[0x1a86,0x5523],[0x1a86,0x55d3],[0x1234,0x7523]]){
    const requested=[],device={vendorId,productId,opened:false};
    Object.defineProperty(globalThis,"navigator",{configurable:true,value:{usb:{async requestDevice(opts){requested.push(opts);return device;}}}});
    let error,info;
    try{info=(await WebUSBSerialPort.requestPort()).getInfo();}catch(e){error=e.message;}
    devices.push({vendorId,productId,requested,accepted:!error,error,info,opened:device.opened});
  }
}finally{if(old)Object.defineProperty(globalThis,"navigator",old);else delete globalThis.navigator;}
const reads=[];
async function read(name,sequence,divergence=null){
  let consumed=0,clears=0;
  const device={opened:true,async transferIn(endpoint,len){
    if(endpoint!==2||len!==64)throw Error("unexpected request");
    if(consumed>=sequence.length)return new Promise(()=>{});
    const [status,n]=sequence[consumed++];
    return {status,data:new DataView(new Uint8Array(n).fill(42).buffer)};
  },async clearHalt(direction,endpoint){if(direction!=="in"||endpoint!==2)throw Error("unexpected clear");clears++;}};
  const p=new WebUSBSerialPort(device);p.endpointIn=2;p.endpointOut=3;p.createStreams();
  const reader=p.readable.getReader();const {value}=await reader.read();await reader.cancel();reader.releaseLock();
  reads.push({name,sequence,original:{consumed,clears,length:value.length},divergence});
}
await read("positive",[["ok",3]]);
await read("stall-empty-positive",[["stall",0],["ok",0],["ok",4]]);
await read("100-empty",Array.from({length:100},()=>["ok",0]).concat([["ok",1]]));
await read("100-stall",Array.from({length:100},()=>["stall",0]).concat([["ok",1]]));
await read("101-empty",Array.from({length:101},()=>["ok",0]).concat([["ok",1]]),"bounded-retry");
await read("101-stall",Array.from({length:101},()=>["stall",0]).concat([["ok",1]]),"bounded-retry");
await read("101-mixed",Array.from({length:101},(_,i)=>[i%2?"stall":"ok",0]).concat([["ok",1]]),"bounded-retry");
await read("babble",[["babble",0],["ok",1]],"unsupported-status");
await read("oversize",[["ok",65]],"oversized-read");
console.log(JSON.stringify({upstream:sha,seed:"0x43483130",scope:"actual original emitted methods, finite fake descriptors, fake navigator/USBDevice; no hardware",descriptorCases,devices,reads}));
