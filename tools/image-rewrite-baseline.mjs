import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const root=resolve(process.argv[2]??'../upstream');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream');
const load=async p=>import(pathToFileURL(resolve(root,'lib',p)));
const {ESPLoader}=await load('index.js');
const chips={};
for(const file of readdirSync(resolve(root,'lib/targets')).filter(x=>/^esp.*\.js$/.test(x))){
 const mod=await load('targets/'+file);
 const klass=Object.values(mod).find(x=>typeof x==='function'&&x.name.endsWith('ROM'));
 const chip=new klass();chips[chip.CHIP_NAME]=chip;
}
const images=JSON.parse(readFileSync(new URL('../evidence/port-004-binary/baseline.json',import.meta.url),'utf8')).images;
const find=id=>{const x=images.find(c=>c.id===id);if(!x)throw Error(id);return x;};
const cases=[];
function add(id,img,mode='qio',frequency='80m',size='4MB',options={}){
 const fixture=find(img),chip=chips[fixture.chip];
 const boot=chip.BOOTLOADER_FLASH_OFFSET;
 cases.push({id,image:img,chip:fixture.chip,family:fixture.family,bootOffset:boot,address:options.address??boot,mode,frequency,size,
  resolved:{mode:mode==='keep'?-1:({qio:0,qout:1,dio:2,dout:3}[mode]??-2),frequency:frequency==='keep'?-1:(chip.FLASH_FREQUENCY[frequency]??-2),size:size==='keep'?-1:(chip.FLASH_SIZES[size]??-2)},
  ...(options.candidate?{candidate:options.candidate}:{}),
 });
}
for(const [name,chip] of Object.entries(chips).sort()){
 const freq=Object.keys(chip.FLASH_FREQUENCY)[0],size=Object.keys(chip.FLASH_SIZES).at(-1);
 add('family-'+name,'family-'+name,'qio',freq,size);
 for(const key of Object.keys(chip.FLASH_FREQUENCY).sort())add('freq-'+name+'-'+key,'family-'+name,'keep',key,'keep');
 for(const key of Object.keys(chip.FLASH_SIZES).sort())add('size-'+name+'-'+key,'family-'+name,'keep','keep',key);
}
for(const mode of ['qio','qout','dio','dout'])add('mode-'+mode,'family-ESP32',mode,'keep','keep');
for(const [id,src] of [['digest','family-ESP32'],['s3-digest','family-ESP32-S3'],['without-digest','no-digest'],['legacy','family-ESP8266'],['alignment0','alignment-16'],['alignment15','alignment-15'],['alignment4','alignment-4']])add(id,src,'qout','40m','4MB');
add('all-keep','family-ESP32','keep','keep','keep');
add('nonbootloader','family-ESP32','qio','80m','8MB',{address:0x10000});
add('unchanged','family-ESP32','dio','40m','4MB');
add('too-short','truncated-common');
add('bad-magic','bad-magic');
add('legacy-v2-skip','legacy-v2');
for(const id of ['corrupt-checksum','truncated-extended','truncated-segment-header','truncated-segment','truncated-checksum','truncated-digest','invalid-digest-flag','reject-nonzero-unaligned','reject-address-overflow','bad-checksum-and-truncated-digest']){
 add('invalid-'+id,id,'qio','80m','4MB',{candidate:{status:-3,reason:'reject invalid image explicitly; parser safety checks may be stricter'}});
}
add('digest-mismatch','invalid-digest-content','dio','40m','4MB',{candidate:{status:-4,reason:'reject invalid original digest even when parameter values match'}});
add('unsupported-frequency','family-ESP32','qio','not-supported','4MB');
add('unsupported-size','family-ESP32','qio','80m','9MB');
add('invalid-mode-outside-ts','family-ESP32','invalid-mode','40m','4MB',{candidate:{status:-5,reason:'reject invalid mode rather than JS undefined-to-byte coercion'}});
for(const c of cases){
 const input=Uint8Array.from(find(c.image).input);
 const backing=new Uint8Array(17+input.length+5).fill(0xa5);backing.set(input,17);
 const view=backing.subarray(17,17+input.length);
 const logs=[];
 const loader=new ESPLoader({transport:{getInfo:()=>'',trace:()=>{}},baudrate:115200,terminal:{clean:()=>{},writeLine:x=>logs.push(x),write:x=>logs.push(x)}});
 loader.chip=chips[c.chip];
 const old=console.warn;console.warn=()=>{};
 try{
  const updated=await loader._updateImageFlashParams(view,c.address,c.mode,c.frequency,c.size);
  if(updated!==view)c.original={status:1,output:[...updated]};
  else{
   let status=0;
   if(input.length<8)status=2;
   else if(c.address!==c.bootOffset)status=3;
   else if(c.mode==='keep'&&c.frequency==='keep'&&c.size==='keep')status=4;
   else if(input[0]!==0xe9)status=5;
   c.original={status,warning:logs.some(x=>x.includes('Warning:'))};
  }
 }catch(e){c.original={status:-5,error:e.name,message:e.message};}
 finally{console.warn=old;}
 if(!input.every((b,i)=>b===view[i])||backing.subarray(0,17).some(x=>x!==0xa5)||backing.subarray(17+input.length).some(x=>x!==0xa5))throw Error('original mutated input/backing');
}
console.log(JSON.stringify({upstream:pin,scope:'actual ESPLoader._updateImageFlashParams using fake transport, no hardware; chip map numeric resolution captured',cases}));
