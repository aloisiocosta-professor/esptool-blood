// Record actual original ROM methods on stable synthetic register snapshots.
// Loader provides only readReg, baudrate and logging. No device or writeReg.
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.argv[2]??'../upstream');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream commit');
const {CHIP_DEFS}=await import(pathToFileURL(resolve(root,'lib/targets/index.js')));
const cases=[];
let seed=0x435333;const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
const u32=x=>x>>>0;
for(const key of ['esp32','esp32s3','esp32c3']){
 const c=CHIP_DEFS[key];
 const esp32=key==='esp32',s3=key==='esp32s3';
 const base=esp32?c.EFUSE_RD_REG_BASE:c.MAC_EFUSE_REG;
 const address=esp32?[base+4,base+8,base+12,base+16,base+20,base+24,c.DR_REG_SYSCON_BASE+0x7c,c.UART_CLKDIV_REG]:
     [base,base+4,base+12,base+16,base+20,...(s3?[c.EFUSE_BLOCK2_ADDR+16]:[])];
 const methods=['getChipDescription','getChipFeatures','readMac','getCrystalFreq','getPkgVersion',...(esp32?['getChipRevision']:s3?['getMajorChipVersion','getMinorChipVersion']:['getChipRevision','getMajorChipVersion','getMinorChipVersion'])];
 async function record(label,values,baud,only=methods){
  const map=new Map(address.map((a,i)=>[a,values[i]===null?undefined:u32(values[i]??0)]).filter(([,v])=>v!==undefined));
  const results={};
  for(const method of only){
   const reads=[],infos=[];
   const loader={transport:{baudrate:baud},debug(){},info(x){infos.push(x);},error(){throw Error('unexpected error call');},async readReg(a){reads.push(a>>>0);if(!map.has(a>>>0))throw Error('missing register '+(a>>>0));return map.get(a>>>0)|0;}};
   try{
    const value=await c[method](loader);results[method]={value,reads,infos};
   }catch(e){
    if(!e.message.startsWith('missing register '))throw e;
    results[method]={error:e.message,reads,infos};
   }
  }
  cases.push({key,label,baud,registers:[...map.entries()],results});
 }
 await record('all-zero',address.map(()=>0),115200);
 await record('all-ones',address.map(()=>0xffffffff),115200);
 // Sweep package variants and specific feature fields; include unknown variants.
 for(let i=0;i<(esp32?16:8);i++){
   const values=address.map(()=>0);
   values[0]=0x01234567;values[1]=0xff89abcd;
   if(esp32){
     values[2]=u32(((i&7)<<9)|((i&8)?4:0)|((i&1)?1:0)|((i&2)?2:0)|((i&4)?0x3000:0)|0x4000|0x8000);
     values[3]=i<<8;values[4]=1<<20;values[5]=i&3;values[6]=0x80000000;values[7]=i%2?347:226;
   }else{
     values[2]=u32((i<<21)|(i<<27)|((i&7)<<18));
     values[3]=(i&7)|((i&3)<<3)|((i&3)<<7);
     values[4]=u32(((i&3)<<24)|((i&1)<<23));
     if(s3)values[5]=1;
   }
   await record('package-'+i,values,115200);
 }
 if(esp32){
   for(const [i,div] of [225,226,234,277,286,347,355].entries()){
     const values=address.map(()=>0);values[7]=div;await record('crystal-'+i,values,115200,['getCrystalFreq']);
   }
 }
 if(s3){
  const values=address.map(()=>0);values[2]=1<<24;values[4]=(1<<23)|(3<<24);values[5]=1;
  await record('eco0-minor-high-bit',values,115200);
 }
 for(let i=0;i<64;i++)await record('seed-'+i,address.map(()=>next()),next());
 for(let i=0;i<address.length;i++){const values=address.map(()=>0);values[i]=null;await record('missing-'+address[i],values,115200);}
}
const header={upstream:pin,scope:'actual ROM methods with deterministic stable synthetic readReg snapshots; no physical access, no timing parity',seed:'0x435333',families:['ESP32','ESP32-S3','ESP32-C3']};
const filter=process.argv[3];
if(filter&&!header.families.map(x=>x.replace('-','').toLowerCase()).includes(filter))throw Error('unknown family filter');
const records=filter?cases.filter(c=>c.key===filter):cases;
console.log(JSON.stringify({...header,filter:filter??null}).slice(0,-1)+',"cases":[\n'+records.map(c=>JSON.stringify(c)).join(',\n')+'\n]}');
