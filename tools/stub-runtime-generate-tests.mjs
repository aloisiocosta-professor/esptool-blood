// Generate ephemeral local native tests against actual pinned upstream trace.
// Raw vendor bytes/base64 never committed, used only in temporary test source.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const upstream=resolve(process.argv[2]??'../upstream');
const baselinePath=resolve(process.argv[3]??'evidence/port-004-stub-orchestration/baseline.json');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('upstream SHA');
const lock=JSON.parse(readFileSync(resolve(upstream,'package-lock.json'))).packages['node_modules/esp-flasher-stub'];
const installed=JSON.parse(readFileSync(resolve(upstream,'node_modules/esp-flasher-stub/package.json')));
const integrity='sha512-EzT5sZXggqUB+yHeSPhKXKfmpzSaTtND7xbBEO19JTDnIfOhT6LA/yKYDmD12IDd6ZCGBpCb7pp15i3VXgqmNw==';
if(lock.version!=='1.5.0'||lock.integrity!==integrity||installed.version!==lock.version||installed.license!=='Apache-2.0 OR MIT'||!existsSync(resolve(upstream,'node_modules/esp-flasher-stub/LICENSE-APACHE'))||!existsSync(resolve(upstream,'node_modules/esp-flasher-stub/LICENSE-MIT')))throw Error('dependency pin/license');
const baselineBytes=readFileSync(baselinePath), digest=createHash('sha256').update(baselineBytes).digest('hex');
if(digest!=='302db98624fcb294abc13e6b51cd5e4bb274fad595affeab3ccb5f5ef5d69b2b')throw Error('unexpected original trace SHA');
const cases=JSON.parse(baselineBytes).cases;
if(cases.length!==18)throw Error('trace inventory');
const directEnd=cases.find(c=>c.option.id==='direct-mem-finish-zero')?.events.find(e=>e.op==='command');
const directBlock=cases.find(c=>c.option.id==='direct-mem-block')?.events.find(e=>e.op==='command');
if(directEnd?.opcode!==6||JSON.stringify(directEnd.header)!=='[1,0]'||directEnd.timeout!==200||directBlock?.opcode!==7||JSON.stringify(directBlock.header)!=='[4,11,0,0]'||directBlock.timeout!==3000||directBlock.checksum!==17)throw Error('direct descriptor baseline mismatch');
const {getStubJsonByChipName}=await import(pathToFileURL(resolve(upstream,'lib/stubFlasher.js')));
const s3=await getStubJsonByChipName('ESP32-S3',0);
const p4=await getStubJsonByChipName('ESP32-P4',0);
const p4rev=await getStubJsonByChipName('ESP32-P4',299);
if(!s3||!p4||!p4rev)throw Error('pinned assets unavailable');
const W='esp_proto.stub_runtime', T='esp_proto.tests.stub_runtime';
const a=(values,suffix)=>`[${values.length?values.map(x=>`${x}${suffix}`).join(','):' '}]`;
const vectors=[['commands','u8'],['header','u32'],['sizes','u64'],['checksums','i32'],['timeouts','u64'],['digests','u8']];
const traceEvents=c=>c.events.filter(e=>e.op==='command');
function trace(c){const events=traceEvents(c); return {commands:events.map(e=>e.opcode),header:events.flatMap(e=>[...e.header,...Array(4-e.header.length).fill(0)]),sizes:events.map(e=>e.length),checksums:events.map(e=>e.checksum),timeouts:events.map(e=>e.timeout),digests:events.flatMap(e=>[...Buffer.from(e.dataSha256,'hex')])};}
const generated=[];
let out=`namespace esp_proto.tests.stub_runtime_generated\n\n// TEMPORARY local pinned test fixtures; never commit or upload this file.\n`;
for(const [name,stub] of [['s3',s3],['p4',p4],['p4rev',p4rev]]){
 for(const k of ['text','data']){
   const v=stub[k]; if(!/^[A-Za-z0-9+/=\r\n]+$/.test(v))throw Error('invalid asset alphabet');
   out+=`fn ${name}_${k}()->Vec<u8> fails {esp_proto.base64.DecodeError} {\n let encoded=${JSON.stringify(v)}\n let bytes=std.text.into_bytes(move encoded)\n esp_proto.base64.decode(bytes.view_of())?\n}\n`;
 }
}
function declarations(c){const tr=trace(c);return vectors.map(([name,type])=>`let ${name}:Vec<${type}>=${a(tr[name],type==='i32'?'':type)}`).join('\n ');}
function provider({raw=[79,72,65,73],mode=0,token=0,cleanup=false,stale=0}={}){
 return `let raw:Vec<u8>=${a(raw,'u8')}\n provide {${T}.Records(${vectors.map(([n])=>'move '+n).join(',')},move raw,${mode}u8,${token}u32,${cleanup},${stale}u32),${T}.FakeHost}`;
}
function checkRecovery(cause,cleanup=false){return `assert result is .Err(e) && e is .RecoveryRequired(r) && ${cause} && ${cleanup?'r.cleanup is .Some(x) && x is .Io':'r.cleanup is .None'}`;}
for(const c of cases){const o=c.option;if(o.method)continue;
 const ev=traceEvents(c), read=c.events.find(e=>e.op==='read');
 let port=o.id==='s3-uart'?'.Other':o.id==='s3-jtag'?'.Jtag':o.id==='s3-otg'||o.id==='already-stub'?'.Otg':'.MissingIds';
 let mode=o.failOpcode||o.readError?1:0,token=o.failOpcode?ev.length:o.readError?ev.length+1:0;
 let raw=[...Buffer.from(o.greeting??'OHAI')];
 let assert='',retire=0;
 if(o.secure)assert='assert result is .Err(e) && e is .Rejected(p) && p is .Secure';
 else if(o.chip)assert=`assert result is .Err(e) && e is .Rejected(p) && p is .Guard(g) && g is .${o.chip==='unknown'?'UnknownChip':'MissingStub'}`;
 else if(c.result.error){retire=1;assert=checkRecovery(o.readError?'r.cause is .Host(h) && h is .Timeout':o.failOpcode?'r.cause is .Host(h) && h is .StatusFailed':'r.cause is .BadGreeting');}
 else assert=`assert result is .Ok(v) && v.commands==${ev.length}u32 && v.already_running==${!!o.sync} && v.ram_block==${c.result.ramBlock}u32 && v.flash_block==${c.result.flashBlock}u32 && v.epoch==7u64 && v.operation==19u64`;
 generated.push(o.id);
 out+=`\ntest "stub oracle ${o.id}" {\n let req=${T}.standard_request()\n req.port=${port}\n req.security=${o.secure?'.Secure':'.Unsecured'}\n req.verified_running_stub=${!!o.sync}\n req.chip=${o.chip==='unknown'?'.Unknown':o.chip==='esp32e22'?'.Esp32E22':'.Esp32S3'}\n let text=s3_text()?\n let data=s3_data()?\n let scratch=[0u8;6160]\n ${declarations(c)}\n ${provider({raw,mode,token})} {\n let result=try ${W}.run(req,text.view_of(),data.view_of(),mut scratch)\n ${assert}\n ${T}.Trace.done(${ev.length+(read?1:0)}u32,${retire}u32)\n }\n}\n`;
}
const normal=cases.find(c=>c.option.id==='s3-uart');
const total=traceEvents(normal).length+1;
for(const mode of [1,2,3,4,5]){
 const cleanup=mode===1;
 // All phases include every begin, text/data block, finish and greeting.
 for(let token=1;token<=total;token++){
  const cause=mode===1?(token===total?'r.cause is .Host(h) && h is .Timeout':'r.cause is .Host(h) && h is .StatusFailed'):mode===3?'r.cause is .Stale':'r.cause is .UnexpectedAck';
  out+=`\ntest "stub adversarial mode${mode} token${token}" {\n let req=${T}.standard_request()\n let text=s3_text()?\n let data=s3_data()?\n let scratch=[0u8;6160]\n ${declarations(normal)}\n ${provider({mode,token,cleanup})} {\n let result=try ${W}.run(req,text.view_of(),data.view_of(),mut scratch)\n ${checkRecovery(cause,cleanup)}\n ${T}.Trace.done(${token}u32,1u32)\n }\n}\n`;
 }
}
for(const [id,raw] of [['short',[79,72,65]],['oversize',[79,72,65,73,33,33]]]){
 out+=`\ntest "stub adversarial greeting ${id}" {\n let req=${T}.standard_request()\n let text=s3_text()?\n let data=s3_data()?\n let scratch=[0u8;6160]\n ${declarations(normal)}\n ${provider({raw})} {\n let result=try ${W}.run(req,text.view_of(),data.view_of(),mut scratch)\n ${checkRecovery('r.cause is .BadGreeting')}\n ${T}.Trace.done(${total}u32,1u32)\n }\n}\n`;
}
for(const id of ['stale-before','stale-between','short-scratch','mutated-text','mutated-data']){
 const lim=id==='short-scratch'?6159:6160;
 const mutation=id==='mutated-text'?'text[0]=text[0]^1u8':id==='mutated-data'?'data[0]=data[0]^1u8':'';
 const assertion=id.startsWith('stale-')?'e is .StaleBeforeEffect':id==='short-scratch'?'e is .Rejected(p) && p is .ShortScratch':'e is .Rejected(p) && p is .HashMismatch';
 out+=`\ntest "stub adversarial ${id}" {\n let req=${T}.standard_request()\n let text=s3_text()?\n let data=s3_data()?\n ${mutation}\n let scratch=[0u8;${lim}]\n ${declarations(normal)}\n ${provider({stale:id==='stale-before'?1:id==='stale-between'?2:0})} {\n let result=try ${W}.run(req,text.view_of(),data.view_of(),mut scratch)\n assert result is .Err(e) && ${assertion}\n ${T}.Trace.done(0u32,0u32)\n }\n}\n`;
}
out+=`\ntest "stub adversarial actual P4 generic revision authenticated" {\n let req=${T}.standard_request()\n req.chip=.Esp32P4\n let text=p4_text()?\n let data=p4_data()?\n let modern=${W}.plan(req,text.view_of(),data.view_of())?\n assert modern.metadata.text_start==0x4ff50000u32\n req.revision=299u32\n let a=try ${W}.plan(req,text.view_of(),data.view_of())\n assert a is .Err(_)\n let oldtext=p4rev_text()?\n let olddata=p4rev_data()?\n let legacy=${W}.plan(req,oldtext.view_of(),olddata.view_of())?\n assert legacy.metadata.text_start==0x4ff10000u32\n}\n`;
const path=resolve('tests/stub_runtime_local_generated.blood');
writeFileSync(path,out,{flag:'wx'});
console.log(JSON.stringify({upstream:pin,dependency:{version:lock.version,integrity,license:installed.license},originalTraceSha256:digest,originalCases:cases.length,nativeOracles:generated.length,directDescriptors:2,additionalNativeAdversarial:5*total+2+5+1,generatedTestSource:'temporary source; never commit/upload vendor bytes; local compiler cache not a distribution artifact',scope:'fake host, compiled Blood; no hardware/physical provider'},null,2));
