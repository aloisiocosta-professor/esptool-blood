// Test-only conversion of remaining actual original ROM snapshot corpora.
// Uses the existing Blood FFI replay runners, not production JS logic.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve(process.argv[2]??'evidence/port-004-chip-observation-remaining');
const families={esp32c5:10,esp32c61:9,esp32e22:11,esp32p4:14,esp32s31:5,esp32s2:3,esp8266:1};
const methods=['getChipDescription','getChipFeatures','readMac','getCrystalFreq','getPkgVersion','getChipRevision','getMajorChipVersion','getMinorChipVersion','getStubJsonPath','getCrystalFreqRomExpect'];
const cases=[];let intentionalUnknownOUI=0;let sourceOutcomes=0;
for(const [key,chip] of Object.entries(families)){
 const original=JSON.parse(readFileSync(resolve(dir,key+'.json'),'utf8'));
 for(const c of original.cases){
  const input=Buffer.alloc(c.registers.length*8);
  for(const [i,[address,value]] of c.registers.entries()){input.writeUInt32LE(address,i*8);input.writeUInt32LE(value,i*8+4);}
  for(const [method,result] of Object.entries(c.results)){
   sourceOutcomes++;const kind=methods.indexOf(method);if(kind<0)throw Error('unknown method');
   let expected=-5;
   if(!result.error){
    const v=result.value;
    if(kind<=2||kind===8)expected=Buffer.from(Array.isArray(v)?v.join('\n'):v,'ascii').toString('hex');
    else {const bytes=Buffer.alloc(kind===3?5:4);bytes.writeUInt32LE(v);if(kind===3)bytes[4]=result.infos.length?1:0;expected=bytes.toString('hex');}
   }
   if(result.errors.includes("Unknown OUI")){if(key!=="esp8266"||kind!==2)throw Error("unexpected OUI diagnostic");expected=-6;intentionalUnknownOUI++;}
   cases.push([chip,kind,c.baud,input.toString('hex'),expected,key+'/'+c.label]);
  }
 }
}
// Newly specified fail-closed behavior; not attributed to original JS methods.
for(const chip of Object.values(families)){
 cases.push([chip,0,115200,'00',-3,'malformed-size']);
 cases.push([chip,0,115200,'00'.repeat(520),-3,'too-many-records']);
 cases.push([chip,0,115200,'00'.repeat(16),-4,'duplicate-register']);
 cases.push([chip,-1,115200,'',-1,'unknown-method']);
}
for(const kind of [4,5,6,7,8,9])cases.push([1,kind,115200,'',-1,'unsupported-method-esp8266']);
for(const chip of Object.values(families)){if(chip!==14&&chip!==1)cases.push([chip,8,115200,'',-1,'unsupported-stub-path']);if(chip!==10&&chip!==1)cases.push([chip,9,115200,'',-1,'unsupported-crystal-expected']);}
if(sourceOutcomes!==5728||intentionalUnknownOUI!==3)throw Error('unexpected source/diagnostic count');
console.error(JSON.stringify({sourceOutcomes,intentionalUnknownOUI,guardCases:cases.length-sourceOutcomes}));
console.log(JSON.stringify(cases));
