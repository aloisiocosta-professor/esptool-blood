// Declarative source-only generator. Values from the pinned executable upstream
// snapshot, not from product marketing or hardware assumptions.
import {readFileSync} from 'node:fs';
const b=JSON.parse(readFileSync(process.argv[2]??new URL('../evidence/port-004-chip-profiles/baseline.json',import.meta.url),'utf8'));
const names=['Esp8266','Esp32','Esp32S2','Esp32S3','Esp32S31','Esp32C3','Esp32C2','Esp32C6','Esp32C61','Esp32C5','Esp32E22','Esp32H2','Esp32H21','Esp32P4','Esp32H4'];
if(b.roms.length!==names.length || !b.roms.every((r,i)=>r.key===names[i].toLowerCase()))throw Error('profile order changed');
const source=['// Generated from pinned actual esptool-js runtime objects; see evidence/port-004-chip-profiles.','// Do not infer hardware capability from these constants.','namespace esp_proto.chip_profile_data',''];
const line=x=>source.push(x);
const num=n=>n===null?'.None':'.Some('+n+'u32)';
const str=x=>JSON.stringify(x);
const chipType='esp_proto.security.Chip';
function genField(name,entries,ret,defaultVal){
 line('pub fn '+name+'(chip: '+chipType+', index: u32) -> '+ret+' {');
 line('    match chip {');
 for(const [i,row] of entries.entries()){
   const expr=row.map(([k,v])=>k+'u32 => '+v+',').join(' ');
   line('        .'+names[i]+' => match index { '+expr+' _ => '+defaultVal+' },');
 }
 line('        .Unknown => '+defaultVal+',');line('    }');line('}');line('');
}
line('// Field indices: '+b.fields.map((f,i)=>i+'='+f).join(', '));
genField('raw_field',b.roms.map(r=>b.fields.flatMap((f,i)=>r.fields[f]===null?[]:[[i,num(r.fields[f])]])),'Option<u32>','.None');
const sizeKeys=['256KB','512KB','1MB','2MB','2MB-c1','4MB','4MB-c1','8MB','16MB','32MB','64MB','128MB'];
const freqKeys=['12m','16m','20m','24m','26m','40m','48m','80m'];
function genMap(name,keyName,keys,prop){
 line('pub fn '+keyName+'(index: u32) -> str {');
 line('    match index { '+keys.map((k,i)=>i+'u32 => '+str(k)+',').join(' ')+' _ => "", }');line('}');line('');
 genField(name,b.roms.map(r=>keys.flatMap((k,i)=>Object.hasOwn(r[prop],k)?[[i,num(r[prop][k])]]:[])),'Option<u32>','.None');
}
genMap('raw_size_code','size_key',sizeKeys,'flashSizes');
genMap('raw_frequency_code','frequency_key',freqKeys,'flashFrequency');
genField('raw_region_start',b.roms.map(r=>r.memoryMap.map((v,i)=>[i,num(v[0])])),'Option<u32>','.None');
genField('raw_region_end',b.roms.map(r=>r.memoryMap.map((v,i)=>[i,num(v[1])])),'Option<u32>','.None');
genField('raw_region_name',b.roms.map(r=>r.memoryMap.map((v,i)=>[i,str(v[2])])),'str','""');
const stubFields=['entry','text_start','data_start','bss_start','text_length','data_length'];
const stubHash=['text_sha256','data_sha256'];
// P4 revision 1..299 uses distinct pinned stub. Revision 0/default and >=300 uses generic.
function genStub(name,fields,format,ret,defaultVal){
 line('pub fn '+name+'(chip: '+chipType+', revision: u32, index: u32) -> '+ret+' {');
 const p4=b.roms.find(r=>r.key==='esp32p4');
 const expr=(d)=>'match index { '+fields.flatMap((f,i)=>d?.[f]===null||d?.[f]===undefined?[]:[i+'u32 => '+format(d[f])+',']).join(' ')+' _ => '+defaultVal+' }';
 line('    if chip is .Esp32P4 && revision > 0u32 && revision < 300u32 { return '+expr(p4.stubs.find(s=>s.revision===1).metadata)+' }');
 line('    match chip {');
 for(const [i,r] of b.roms.entries())line('        .'+names[i]+' => '+expr(r.stubs.find(s=>s.revision===null).metadata)+',');
 line('        .Unknown => '+defaultVal+',');line('    }');line('}');line('');
}
genStub('raw_stub_field',stubFields,num,'Option<u32>','.None');
genStub('raw_stub_hash',stubHash,str,'str','""');
console.log(source.join('\n').trimEnd());
