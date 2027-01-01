// Execute actual ROM methods on synthetic immutable snapshots; no device or writes.
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.argv[2]??'../upstream'),filter=process.argv[3];
const families=['esp32c5','esp32c61','esp32e22','esp32p4','esp32s31','esp32s2','esp8266'];
if(!families.includes(filter))throw Error('expected a supported family filter');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream commit');
const {CHIP_DEFS}=await import(pathToFileURL(resolve(root,'lib/targets/index.js')));
const standard=['getChipDescription','getChipFeatures','readMac','getCrystalFreq','getPkgVersion','getChipRevision','getMajorChipVersion','getMinorChipVersion'];
const chip=CHIP_DEFS[filter],addresses=new Set();
const unsupported=standard.filter(m=>typeof chip[m]!=='function');
const methods=[...standard.filter(m=>typeof chip[m]==='function'),...(filter==='esp32p4'?['getStubJsonPath']:filter==='esp32c5'?['getCrystalFreqRomExpect']:[])];
let seed=(0x73435200+families.indexOf(filter))>>>0;
const startSeed=seed,next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
const discovery=[];
for(const v of [0,-1]){
 const byMethod={};
 for(const m of methods){
  const reads=[],infos=[],errors=[];
  const fake={transport:{baudrate:115200},debug(){},info(x){infos.push(x);},error(x){errors.push(x);},async readReg(a){reads.push(a>>>0);addresses.add(a>>>0);return v;}};
  await chip[m](fake);
  byMethod[m]={reads,infos,errors};
 }
 discovery.push({value:v>>>0,reads:byMethod});
}
const ordered=[...addresses].sort((a,b)=>a-b),cases=[];
async function record(label,values,baud,only=methods){
 const map=new Map(ordered.map((a,i)=>[a,values[i]===null?undefined:(values[i]??0)>>>0]).filter(([,v])=>v!==undefined));
 const results={};
 for(const method of only){
  const reads=[],infos=[],errors=[];
  const fake={transport:{baudrate:baud},debug(){},info(x){infos.push(x);},error(x){errors.push(x);},async readReg(a){
   reads.push(a>>>0);
   if(!addresses.has(a>>>0))throw Error('unseen register '+(a>>>0));
   if(!map.has(a>>>0))throw Error('missing register '+(a>>>0));
   return map.get(a>>>0)|0;
  }};
  try {const value=await chip[method](fake);results[method]={value,reads,infos,errors};}
  catch(e){if(!e.message.startsWith('missing register '))throw e;results[method]={error:e.message,reads,infos,errors};}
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
if(['esp32e22','esp8266','esp32c5'].includes(filter)){
 // Nominal 26/40 and unsupported warning thresholds, same unsigned domain.
 for(const [i,[baud,div]] of [[115200,225],[115200,226],[115200,234],[115200,286],[115200,347],[115200,355],[1000000,25],[1000000,27],[1000000,33],[1000000,34],[1000000,39],[1000000,41]].entries()){
  const values=ordered.map(a=>a===chip.UART_CLKDIV_REG?div:0);
  await record('crystal-'+i,values,baud,['getCrystalFreq']);
 }
}
// Targeted branch coverage beyond uniform one-hot and seeded observations.
const valuesFor=overrides=>ordered.map(a=>overrides[a]??0);
if(filter==='esp32c5')for(const div of [44,45,46,47,48,49,50])await record('45-48-threshold-'+div,valuesFor({[chip.UART_CLKDIV_REG]:div}),1000000,['getCrystalFreq']);
if(filter==='esp8266'){
 for(const selector of [0,1,2,127,255])await record('oui-selector-'+selector,valuesFor({0x3ff00050:0xab000000,0x3ff00054:selector*65536+0xcdef}),115200,['readMac']);
 await record('explicit-oui',valuesFor({0x3ff00050:0xab000000,0x3ff00054:0xcdef,0x3ff0005c:0x123456}),115200,['readMac']);
 for(const div of [50,52,54,66,67,78,80,82])await record('crystal-divider2-'+div,valuesFor({[chip.UART_CLKDIV_REG]:div}),1000000,['getCrystalFreq']);
}
if(filter==='esp32p4')for(const [major,minor] of [[0,0],[0,1],[1,15],[2,15],[3,0],[3,1],[7,15]]){
 const word=((major&4)<<21)|((major&3)<<4)|minor;
 await record('p4-revision-'+major+'-'+minor,valuesFor({[chip.EFUSE_BLOCK1_ADDR+8]:word}),115200,['getChipRevision','getStubJsonPath']);
}
if(filter==='esp32s2')for(const [flash,psram,cal] of [[0,0,0],[1,0,1],[2,0,2],[2,1,3],[0,1,4],[3,2,7]]){
 await record('s2-memory-'+flash+'-'+psram+'-'+cal,valuesFor({[chip.EFUSE_BLOCK1_ADDR+12]:(flash<<21)|(psram<<28),[chip.EFUSE_BLOCK2_ADDR+16]:cal<<4}),115200,['getChipDescription','getChipFeatures']);
}
const header={upstream:pin,unsupported,scope:'actual runtime ROM methods with stable fake readReg values; no device, temporal parity or writes',family:filter,seed:'0x'+startSeed.toString(16),addresses:ordered,discovery};
console.log(JSON.stringify(header).slice(0,-1)+',"cases":[\n'+cases.map(c=>JSON.stringify(c)).join(',\n')+'\n]}');
