/** Host-only bridge to compiled Blood firmware image exports. No device access. */
const MiB=1024*1024;
const CHIP_NAMES=Object.freeze(['ESP8266','ESP32','ESP32-S2','ESP32-S3','ESP32-S31','ESP32-C3','ESP32-C2','ESP32-C6','ESP32-C61','ESP32-C5','ESP32-E22','ESP32-H2','ESP32-H21','ESP32-P4','ESP32-H4']);
const SIZE_KEYS=Object.freeze(['256KB','512KB','1MB','2MB','2MB-c1','4MB','4MB-c1','8MB','16MB','32MB','64MB','128MB']);
const FREQ_KEYS=Object.freeze(['12m','16m','20m','24m','26m','40m','48m','80m']);
const MODE_KEYS=Object.freeze(['qio','qout','dio','dout']);
const HEX_ERRORS=['','InputLimit','DataLimit','RegionLimit','RecordSyntax','RecordLength','Checksum','RecordType','RecordShape','MissingEof','AfterEof','AddressOverflow','SectorOverlap','ShortOutput'];
const IMAGE_ERRORS=['','InputLimit','UnknownFamily','BadMagic','TruncatedHeader','TruncatedExtendedHeader','InvalidDigestFlag','SegmentCount','TruncatedSegmentHeader','TruncatedSegment','SegmentAlignment','AddressOverflow','TruncatedChecksum','Checksum','TruncatedDigest','ShortOutput'];
const BASE64_ERRORS=['','InputLimit','InvalidBase64','ShortOutput'];
const REWRITE_ERRORS=['','InputLimit','UnknownFamily','InvalidImage','DigestMismatch','InvalidParameters','ShortOutput'];
const OUTCOMES=['Unchanged','Changed','TooShort','NonBootloader','Keep','BadMagic'];
// Intrinsic brand checks avoid user-overridden TypedArray subclass accessors and
// reject SharedArrayBuffer even across realms. Never consult input.buffer,
// input.byteLength, input.length or Symbol.toStringTag on the public object.
const typedArrayProto=Object.getPrototypeOf(Uint8Array.prototype);
const typedTag=Object.getOwnPropertyDescriptor(typedArrayProto,Symbol.toStringTag).get;
const typedBuffer=Object.getOwnPropertyDescriptor(typedArrayProto,'buffer').get;
const typedByteLength=Object.getOwnPropertyDescriptor(typedArrayProto,'byteLength').get;
const arrayBufferByteLength=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;
export class ImageHostError extends Error {
 constructor(operation,code,abiCode=null,cause=undefined){
  super(operation+': '+code,{cause});this.name='ImageHostError';this.operation=operation;this.code=code;this.abiCode=abiCode;
 }
}
const fail=(op,code,abiCode=null)=>{throw new ImageHostError(op,code,abiCode);};
function chipIndex(op,name){
 const index=CHIP_NAMES.indexOf(name)+1;if(!index)fail(op,'UnknownFamily');return index;
}
function familyIndex(op,family){
 if(family===0||family===1)return family;
 if(typeof family==='string')return chipIndex(op,family)===1?0:1;
 fail(op,'UnknownFamily');
}
function inputBytes(op,input,limit,allowText=false){
 if(allowText&&typeof input==='string'){
  if(input.length>limit)fail(op,'InputLimit');
  // UTF-8 is at most three bytes per UTF-16 code unit, bounded by the actual cap.
  const buf=new Uint8Array(Math.min(limit,input.length*3));
  const {read,written}=new TextEncoder().encodeInto(input,buf);
  if(read!==input.length)fail(op,'InputLimit');
  return buf.subarray(0,written);
 }
 let actualLength;
 try{
  if(typedTag.call(input)!=='Uint8Array')fail(op,'InputType');
  // Throws on SharedArrayBuffer (including hidden/foreign-realm buffers).
  arrayBufferByteLength.call(typedBuffer.call(input));
  actualLength=typedByteLength.call(input);
 }catch{fail(op,'InputType');}
 if(actualLength>limit)fail(op,'InputLimit');
 // The TypedArray constructor reads its source's internal slots, not public
 // getters/iterator. A detached source may have length zero yet cannot copy.
 try{return new Uint8Array(input);}
 catch{fail(op,'InputType');}
}
/** Instantiate a separate WASM image runtime. Input must be trusted compiled Blood module bytes. */
export async function loadImageHost(bytes){
 const op='loadImageHost';
 let e;
 try{
  const result=await WebAssembly.instantiate(bytes,{});
  e=(result.instance??result).exports;
  if(!(e.memory instanceof WebAssembly.Memory)||['blood_alloc','blood_free','esp_intelhex_parse','esp_image_parse','esp_base64_decode','esp_image_rewrite','esp_chip_profile_query'].some(k=>typeof e[k]!=='function'))fail(op,'InvalidABI');
  e.__wasm_call_ctors?.();
 }catch(error){if(error instanceof ImageHostError)throw error;throw new ImageHostError(op,'InvalidABI',null,error);}
 let active=true;
 const ensure=operation=>{if(!active)fail(operation,'Retired');};
 const abi=(operation,ok)=>{if(!ok)fail(operation,'InvalidABI');};
 const memory=()=>new Uint8Array(e.memory.buffer);
 const inRange=(p,n)=>p!==0&&p%16===0&&p<=e.memory.buffer.byteLength&&n<=e.memory.buffer.byteLength-p;
 /** Known negative codes are domain errors; anything else is ABI failure. */
 function status(operation,rc,errors){
  abi(operation,Number.isInteger(rc));
  if(rc<0){if(!errors[-rc])fail(operation,'InvalidABI');fail(operation,errors[-rc],rc);}
 }
 function invoke(operation,data,capacity,call,read){
  ensure(operation);
  const n=Math.max(1,data.length),m=Math.max(1,capacity);
  let i=0,o=0,value,problem;
  try{
   i=e.blood_alloc(n,16)>>>0;
   abi(operation,inRange(i,n));
   o=e.blood_alloc(m,16)>>>0;
   abi(operation,inRange(i,n)&&inRange(o,m)&&(i+n<=o||o+m<=i));
   memory().set(data,i);
   const rc=call(i,data.length,o,capacity);
   abi(operation,inRange(i,n)&&inRange(o,m));
   value=read(rc,memory().subarray(o,o+capacity));
  }catch(error){
   problem=error instanceof ImageHostError?error:new ImageHostError(operation,'RuntimeTrap',null,error);
   if(problem.abiCode===null)active=false;
  }
  // Free only when memory bookkeeping is still known valid. Never reuse a trap.
  if(active){
   try{e.blood_free(o,m);e.blood_free(i,n);}
   catch(error){active=false;problem=new ImageHostError(operation,'RuntimeTrap',null,error);}
  }
  if(problem)throw problem;
  return value;
 }
 function query(operation,chip,kind,key){
  // Query ABI accepts a single output pointer/length; still use same verified allocator.
  return invoke(operation,new Uint8Array(0),4,(_i,_n,o,m)=>e.esp_chip_profile_query(chip,kind,key,0,o,m),
   (rc,out)=>{if(rc===-1)return -2;abi(operation,rc===4);return new DataView(out.buffer,out.byteOffset,4).getUint32(0,true);});
 }
 return Object.freeze({
  parseIntelHex(input){
   const op='parseIntelHex';ensure(op);
   const data=inputBytes(op,input,16*MiB,true),cap=Math.min(4227076,data.length+4);
   return invoke(op,data,cap,(i,n,o,m)=>e.esp_intelhex_parse(i,n,o,m),(rc,out)=>{
    status(op,rc,HEX_ERRORS);abi(op,rc>=4&&rc<=cap);
    const v=new DataView(out.buffer,out.byteOffset,rc),count=v.getUint32(0,true);
    abi(op,count<=4096&&count<=Math.floor((rc-4)/9));
    let cursor=4,total=0,previousEnd=-1;
    const regions=[];
    for(let j=0;j<count;j++){
     abi(op,cursor+8<=rc);
     const address=v.getUint32(cursor,true),length=v.getUint32(cursor+4,true);cursor+=8;
     abi(op,length>0&&length<=rc-cursor&&address+length<=2**32&&total+length<=4*MiB&&address>previousEnd&&Math.floor(address/4096)*4096>=Math.ceil(previousEnd/4096)*4096);
     regions.push({address,data:out.slice(cursor,cursor+length)});
     total+=length;cursor+=length;previousEnd=address+length;
    }
    abi(op,cursor===rc);return regions;
   });
  },
  parseImage(input,family){
   const op='parseImage';ensure(op);
   const data=inputBytes(op,input,32*MiB),f=familyIndex(op,family);
   return invoke(op,data,298,(i,n,o,m)=>e.esp_image_parse(i,n,f,o,m),(rc,out)=>{
    status(op,rc,IMAGE_ERRORS);abi(op,rc>=26&&rc<=298);
    const v=new DataView(out.buffer,out.byteOffset,rc),count=out[24],version=out[1],digestState=out[18],checksumEnd=v.getUint32(20,true);
    abi(op,out[0]===f&&(version===1||(f===0&&version===2))&&count<=16&&rc===26+17*count&&digestState<=2&&checksumEnd>0&&checksumEnd%16===0&&checksumEnd<=data.length&&(!digestState||checksumEnd+32<=data.length)&&out[25]<=3&&((version===2&&count>=1)||(version===1&&out[25]===0))&&(f===1||digestState===0));
    const segments=[];let next=f===1?24:8;
    for(let k=0;k<count;k++){
     const p=26+17*k,address=v.getUint32(p,true),fileOffset=v.getUint32(p+4,true),dataOffset=v.getUint32(p+8,true),length=v.getUint32(p+12,true),flag=out[p+16];
     const irom=version===2&&k===0;
     abi(op,fileOffset===next&&dataOffset===fileOffset+8&&dataOffset+length<checksumEnd&&address+length<=2**32&&flag===(irom?0:1)&&(!irom||address===0)&&(address===0||length%4===0));
     segments.push({address,fileOffset,dataOffset,length,includeChecksum:flag===1,data:data.slice(dataOffset,dataOffset+length)});
     next=dataOffset+length+(irom?8:0);
    }
    abi(op,Math.floor(next/16)*16+16===checksumEnd);
    return {family:out[0],version,flashMode:out[2],flashSizeFreq:out[3],entrypoint:v.getUint32(4,true),wpPin:out[8],drives:out.slice(9,12),chipId:out[12],minRev:out[13],minRevFull:v.getUint16(14,true),maxRevFull:v.getUint16(16,true),digestState,checksum:out[19],checksumEnd,flags:out[25],segments};
   });
  },
  decodeBase64(input){
   const op='decodeBase64';ensure(op);
   const data=inputBytes(op,input,16*MiB,true),cap=Math.floor(data.length*3/4);
   return invoke(op,data,cap,(i,n,o,m)=>e.esp_base64_decode(i,n,o,m),(rc,out)=>{
    status(op,rc,BASE64_ERRORS);abi(op,rc<=cap);return out.slice(0,rc);
   });
  },
  rewriteImage(input,options){
   const op='rewriteImage';ensure(op);
   const data=inputBytes(op,input,32*MiB);
   if(!options||typeof options!=='object')fail(op,'InvalidParameters');
   const {chip,address,mode='keep',frequency='keep',size='keep'}=options;
   const index=chipIndex(op,chip),family=index===1?0:1;
   if(!Number.isInteger(address)||address<0||address>0xffffffff||[mode,frequency,size].some(s=>typeof s!=='string'))fail(op,'InvalidParameters');
   const boot=query(op,index,0,1);
   if(boot<0)fail(op,'UnknownFamily');
   const resolve=(s,keys,group)=>{
    if(s==='keep')return -1;
    const key=keys.indexOf(s);
    return key<0?-2:(group===null?key:query(op,index,group,key));
   };
   const m=resolve(mode,MODE_KEYS,null),f=resolve(frequency,FREQ_KEYS,5),s=resolve(size,SIZE_KEYS,4);
   // Negative option sentinels preserve precedence of the Blood no-op checks.
   return invoke(op,data,data.length,(i,n,o,cap)=>e.esp_image_rewrite(i,n,family,address,boot,m,f,s,o,cap),(rc,out)=>{
    status(op,rc,REWRITE_ERRORS);abi(op,rc<=5);
    return {status:rc,outcome:OUTCOMES[rc],bytes:rc===1?out.slice():data};
   });
  },
 });
}
