/** Record actual pinned upstream Transport and reset classes against fake ports only. */
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const source=resolve(process.argv[2]??'../upstream');
const {Transport}=await import(pathToFileURL(resolve(source,'lib/webserial.js')));
const {ClassicReset, UsbJtagSerialReset, HardReset, CustomReset}=await import(pathToFileURL(resolve(source,'lib/reset.js')));
function fake(inPlace=false){
  let controller; const events=[];
  const port={
    readable:null,writable:null,
    async open(options){events.push(['open',JSON.parse(JSON.stringify(options))]);port.readable=new ReadableStream({start(c){controller=c;}});port.writable=new WritableStream();},
    async close(){if(port.readable?.locked||port.writable?.locked)throw Error('locked');events.push(['close']);port.readable=null;port.writable=null;},
    async setSignals(signals){events.push(['signals',JSON.parse(JSON.stringify(signals))]);},
    getInfo(){return {usbVendorId:0x303a,usbProductId:0x1001};}
  };
  if(inPlace)port.setBaudRate=async baud=>events.push(['baud',baud]);
  return {port,events,send(bytes){controller.enqueue(Uint8Array.from(bytes));},end(){controller.close();}};
}
Transport.prototype.trace=function(){};
const cases=[];
for(const [name,inPlace,restore,flow,explicitRts] of [
  ['reopen-restore',false,true,'none',true],['reopen-no-restore',false,false,'none',true],
  ['reopen-hardware-flow',false,true,'hardware',true],['reopen-rts-unknown',false,true,'none',false],
  ['in-place',true,true,'none',true]
]){
  const f=fake(inPlace),host=new Transport(f.port,false);
  const opts={dataBits:8,stopBits:1,parity:'none',flowControl:flow,bufferSize:4096};
  await host.connect(115200,opts);await host.setDTR(true);if(explicitRts)await host.setRTS(false);
  const reopened=await host.changeBaudrate(460800,opts,restore);
  await host.disconnect();await host.disconnect();
  cases.push({name,inPlace,restore,flow,explicitRts,reopened,events:f.events});
}
{
 const f=fake(),host=new Transport(f.port,false);await host.connect();await host.setSignals(true,false,true);await host.setSignals(undefined,true);await host.setRTS(false);await host.disconnect();
 cases.push({name:'signals',events:f.events});
}
const resets=[];
for(const [name,create] of [
 ['classic',h=>new ClassicReset(h,50)],['usb-jtag',h=>new UsbJtagSerialReset(h)],
 ['hard',h=>new HardReset(h,false)],['hard-otg',h=>new HardReset(h,true)],
 ['custom',h=>new CustomReset(h,'D1|R0|W123|D0')]
]){
  const events=[],host={async setSignals(dtr,rts){events.push(['both',dtr,rts]);},async setRTS(state){events.push(['rts',state]);},async setDTR(state){events.push(['dtr',state]);}};
  const real=setTimeout;
  try{globalThis.setTimeout=(callback,delay)=>{events.push(['wait',delay]);queueMicrotask(callback);};await create(host).reset();}
  finally{globalThis.setTimeout=real;}
  resets.push({name,events});
}
{
 const f=fake(),host=new Transport(f.port,false,false),received=[];
 await host.connect();const raw=host.rawRead(bytes=>received.push([...bytes]),()=>false);
 f.send([1,192,219,2]);f.end();await raw;await host.disconnect();
 cases.push({name:'raw',received,events:f.events});
}
console.log(JSON.stringify({upstream:'a7d2f6ff48eafa1a51b13986d9ea4a975e565912',scope:'actual Transport and reset classes, simulated Streams; reset clock mocked to record delays',cases,resets},null,2));
