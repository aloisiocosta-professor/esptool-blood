/** WCH CH340/CH341 SerialPort-like WebUSB bridge; only explicit caller
 * requestDevice, no auto-selection or drivers. Protocol control arithmetic and
 * exact request/delay plans live in compiled Blood. No real device is tested.
 */
const MAX_OUT=131088;
const waitDefault=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const u32=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff;
const u16=x=>Number.isInteger(x)&&x>=0&&x<=65535;
const u8=x=>Number.isInteger(x)&&x>=0&&x<=255;
const typedArray=Object.getPrototypeOf(Uint8Array.prototype);
const typedTag=Object.getOwnPropertyDescriptor(typedArray,Symbol.toStringTag).get;
const typedBuffer=Object.getOwnPropertyDescriptor(typedArray,'buffer').get;
const typedLength=Object.getOwnPropertyDescriptor(typedArray,'byteLength').get;
const arrayBufferLength=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;
const viewBuffer=Object.getOwnPropertyDescriptor(DataView.prototype,'buffer').get;
const viewOffset=Object.getOwnPropertyDescriptor(DataView.prototype,'byteOffset').get;
const viewLength=Object.getOwnPropertyDescriptor(DataView.prototype,'byteLength').get;

export class WebUSBPolicyError extends Error{
  constructor(code,message){super(message);this.name='WebUSBPolicyError';this.code=code;}
}
function policyError(code,message){
  const wording={[-1]:'unsupported USB vendor',[-2]:'CH343 is a CDC device; use Web Serial instead',[-3]:'invalid USB identifier',
    [-4]:'malformed USB descriptors',[-5]:'USB descriptor limit',[-6]:'No CH340 vendor bulk IN/OUT interface found',
    [-7]:'invalid CH340 read state',[-8]:'CH340 repeated bulk IN retry',[-9]:'CH340 bulk IN failed',[-10]:'invalid CH340 bulk IN size'};
  return new WebUSBPolicyError(code,message??wording[code]??'invalid WebUSB policy result');
}
function requirePlanner(planner,wait=waitDefault){
  if(typeof wait!=='function'||!planner||['baud','init','signals','requestVendor','admitDevice','descriptorBounds','selectInterface','readLimit','readStep'].some(name=>typeof planner[name]!=='function'))
    throw TypeError('missing Blood CH340 planner');
}
function validatedBounds(bounds){
  // Generic script-memory ceiling and normalized shape, not device policy.
  const {bytes,rows,endpoints}=bounds??{};
  if(!u32(bytes)||!bytes||bytes>1048576||!u32(rows)||!rows||rows>65536||!u8(endpoints)||!endpoints||bytes!==rows*(5+3*endpoints))throw Error('invalid Blood descriptor bounds');
  return Object.freeze({bytes,rows,endpoints});
}
function snapshotBytes(input,limit,purpose="descriptor"){
  try{
    if(typedTag.call(input)!=='Uint8Array')throw TypeError('expected Uint8Array');
    const buffer=typedBuffer.call(input),length=typedLength.call(input);
    arrayBufferLength.call(buffer);new Uint8Array(buffer,0,0); // ordinary, attached ArrayBuffer
    if(length>limit){if(purpose==='out')throw RangeError('invalid CH340 bulk OUT size');throw policyError(-5);}
    const copy=new Uint8Array(length);Uint8Array.prototype.set.call(copy,input);return copy;
  }catch(error){if(purpose==='out')throw RangeError('invalid CH340 bulk OUT size or storage',{cause:error});if(error instanceof WebUSBPolicyError)throw error;throw TypeError('invalid USB descriptor bytes',{cause:error});}
}
function readView(data){
  try{
    const buffer=viewBuffer.call(data),offset=viewOffset.call(data),length=viewLength.call(data);
    arrayBufferLength.call(buffer); // reject shared/detached/spoofed host payloads
    return {buffer,offset,length};
  }catch(error){throw TypeError('invalid CH340 bulk IN data view',{cause:error});}
}

