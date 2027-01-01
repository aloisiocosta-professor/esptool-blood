import {loadImageHost,ImageHostError} from '../web/image.mjs';
const eq=(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg+': expected '+JSON.stringify(b)+' got '+JSON.stringify(a));};
const assert=(x,msg)=>{if(!x)throw Error(msg);};
function result(fn){try{return fn();}catch(e){if(!(e instanceof ImageHostError))throw e;return {error:e.code,abiCode:e.abiCode};}}
function expectedError(fn,code,msg){const r=result(fn);eq(r.error,code,msg);}
function normalizeImage(x){return {...x,drives:[...x.drives],segments:x.segments.map(s=>({...s,data:[...s.data]}))};}
export async function runImageCases(wasm, fixtures) {
 const host=await loadImageHost(wasm);
 let checks=0;
 for(const c of fixtures.hex.cases){
  const r=result(()=>({regions:host.parseIntelHex(c.input).map(x=>({address:x.address,data:[...x.data]}))}));
  const exp=c.candidate??c.original;eq(r.error?{error:r.error}:r,exp.error?{error:exp.error}:{regions:exp.regions},c.id);checks++;
 }
 for(const c of fixtures.binary.images){
  const r=result(()=>normalizeImage(host.parseImage(Uint8Array.from(c.input),c.chip)));
  const exp=c.candidate??c.original;eq(r.error?{error:r.error}:r,exp.error?{error:exp.error}:exp,c.id);checks++;
 }
 for(const c of fixtures.binary.base64){
  const r=result(()=>({data:[...host.decodeBase64(c.input)]}));
  const exp=c.original;eq(r.error?{error:r.error}:r,exp.error?{error:exp.error}:exp,c.id);checks++;
  let original;try{original={data:Array.from(atob(c.input),x=>x.charCodeAt(0))};}catch(e){original={error:'InvalidBase64',name:e.name};}
  eq(original,exp,c.id+' actual atob');checks++;
 }
 for(const c of fixtures.rewrite.cases){
  const fixture=fixtures.binary.images.find(x=>x.id===c.image);
  const input=Uint8Array.from(fixture.input),backing=new Uint8Array(input.length+9).fill(0x7f);backing.set(input,5);
  const view=backing.subarray(5,5+input.length);
  const r=result(()=>host.rewriteImage(view,{chip:c.chip,address:c.address,mode:c.mode,frequency:c.frequency,size:c.size}));
  const exp=c.candidate??c.original;
  if(exp.status<0)eq(r.abiCode,exp.status,c.id);
  else {eq(r.status,exp.status,c.id);eq([...r.bytes],exp.status===1?exp.output:[...input],c.id+' output');assert(r.bytes.buffer!==backing.buffer,'aliased rewrite');}
  eq([...view],[...input],c.id+' original untouched');assert(backing.subarray(0,5).every(b=>b===0x7f)&&backing.subarray(5+input.length).every(b=>b===0x7f),'backing untouched');checks++;
 }
 // Known failures must not retire good runtime; copies must outlive subsequent calls.
 const first=host.decodeBase64('YWJj');host.decodeBase64('Zg==');eq([...first],[97,98,99],'retained decoded copy');checks++;
 expectedError(()=>host.decodeBase64('%%%'),'InvalidBase64','known failure');eq([...host.decodeBase64('Zg==')],[102],'recover after invalid');checks++;
 for(const [fn,code] of [[()=>host.decodeBase64(new Uint8Array(16777217)),'InputLimit'],[()=>host.parseIntelHex(new Uint8Array(16777217)),'InputLimit'],[()=>host.parseImage(new Uint8Array(33554433),1),'InputLimit'],[()=>host.rewriteImage(new Uint8Array(33554433),{chip:'ESP32',address:4096}),'InputLimit'],[()=>host.parseImage(new Uint8Array(0),2),'UnknownFamily'],[()=>host.parseImage('bad',1),'InputType'],[()=>host.rewriteImage(new Uint8Array(0),{chip:'constructor',address:0}),'UnknownFamily'],[()=>host.rewriteImage(new Uint8Array(0),{chip:'ESP32',address:2**32}),'InvalidParameters']]){
  expectedError(fn,code,'invalid args');checks++;
 }
 const good=fixtures.binary.images[0],src=Uint8Array.from(good.input),parsed=host.parseImage(src,1);src.fill(0);eq([...parsed.segments[0].data],good.original.segments[0].data,'segment owns copy');checks++;
 const hex=host.parseIntelHex(':021000001122BB\n:00000001FF\n');host.parseIntelHex(':00000001FF\n');eq([...hex[0].data],[17,34],'hex copy retained');checks++;
 // Fault injection at the raw WASM boundary only: no production injection hook.
 const originalInstantiate=WebAssembly.instantiate;
 async function fault(overrides,operation,expected) {
  const mem=new WebAssembly.Memory({initial:2});let next=16,freeCount=0;
  const exports={memory:mem,blood_alloc(n){const p=next;next+=Math.ceil(n/16)*16;return p;},blood_free(){freeCount++;},esp_intelhex_parse(){return -4;},esp_image_parse(){return -3;},esp_base64_decode(){return -2;},esp_image_rewrite(){return 0;},esp_chip_profile_query(){return -1;},...overrides(mem)};
  let fake;
  try{WebAssembly.instantiate=async()=>({instance:{exports}});fake=await loadImageHost(new Uint8Array());}
  finally{WebAssembly.instantiate=originalInstantiate;}
  expectedError(()=>operation(fake),expected,'fault injected');
  assert(freeCount===0,'unsafe free after invalid ABI or trap');
  expectedError(()=>fake.decodeBase64('Zg=='),'Retired','irreversible instance retirement');
 }
 await fault(()=>({blood_alloc(){return 3;}}),h=>h.decodeBase64('Zg=='),'InvalidABI');checks++;
 await fault(()=>({blood_alloc(){return 16;}}),h=>h.decodeBase64('Zg=='),'InvalidABI');checks++;
 await fault(()=>({esp_base64_decode(){return 9999;}}),h=>h.decodeBase64('Zg=='),'InvalidABI');checks++;
 await fault(()=>({esp_base64_decode(){throw new WebAssembly.RuntimeError('synthetic trap');}}),h=>h.decodeBase64('Zg=='),'RuntimeTrap');checks++;
 await fault(mem=>({esp_intelhex_parse(_i,_n,o){new DataView(mem.buffer).setUint32(o,4097,true);return 4;}}),h=>h.parseIntelHex(':00000001FF'),'InvalidABI');checks++;
 await fault(mem=>({esp_image_parse(_i,_n,_f,o){new Uint8Array(mem.buffer)[o+24]=17;return 26;}}),h=>h.parseImage(new Uint8Array(64),1),'InvalidABI');checks++;
 const large=host.decodeBase64('YWFh'.repeat(262144));assert(large.length===786432&&large.every(x=>x===97),'memory growth and copy');checks++;
 if(typeof SharedArrayBuffer!=='undefined'){expectedError(()=>host.decodeBase64(new Uint8Array(new SharedArrayBuffer(4))),'InputType','shared input rejection');}else{expectedError(()=>host.decodeBase64(new Uint16Array(4)),'InputType','wrong input array');}checks++;
 // TypedArray subclass properties must not be trusted as actual buffers/lengths.
 class SpoofLength extends Uint8Array {get byteLength(){return 0;}}
 const largeSpoof=new SpoofLength(16777217),tooLarge=result(()=>host.decodeBase64(largeSpoof));
 eq(tooLarge.error,'InputLimit','intrinsic input limit');eq(tooLarge.abiCode,null,'must reject before entering core');checks++;
 class SpoofBuffer extends Uint8Array {get buffer(){return new ArrayBuffer(4);}}
 if(typeof SharedArrayBuffer!=='undefined'){
  const shared=new SpoofBuffer(new SharedArrayBuffer(4));shared.set([90,103,61,61]);
  expectedError(()=>host.decodeBase64(shared),'InputType','shared hidden by overridden getter');
 }else{expectedError(()=>host.decodeBase64({[Symbol.toStringTag]:'Uint8Array',buffer:new ArrayBuffer(4),byteLength:4}),'InputType','non-typed-array spoof');}checks++;
 const detached=new Uint8Array([90,103,61,61]);structuredClone(detached.buffer,{transfer:[detached.buffer]});
 expectedError(()=>host.decodeBase64(detached),'InputType','detached buffer typed rejection');checks++;
 class ThrowingGetters extends Uint8Array {get buffer(){throw Error('public buffer getter');}get byteLength(){throw Error('public length getter');}get length(){throw Error('public element length getter');}}
 eq([...host.decodeBase64(new ThrowingGetters([90,103,61,61]))],[102],'intrinsic metadata only');checks++;
 return checks;
}
