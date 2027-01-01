/** Generate Blood fake-register expectations from retained actual upstream traces.
 * No real transport; address zero is hardened visibly, not concealed by matching the oracle.
 */
import {readFileSync} from 'node:fs';
const source=JSON.parse(readFileSync(process.argv[2]??'evidence/port-003-flash-read/baseline.json','utf8'));
if(source.upstream!=='a7d2f6ff48eafa1a51b13986d9ea4a975e565912'||source.spi.length!==25)throw Error('wrong baseline');
const extra=JSON.parse(readFileSync(process.argv[3]??'evidence/port-003-spi-read/extra-baseline.json','utf8'));
if(extra.upstream!==source.upstream||extra.spi.length!==45||extra.sizes.length!==256)throw Error('wrong extra baseline');
const chips=['esp8266','esp32','esp32s2','esp32s3','esp32s31','esp32c3','esp32c2','esp32c6','esp32c61','esp32c5','esp32e22','esp32h2','esp32h21','esp32p4','esp32h4'];
const arr=(items,type)=>'['+items.map(x=>x+type).join(', ')+']';
let cases='// Generated from actual pinned upstream, plus explicit zero-address correction.\nnamespace esp_proto.tests.spi_read_replay\n';
for(const c of [...source.spi,...extra.spi]){
 let events=c.events.slice();
 if(c.command===0x5a&&c.address===0){
   const w0=events.findIndex(e=>e.op==='writeReg'&&e.address===c.profile.base+c.profile.w0);
   if(w0<0)throw Error('baseline W0 absent');
   events.splice(w0,0,{op:'writeReg',address:c.profile.base+4,value:0});
 }
 const cmd=c.command??0x9f,readBits=c.readBits??24;
 const addr=c.address===undefined?'.None':'.Some('+c.address+'u32)';
 cases+='\ntest "SPI original '+c.id+'" {\n';
 cases+='    let kinds:Vec<u8> = '+arr(events.map(e=>e.op==='readReg'?1:2),'u8')+'\n';
 cases+='    let addresses:Vec<u32> = '+arr(events.map(e=>e.address>>>0),'u32')+'\n';
 cases+='    let values:Vec<u32> = '+arr(events.map(e=>e.value>>>0),'u32')+'\n';
 cases+='    provide { Records(move kinds,move addresses,move values,'+events.length+'u64,-1), FakeRegisters } {\n';
 let invocation='esp_proto.spi_read.execute('+(chips.indexOf(c.chip)+1)+','+cmd+'u32,'+(c.input?.length??0)+'u64,'+readBits+'u32,'+addr+','+(c.addressLen??0)+'u32,'+(c.dummyLen??0)+'u32)';
 if(c.result.error){
   const error=c.id==='read-too-many-bits'?'ReadBits':c.id==='write-length-preflight'?'WriteLength':'BusyTimeout';
   cases+='        let outcome=try '+invocation+'\n        assert outcome is .Err(e) && e is .'+error+'\n';
 }else{
   cases+='        let outcome='+invocation+'?\n        assert outcome=='+(c.status>>>0)+'u32\n';
   if(c.method==='detectFlashSize'){
     if(c.result.value===null)cases+='        let size=esp_proto.spi_read.size_name(outcome)\n        assert size is .None\n';
     else cases+='        let size=esp_proto.spi_read.size_name(outcome)\n        assert size is .Some(name) && name=="'+c.result.value+'"\n';
   }
 }
 cases+='        Trace.done()\n    }\n}\n';
}
// Generate failure injection at every event of the real esp32s3 read-id successful trace.
const c=source.spi.find(x=>x.id==='jedec-esp32s3');
for(let i=0;i<c.events.length;i++){
 const events=c.events.slice(0,i+1);
 cases+='\ntest "SPI mock fault event '+i+'" {\n';
 cases+='    let kinds:Vec<u8> = '+arr(events.map(e=>e.op==='readReg'?1:2),'u8')+'\n';
 cases+='    let addresses:Vec<u32> = '+arr(events.map(e=>e.address>>>0),'u32')+'\n';
 cases+='    let values:Vec<u32> = '+arr(events.map(e=>e.value>>>0),'u32')+'\n';
 cases+='    provide { Records(move kinds,move addresses,move values,'+events.length+'u64,'+i+'), FakeRegisters } {\n';
 cases+='        let outcome=try esp_proto.spi_read.read_flash_id(4)\n        assert outcome is .Err(e) && e is .'+(i<2?'PreRead':'RecoveryRequired')+'(reason) && reason is .Io\n';
 cases+='        Trace.done()\n    }\n}\n';
}
for(const [i,c] of extra.sizes.entries()){
 if(i%16===0)cases+='\ntest "SPI pure original size code group '+(i/16)+'" {\n';
 cases+='    let r'+i+'=esp_proto.spi_read.size_name('+c.raw+'u32)\n';
 cases+='    assert r'+i+' is .'+(c.value===null?'None':'Some(n'+i+') && n'+i+'=="'+c.value+'"')+'\n';
 if(i%16===15)cases+='}\n';
}
process.stdout.write(cases);