export async function loadWebUSBPlanner(bytes){
  const {instance}=await WebAssembly.instantiate(bytes,{});const e=instance.exports;
  if(!(e.memory instanceof WebAssembly.Memory)||['blood_alloc','blood_free','esp_ch340_control_plan','esp_webusb_request_vendor','esp_webusb_admit_device','esp_webusb_descriptor_bound','esp_webusb_select_interface','esp_webusb_read_limit','esp_webusb_read_step'].some(name=>typeof e[name]!=='function'))
    throw Error('missing compiled Blood CH340 policy exports');
  e.__wasm_call_ctors?.();let valid=true;
  const live=()=>{if(!valid)throw Error('WASM instance retired after trap');};
  function scalar(fn){
    live();try{return fn();}catch(error){valid=false;throw error;}
  }
  function buffers(input,n,fn,needsInput=false){
    live();let ptr=0,i=0;const cap=Math.max(input.length,1);
    try{
      if(needsInput){i=e.blood_alloc(cap,16)>>>0;if(!i)throw Error('WASM allocation failed');new Uint8Array(e.memory.buffer).set(input,i);}
      ptr=e.blood_alloc(n,16)>>>0;if(!ptr)throw Error('WASM allocation failed');
      const result=fn(ptr,i);
      return {result,bytes:new Uint8Array(e.memory.buffer,ptr,n).slice()};
    }catch(error){valid=false;throw error;}finally{
      if(valid){try{if(ptr)e.blood_free(ptr,n);if(i)e.blood_free(i,cap);}catch(error){valid=false;throw error;}}
    }
  }
  function plan(mode,arg=0){
    const {result:count,bytes}=buffers(new Uint8Array(),14,(ptr)=>e.esp_ch340_control_plan(mode,arg,ptr,14));
    if(count<0)return {error:count};
    if(count<1||count>2){valid=false;throw Error('invalid CH340 control count');}
    const view=new DataView(bytes.buffer),out=[];
    for(let i=0;i<count;i++){
      const at=i*7,request=view.getUint8(at),value=view.getUint16(at+1,true),index=view.getUint16(at+3,true),delay=view.getUint16(at+5,true);
      if(![0xa1,0x9a,0xa4].includes(request)||delay>50){valid=false;throw Error('invalid CH340 control metadata');}
      out.push({request,value,index,delay});
    }
    return {out};
  }
  function descriptorBounds(){
    const bounds=scalar(()=>({bytes:e.esp_webusb_descriptor_bound(0),rows:e.esp_webusb_descriptor_bound(1),endpoints:e.esp_webusb_descriptor_bound(2)}));
    try{return validatedBounds(bounds);}catch(error){valid=false;throw error;}
  }
  return Object.freeze({
    init(){const r=plan(0);if(r.error)throw Error('invalid init');return r.out;},
    baud(baud){if(!Number.isSafeInteger(baud)||baud<=0||baud>2147483647)throw RangeError('invalid baud rate');const r=plan(1,baud);if(r.error)throw RangeError('unsupported CH340 baud rate');return r.out;},
    signals(dtr,rts){if(typeof dtr!=='boolean'||typeof rts!=='boolean')throw TypeError('invalid signal flags');const r=plan(2,Number(dtr)+2*Number(rts));if(r.error)throw Error('invalid handshake');return r.out;},
    requestVendor(){const vendor=scalar(()=>e.esp_webusb_request_vendor());if(!u16(vendor)){valid=false;throw Error('invalid Blood vendor metadata');}return vendor;},
    admitDevice(vendor,product){
      if(!u16(vendor)||!u16(product))throw policyError(-3);
      const rc=scalar(()=>e.esp_webusb_admit_device(vendor,product));if(rc<0)throw policyError(rc);
      if(rc!==1){valid=false;throw Error('invalid Blood admission metadata');}return true;
    },
    descriptorBounds,
    selectInterface(input){
      const copied=snapshotBytes(input,descriptorBounds().bytes);
      const {result:rc,bytes:m}=buffers(copied,5,(ptr,i)=>e.esp_webusb_select_interface(i,copied.length,ptr,5),true);
      if(rc<0)throw policyError(rc);
      if(rc!==5||m[3]<1||m[3]>15||m[4]<1||m[4]>15){valid=false;throw Error('invalid Blood interface metadata');}
      return Object.freeze({interfaceNumber:m[0],alternate:m[1],currentAlternate:m[2],input:m[3],output:m[4]});
    },
    readLimit(){const limit=scalar(()=>e.esp_webusb_read_limit());if(!u16(limit)||!limit){valid=false;throw Error('invalid Blood read limit');}return limit;},
    readStep(count,status,length){
      if(!u32(count)||!u8(status)||!u32(length))throw policyError(-7);
      const {result:action,bytes:m}=buffers(new Uint8Array(),1,(ptr)=>e.esp_webusb_read_step(count,status,length,ptr,1));
      if(action<0)throw policyError(action);
      if(action>2){valid=false;throw Error('invalid Blood read action');}
      return Object.freeze({action,count:m[0]});
    }
  });
}

