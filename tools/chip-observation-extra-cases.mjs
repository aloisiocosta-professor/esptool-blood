// Test-only conversion of additional actual original ROM snapshot corpora.
// Uses the existing Blood FFI replay runners, not production JS logic.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve(process.argv[2]??'evidence/port-004-chip-observation-extra');
const families={esp32c2:7,esp32c6:8,esp32h2:12,esp32h21:13,esp32h4:15};
const methods=['getChipDescription','getChipFeatures','readMac','getCrystalFreq','getPkgVersion','getChipRevision','getMajorChipVersion','getMinorChipVersion'];
const cases=[];
for(const [key,chip] of Object.entries(families)){
 const original=JSON.parse(readFileSync(resolve(dir,key+'.json'),'utf8'));
 for(const c of original.cases){
  const input=Buffer.alloc(c.registers.length*8);
  for(const [i,[address,value]] of c.registers.entries()){input.writeUInt32LE(address,i*8);input.writeUInt32LE(value,i*8+4);}
  for(const [method,result] of Object.entries(c.results)){
   const kind=methods.indexOf(method);if(kind<0)throw Error('unknown method');
   let expected=-5;
   if(!result.error){
    const v=result.value;
    if(kind<=2)expected=Buffer.from(Array.isArray(v)?v.join('\n'):v,'ascii').toString('hex');
    else {const bytes=Buffer.alloc(kind===3?5:4);bytes.writeUInt32LE(v);if(kind===3)bytes[4]=result.infos.length?1:0;expected=bytes.toString('hex');}
   }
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
console.log(JSON.stringify(cases));
