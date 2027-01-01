// Execute actual ROM methods on synthetic immutable snapshots; no device or writes.
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.argv[2]??'../upstream'),filter=process.argv[3];
const families=['esp32c2','esp32c6','esp32h2','esp32h21','esp32h4'];
if(!families.includes(filter))throw Error('expected a supported family filter');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream commit');
const {CHIP_DEFS}=await import(pathToFileURL(resolve(root,'lib/targets/index.js')));
const methods=['getChipDescription','getChipFeatures','readMac','getCrystalFreq','getPkgVersion','getChipRevision','getMajorChipVersion','getMinorChipVersion'];
const chip=CHIP_DEFS[filter],addresses=new Set();
let seed=(0x48214800+families.indexOf(filter))>>>0;
const startSeed=seed,next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
const discovery=[];
for(const v of [0,-1]){
 const byMethod={};
 for(const m of methods){
  const reads=[];
  const fake={transport:{baudrate:115200},debug(){},info(){},error(){throw Error('unexpected error call');},async readReg(a){reads.push(a>>>0);addresses.add(a>>>0);return v;}};
  await chip[m](fake);
  byMethod[m]=reads;
 }
 discovery.push({value:v>>>0,reads:byMethod});
}
const ordered=[...addresses].sort((a,b)=>a-b),cases=[];
async function record(label,values,baud,only=methods){
 const map=new Map(ordered.map((a,i)=>[a,values[i]===null?undefined:(values[i]??0)>>>0]).filter(([,v])=>v!==undefined));
 const results={};
 for(const method of only){
  const reads=[],infos=[];
  const fake={transport:{baudrate:baud},debug(){},info(x){infos.push(x);},error(){throw Error('unexpected error call');},async readReg(a){
   reads.push(a>>>0);
   if(!addresses.has(a>>>0))throw Error('unseen register '+(a>>>0));
   if(!map.has(a>>>0))throw Error('missing register '+(a>>>0));
   return map.get(a>>>0)|0;
  }};
  try {const value=await chip[method](fake);results[method]={value,reads,infos};}
  catch(e){if(!e.message.startsWith('missing register '))throw e;results[method]={error:e.message,reads,infos};}
 }
 cases.push({key:filter,label,baud,registers:[...map.entries()],results});
}
await record('all-zero',ordered.map(()=>0),115200);
await record('all-ones',ordered.map(()=>0xffffffff),115200);
await record('empty',ordered.map(()=>null),115200);
await record('mac-byte-pattern',ordered.map(a=>a===chip.MAC_EFUSE_REG?0x01234567:a===chip.MAC_EFUSE_REG+4?0xff89abcd:0),115200);
for(let bit=0;bit<32;bit++)await record('bit-'+bit,ordered.map(()=>2**bit),115200);
for(let i=0;i<64;i++)await record('seed-'+i,ordered.map(()=>next()),next());
for(let i=0;i<ordered.length;i++)await record('missing-'+ordered[i],ordered.map((_,j)=>i===j?null:0),115200);
if(filter==='esp32c2'){
 // Nominal 26/40 and unsupported warning thresholds, same unsigned domain.
 for(const [i,[baud,div]] of [[115200,225],[115200,226],[115200,234],[115200,286],[115200,347],[115200,355],[1000000,25],[1000000,27],[1000000,33],[1000000,34],[1000000,39],[1000000,41]].entries()){
  const values=ordered.map(a=>a===chip.UART_CLKDIV_REG?div:0);
  await record('crystal-'+i,values,baud,['getCrystalFreq']);
 }
}
const header={upstream:pin,scope:'actual runtime ROM methods with stable fake readReg values; no device, temporal parity or writes',family:filter,seed:'0x'+startSeed.toString(16),addresses:ordered,discovery};
console.log(JSON.stringify(header).slice(0,-1)+',"cases":[\n'+cases.map(c=>JSON.stringify(c)).join(',\n')+'\n]}');
