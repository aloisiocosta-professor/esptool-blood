// Test-only FFI oracle from the three recorded original ROM snapshot corpora.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve(process.argv[2]??'evidence/port-004-chip-observation');
const families={esp32:2,esp32s3:4,esp32c3:6};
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
   cases.push([chip,kind,c.baud,input.toString('hex'),expected,c.label]);
  }
 }
}
// Declared new fail-closed behavior; not attributed to original JS methods.
for(const chip of [2,4,6]){
 cases.push([chip,0,115200,'00',-3,'malformed-size']);
 cases.push([chip,0,115200,'00'.repeat(520),-3,'too-many-records']);
 cases.push([chip,0,115200,'00'.repeat(16),-4,'duplicate-register']);
 cases.push([chip,-1,115200,'',-1,'unknown-method']);
}
cases.push([2,6,115200,'',-1,'esp32-no-major'],[2,7,115200,'',-1,'esp32-no-minor'],[4,5,115200,'',-1,'s3-no-legacy-revision']);
// Profiles 7,8,12,13,15 are now covered by the extra-family oracle.
for(const chip of [0,1,3,5,9,10,11,14,16,-1])cases.push([chip,0,115200,'',-1,'unsupported-family']);
console.log(JSON.stringify(cases));
