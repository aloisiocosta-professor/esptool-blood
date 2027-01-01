/** WCH CH340/CH341 SerialPort-like WebUSB bridge; only explicit caller
 * requestDevice, no auto-selection or drivers. Protocol control arithmetic and
 * exact request/delay plans live in compiled Blood. No real device is tested.
 */
const WCH_VID=0x1a86,CH343_PID=0x55d3,MAX_IN=64,MAX_OUT=131088;
const waitDefault=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function loadWebUSBPlanner(bytes){
  const {instance}=await WebAssembly.instantiate(bytes,{});const e=instance.exports;e.__wasm_call_ctors?.();
  let valid=true;
  function plan(mode,arg=0){
    if(!valid)throw Error('WASM instance retired after trap');
    const n=14;let ptr=0;
    try{
      ptr=e.blood_alloc(n,16)>>>0;if(!ptr)throw Error('WASM allocation failed');
      const count=e.esp_ch340_control_plan(mode,arg,ptr,n);
      if(count<0)return {error:count};
      if(count<1||count>2)throw Error('invalid CH340 control count');
      const view=new DataView(e.memory.buffer,ptr,count*7),out=[];
      for(let i=0;i<count;i++){
        const at=i*7,request=view.getUint8(at),value=view.getUint16(at+1,true),index=view.getUint16(at+3,true),delay=view.getUint16(at+5,true);
        if(![0xa1,0x9a,0xa4].includes(request)||delay>50)throw Error('invalid CH340 control metadata');
        out.push({request,value,index,delay});
      }
      return {out};
    }catch(error){valid=false;throw error;}finally{if(ptr&&valid)e.blood_free(ptr,n);}
  }
  return Object.freeze({
    init(){const r=plan(0);if(r.error)throw Error('invalid init');return r.out;},
    baud(baud){if(!Number.isSafeInteger(baud)||baud<=0||baud>2147483647)throw RangeError('invalid baud rate');const r=plan(1,baud);if(r.error)throw RangeError('unsupported CH340 baud rate');return r.out;},
    signals(dtr,rts){if(typeof dtr!=='boolean'||typeof rts!=='boolean')throw TypeError('invalid signal flags');const r=plan(2,Number(dtr)+2*Number(rts));if(r.error)throw Error('invalid handshake');return r.out;},
  });
}

export async function requestWebUSBSerialPort(usb,planner,options){
  if(!usb||typeof usb.requestDevice!=='function')throw Error('WebUSB unavailable');
  const device=await usb.requestDevice({filters:[{vendorId:WCH_VID}]});
  return new WebUSBSerialPort(device,planner,options);
}
function bulkInterface(config){
  for(const iface of config?.interfaces??[]){
    for(const alt of iface.alternates??[]){
      if(alt.interfaceClass!==255)continue;
      let input,output;
      for(const ep of alt.endpoints??[]){
        if(ep.type==='bulk'&&ep.direction==='in')input=ep.endpointNumber;
        if(ep.type==='bulk'&&ep.direction==='out')output=ep.endpointNumber;
      }
      const alternate=alt.alternateSetting??0,currentAlternate=iface.alternate?.alternateSetting??0;
      if(Number.isInteger(input)&&input>0&&input<=15&&Number.isInteger(output)&&output>0&&output<=15&&Number.isInteger(iface.interfaceNumber)&&iface.interfaceNumber>=0&&iface.interfaceNumber<=255&&Number.isInteger(alternate)&&alternate>=0&&alternate<=255){
        return {interfaceNumber:iface.interfaceNumber,alternate,currentAlternate,input,output};
      }
    }
  }
  throw Error('No CH340 vendor bulk IN/OUT interface found');
}

export class WebUSBSerialPort{
  #device;#planner;#wait;#state='idle';#epoch=0;#owned=false;#claimed=null;#opening;#closing;#tail=Promise.resolve();#dtr=false;#rts=false;#stopRead;
  readable=null;writable=null;
  constructor(device,planner,{wait=waitDefault}={}){
    if(device?.vendorId!==WCH_VID)throw Error('unsupported USB vendor');
    if(device.productId===CH343_PID)throw Error('CH343 is a CDC device; use Web Serial instead');
    if(!planner||typeof planner.baud!=='function'||typeof planner.init!=='function'||typeof planner.signals!=='function'||typeof wait!=='function')throw TypeError('missing Blood CH340 planner');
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
    const baud=this.#planner.baud(options.baudRate??115200),init=this.#planner.init(),signals=this.#planner.signals(false,false);
    const d=this.#device,token=++this.#epoch;this.#state='opening';
    const task=(async()=>{
      await d.open();this.#owned=true;this.#guard(token,true);
      if(!d.configuration||d.configuration.configurationValue!==1){await d.selectConfiguration(1);this.#guard(token,true);}
      const target=bulkInterface(d.configuration);
      try{await d.claimInterface(target.interfaceNumber);}catch(e){throw Error('Unable to claim CH340 USB interface: '+e.message,{cause:e});}
      this.#claimed=target.interfaceNumber;this.#guard(token,true);
      if(target.alternate!==target.currentAlternate){await d.selectAlternateInterface(target.interfaceNumber,target.alternate);this.#guard(token,true);}
      await this.#controls(init,token,true);await this.#controls(baud,token,true);await this.#controls(signals,token,true);
      this.#guard(token,true);this.#dtr=false;this.#rts=false;
      this.#state='open';this.#makeStreams(target,token);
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
  #makeStreams(target,token){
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
            const result=await d.transferIn(target.input,MAX_IN);
            if(!receiving||this.#epoch!==token)return;
            this.#guard(token);
            if(result?.status==='stall'){
              if(++empty>100)throw Error('CH340 repeated bulk IN stall');
              await d.clearHalt('in',target.input);if(!receiving||this.#epoch!==token)return;
              this.#guard(token);continue;
            }
            if(result?.status!=='ok')throw Error('CH340 bulk IN failed: '+result?.status);
            if(!result.data||result.data.byteLength===0){
              if(++empty>100)throw Error('CH340 repeated empty bulk IN');
              continue;
            }
            if(!(result.data instanceof DataView)||result.data.byteLength>MAX_IN)throw Error('invalid CH340 bulk IN size');
            empty=0;c.enqueue(new Uint8Array(result.data.buffer,result.data.byteOffset,result.data.byteLength).slice());return;
          }catch(error){if(!receiving||this.#epoch!==token)return;receiving=false;throw error;}
        }
      },
      cancel(){receiving=false;}
    });
    this.writable=new WritableStream({
      write:async chunk=>{
        this.#guard(token);
        if(!(chunk instanceof Uint8Array)||chunk.length>MAX_OUT)throw RangeError('invalid CH340 bulk OUT size');
        const result=await d.transferOut(target.output,chunk);
        this.#guard(token);
        if(result?.status!=='ok')throw Error('CH340 bulk OUT failed: '+result?.status);
        if(result.bytesWritten!==chunk.length)throw Error('CH340 short bulk OUT');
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