export async function requestWebUSBSerialPort(usb,planner,options){
  if(!usb||typeof usb.requestDevice!=='function')throw Error('WebUSB unavailable');
  if(options!==undefined&&(options===null||typeof options!=='object'||Array.isArray(options)))throw TypeError('invalid WebUSB options');
  requirePlanner(planner,options?.wait);
  const vendorId=planner.requestVendor();if(!u16(vendorId))throw Error('invalid Blood vendor metadata');
  const device=await usb.requestDevice({filters:[{vendorId}]});
  return new WebUSBSerialPort(device,planner,options);
}
/** Only structural normalization: preserve order, groups and complete rows;
 * never choose a class or endpoint, or truncate raw numbers to bytes. */
function normalizeDescriptors(config,bounds){
  bounds=validatedBounds(bounds);
  const interfaces=config?.interfaces;
  if(!Array.isArray(interfaces))throw policyError(-4);
  const groups=interfaces.length;
  if(!u32(groups))throw policyError(-4);
  if(groups>bounds.rows)throw policyError(-5);
  const bytes=new Uint8Array(bounds.bytes),seen=new Set();let cursor=0,rows=0;
  const put=(...values)=>{if(cursor+values.length>bytes.length)throw policyError(-5);for(const v of values)bytes[cursor++]=v;};
  for(let g=0;g<groups;g++){
    const iface=interfaces[g],number=iface?.interfaceNumber,current=iface?.alternate?.alternateSetting,alternates=iface?.alternates;
    if(!u8(number)||!u8(current)||!Array.isArray(alternates)||seen.has(number))throw policyError(-4);
    seen.add(number);
    const countAlt=alternates.length;
    if(!u32(countAlt)||!countAlt)throw policyError(-4);
    if(countAlt>bounds.rows-rows)throw policyError(-5);
    for(let a=0;a<countAlt;a++){
      const alternate=alternates[a];rows++;
      const setting=alternate?.alternateSetting,klass=alternate?.interfaceClass,endpoints=alternate?.endpoints;
      if(!u8(setting)||!u8(klass)||!Array.isArray(endpoints))throw policyError(-4);
      const count=endpoints.length;
      if(!u32(count))throw policyError(-4);
      if(count>bounds.endpoints)throw policyError(-5);
      put(number,setting,current,klass,count);
      for(let i=0;i<count;i++){
        const ep=endpoints[i],type=ep?.type,direction=ep?.direction,n=ep?.endpointNumber;
        if(!['bulk','interrupt','isochronous'].includes(type)||!['in','out'].includes(direction)||!u8(n))throw policyError(-4);
        put(type==='bulk'?0:1,direction==='in'?0:1,n);
      }
      if(endpoints.length!==count)throw policyError(-4);
    }
    if(alternates.length!==countAlt)throw policyError(-4);
  }
  if(interfaces.length!==groups)throw policyError(-4);
  return bytes.slice(0,cursor);
}

