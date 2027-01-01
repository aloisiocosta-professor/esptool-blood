// Translate the executable upstream baseline into differential ABI test vectors.
// This is a test-only oracle; never imported by the Blood candidate.
import {readFileSync} from 'node:fs';
const b=JSON.parse(readFileSync(process.argv[2]??new URL('../evidence/port-004-chip-profiles/baseline.json',import.meta.url),'utf8'));
const sizes=['256KB','512KB','1MB','2MB','2MB-c1','4MB','4MB-c1','8MB','16MB','32MB','64MB','128MB'];
const frequencies=['12m','16m','20m','24m','26m','40m','48m','80m'];
const stubFields=['entry','text_start','data_start','bss_start','text_length','data_length'];
const cases=[];
function numeric(c,k,key,arg,value){let expected=null;if(value!==null&&value!==undefined){const r=Buffer.alloc(4);r.writeUInt32LE(value);expected=r.toString('hex');} cases.push([c,k,key,arg,expected]);}
function text(c,k,key,arg,value){cases.push([c,k,key,arg,value===null||value===undefined?null:Buffer.from(value,'ascii').toString('hex')]);}
for(const [i,r] of b.roms.entries()){
 const c=i+1;
 for(const [k,f] of b.fields.entries())numeric(c,0,k,0,r.fields[f]);
 numeric(c,0,b.fields.length,0,null);numeric(c,0,0xffffffff,0,null);
 for(const [k,v] of r.memoryMap.entries()){numeric(c,1,k,0,v[0]);numeric(c,2,k,0,v[1]);text(c,3,k,0,v[2]);}
 numeric(c,1,r.memoryMap.length,0,null);numeric(c,2,r.memoryMap.length,0,null);text(c,3,r.memoryMap.length,0,null);
 for(const [k,s] of sizes.entries())numeric(c,4,k,0,r.flashSizes[s]);
 for(const [k,s] of frequencies.entries())numeric(c,5,k,0,r.flashFrequency[s]);
 numeric(c,4,sizes.length,0,null);numeric(c,5,frequencies.length,0,null);
 for(const s of r.stubs){
  const rev=s.revision??0;
  for(const [k,f] of stubFields.entries())numeric(c,6,k,rev,s.metadata?.[f]);
  text(c,7,0,rev,s.metadata?.text_sha256);text(c,7,1,rev,s.metadata?.data_sha256);
  numeric(c,6,stubFields.length,rev,null);text(c,7,2,rev,null);
 }
 // Deterministic arithmetic vectors include UINT32 max.
 for(const [k,[offset,size]] of b.eraseInputs.entries())numeric(c,8,offset,size,r.erase[k]);
 for(let n=0;n<256;n++)text(c,9,n,0,r.hex.slice(n*2,n*2+2));
 text(c,9,256,0,null);text(c,9,0xffffffff,0,null);
 numeric(c,10,0,0,null);numeric(c,-1,0,0,null);
}
// Index zero is unknown rather than the ESP32 image ID zero.
for(const c of [0,-1,16,2147483647,-2147483648])for(let k=0;k<=9;k++)numeric(c,k,0,0,null);
console.log(JSON.stringify(cases));
