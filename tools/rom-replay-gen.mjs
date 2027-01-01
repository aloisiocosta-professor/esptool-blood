/** Generate executable native replay tests from pinned original fixtures. */
import {readFile} from 'node:fs/promises';
const b=JSON.parse(await readFile(new URL('../evidence/port-003-rom/baseline.json',import.meta.url),'utf8'));
const arr=(a,t)=>'['+a.map(x=>x+t).join(', ')+']';
const text=['// generated from actual upstream SYNC/readReg; regenerate with tools/rom-replay-gen.mjs','namespace esp_proto.tests.rom_replay'];
for(const [kind,cases] of [['register',b.registers],['sync',b.sync]])for(const c of cases){
 const timeout=kind==='sync'?100:c.timeout;
 const write=c.events.find(x=>x.op==='write').bytes;
 const reads=c.events.filter(x=>x.op==='read').length;
 text.push('',`test "original ${kind} baseline: ${c.id}" {`,
  `    let expected: Vec<u8> = ${arr(write,'u8')}`,
  `    let wire: Vec<u8> = ${arr(c.packets.flat(),'u8')}`,
  `    let lengths: Vec<u64> = ${arr(c.packets.map(x=>x.length),'u64')}`,
  '    let tx = [0u8; 64]', '    let rx = [0u8; 64]',
  `    provide { Recorded(move expected, move wire, move lengths, ${timeout}u64, ${c.failAt}) } {`);
 const call=kind==='sync'?'esp_proto.rom.sync(mut tx, mut rx)':`esp_proto.rom.read_register(${c.address}u32, ${timeout}u64, mut tx, mut rx)`;
 if(c.result.error)text.push(`        let r = try ${call}`,'        assert r is .Err(e) && e is .Timeout');
 else if(kind==='register')text.push(`        let r = ${call}?`,`        assert r == ${c.result.value}`);
 else{
  text.push(`        let r = ${call}?`,`        assert r.reply.value == ${c.result.value} && r.stub_detected == ${c.stubDetected}`,`        assert r.reply.payload_length == ${c.result.bytes.length}u64`);
  for(let j=0;j<c.result.bytes.length;j++)text.push(`        assert rx[${8+j}] == ${c.result.bytes[j]}u8`);
 }
 text.push('        let count = esp_proto.session.Transport.read(18446744073709551615u64, mut rx)?',`        assert count == 2u64 && rx[0] == 2u8 && rx[1] == ${reads}u8`,'    }','}');
}
console.log(text.join('\n'));