export class WebUSBSerialPort{
  #device;#planner;#wait;#state='idle';#epoch=0;#owned=false;#claimed=null;#opening;#closing;#tail=Promise.resolve();#dtr=false;#rts=false;#stopRead;
  readable=null;writable=null;
  constructor(device,planner,{wait=waitDefault}={}){
    requirePlanner(planner,wait);
    if(planner.admitDevice(device?.vendorId,device?.productId)!==true)throw Error('invalid Blood admission metadata');
    this.#device=device;this.#planner=planner;this.#wait=wait;
  }
  getInfo(){return {usbVendorId:this.#device.vendorId,usbProductId:this.#device.productId};}
  asSerialPort(){return this;}
  #guard(token,opening=false){
    if(this.#epoch!==token||this.#state!==(opening?'opening':'open')||!this.#device.opened)throw Error('CH340 device disconnected');
  }
  async #controls(actions,token,opening=false){
    for(const {request,value,index,delay} of actions){
      this.#guard(token,opening);
      const result=await this.#device.controlTransferOut({requestType:'vendor',recipient:'device',request,value,index});
      this.#guard(token,opening);
      if(result?.status!=='ok')throw Error('CH340 control request failed: '+result?.status);
      if(delay){await this.#wait(delay);this.#guard(token,opening);}
    }
  }
  async #cleanup(){
    const d=this.#device;let failure;
    if(this.#owned&&d.opened&&this.#claimed!==null){
      try{await d.releaseInterface(this.#claimed);this.#claimed=null;}
      catch(e){failure=e;}
    }
    if(this.#owned&&d.opened){
      try{await d.close();}catch(e){failure??=e;}
    }
    if(!d.opened){this.#claimed=null;this.#owned=false;}
    if(failure)throw failure;
  }
  async open(options={}){
    if(this.#state!=='idle'||this.#device.opened)throw Error('CH340 port already active');
    // All control plans validated before browser APIs. Only baudRate applies.
    const baud=this.#planner.baud(options.baudRate??115200),init=this.#planner.init(),signals=this.#planner.signals(false,false),readLimit=this.#planner.readLimit();
    if(!u16(readLimit)||!readLimit)throw Error('invalid Blood read limit');
    const d=this.#device,token=++this.#epoch;this.#state='opening';
    const task=(async()=>{
      await d.open();this.#owned=true;this.#guard(token,true);
      if(!d.configuration||d.configuration.configurationValue!==1){await d.selectConfiguration(1);this.#guard(token,true);}
      const descriptors=normalizeDescriptors(d.configuration,this.#planner.descriptorBounds());
      this.#guard(token,true);
      const {interfaceNumber,alternate,currentAlternate,input,output}=this.#planner.selectInterface(descriptors);
      if(!u8(interfaceNumber)||!u8(alternate)||!u8(currentAlternate)||!u8(input)||input<1||input>15||!u8(output)||output<1||output>15)throw Error('invalid Blood interface metadata');
      const target=Object.freeze({interfaceNumber,alternate,currentAlternate,input,output});
      this.#guard(token,true);
      try{await d.claimInterface(target.interfaceNumber);}catch(e){throw Error('Unable to claim CH340 USB interface: '+e.message,{cause:e});}
      this.#claimed=target.interfaceNumber;this.#guard(token,true);
      if(target.alternate!==target.currentAlternate){await d.selectAlternateInterface(target.interfaceNumber,target.alternate);this.#guard(token,true);}
      await this.#controls(init,token,true);await this.#controls(baud,token,true);await this.#controls(signals,token,true);
      this.#guard(token,true);this.#dtr=false;this.#rts=false;
      this.#state='open';this.#makeStreams(target,token,readLimit);
    })();
    this.#opening=task;
    try{await task;}catch(error){
      // Closing owns cleanup if invoked during an opening promise. Preserve the
      // primary error and report failed cleanup rather than leaving it hidden.
      try{await this.close();}catch(cleanup){throw new AggregateError([error,cleanup],'CH340 open and cleanup failed');}
      throw error;
    }finally{if(this.#opening===task)this.#opening=undefined;}
  }
  #queue(fn){
    const token=this.#epoch;
    try{this.#guard(token);}catch(error){return Promise.reject(error);}
    const task=this.#tail.then(async()=>{this.#guard(token);return fn(token);});
    this.#tail=task.then(()=>undefined,()=>undefined);
    return task;
  }
  async setBaudRate(baud){
    const actions=this.#planner.baud(baud);
    return this.#queue(token=>this.#controls(actions,token));
  }
  async setSignals({dataTerminalReady:dtr,requestToSend:rts}={}){
    if(dtr!==undefined&&typeof dtr!=='boolean'||rts!==undefined&&typeof rts!=='boolean')throw TypeError('invalid USB signals');
    return this.#queue(async token=>{
      const nextDtr=dtr??this.#dtr,nextRts=rts??this.#rts;
      await this.#controls(this.#planner.signals(nextDtr,nextRts),token);
      this.#dtr=nextDtr;this.#rts=nextRts;
    });
  }
  #makeStreams(target,token,readLimit){
    const d=this.#device;let receiving=true,controller,empty=0;
    this.#stopRead=()=>{
      if(!receiving)return;
      receiving=false;
      try{controller?.close();}catch{/* stream may already be canceled/errored */}
    };
    this.readable=new ReadableStream({
      start(c){controller=c;},
      pull:async c=>{
        while(receiving){
          try{
            this.#guard(token);
            const result=await d.transferIn(target.input,readLimit);
            if(!receiving||this.#epoch!==token)return;
            this.#guard(token);
            const status=result?.status,event=status==='ok'?0:status==='stall'?1:2;
            const data=event===0?result?.data:null,view=data==null?null:readView(data);
            if(!receiving||this.#epoch!==token)return;
            this.#guard(token);
            let step;
            try{step=this.#planner.readStep(empty,event,view?.length??0);}
            catch(error){
              if(error?.code===-8)throw new Error(event===1?'CH340 repeated bulk IN stall':'CH340 repeated empty bulk IN',{cause:error});
              if(error?.code===-9)throw new Error('CH340 bulk IN failed: '+status,{cause:error});
              throw error;
            }
            const {action,count}=step;
            if(!u8(count)||![0,1,2].includes(action))throw Error('invalid Blood read action');
            if(!receiving||this.#epoch!==token)return;
            this.#guard(token);
            empty=count;
            if(action===2){
              await d.clearHalt('in',target.input);if(!receiving||this.#epoch!==token)return;
              this.#guard(token);continue;
            }
            if(action===1)continue;
            if(action!==0||!view||!view.length)throw Error('invalid Blood deliver metadata');
            c.enqueue(new Uint8Array(view.buffer,view.offset,view.length).slice());return;
          }catch(error){if(!receiving||this.#epoch!==token)return;receiving=false;throw error;}
        }
      },
      cancel(){receiving=false;}
    });
    this.writable=new WritableStream({
      write:async chunk=>{
        this.#guard(token);
        // Validate intrinsic storage and actual bytes, never an overridable
        // subclass length/iterator. Keep an owned snapshot until I/O settles.
        const snapshot=snapshotBytes(chunk,MAX_OUT,'out'),length=typedLength.call(snapshot);
        const send=d.transferOut;
        if(typeof send!=='function')throw TypeError('missing CH340 bulk OUT capability');
        this.#guard(token); // also covers reentrant method lookup
        const result=await Reflect.apply(send,d,[target.output,snapshot]);
        this.#guard(token);
        const status=result?.status,written=result?.bytesWritten;
        this.#guard(token); // no stale successful publication after metadata getters
        if(status!=='ok')throw Error('CH340 bulk OUT failed: '+status);
        if(written!==length)throw Error('CH340 short bulk OUT');
      }
    });
  }
  close(){
    if(this.#closing)return this.#closing;
    if(this.#state==='idle')return Promise.resolve();
    this.#epoch++;this.#state='closing';
    this.#stopRead?.();this.#stopRead=undefined;this.readable=null;this.writable=null;
    const task=(async()=>{
      await this.#opening?.catch(()=>{});
      await this.#tail;
      try{await this.#cleanup();}
      finally{this.#state=this.#owned?'faulted':'idle';}
    })();
    this.#closing=task;
    // Return the same task to concurrent close callers; a failure can be retried.
    task.then(()=>{if(this.#closing===task)this.#closing=undefined;},()=>{if(this.#closing===task)this.#closing=undefined;});
    return task;
  }
}
