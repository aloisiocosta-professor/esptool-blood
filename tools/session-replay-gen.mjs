/** Generate candidate-native session replay tests directly from actual upstream fixtures. */
import {readFile} from 'node:fs/promises';
const baseline=JSON.parse(await readFile(new URL('../evidence/port-003-packets/baseline.json',import.meta.url),'utf8'));
const arr=(a,t)=>a.length?'['+a.map(x=>x+t).join(', ')+']':'[0'+t+']';
const text=['// generated from pinned original packet baseline; regenerate using tools/session-replay-gen.mjs','namespace esp_proto.tests.session_replay'];
for(const c of baseline.responses){
 text.push('',`test "actual readPacket baseline: ${c.id}" {`,
  `    let wire: Vec<u8> = ${arr(c.packets.flat(),'u8')}`,
  `    let lengths: Vec<u64> = ${arr(c.packets.map(x=>x.length),'u64')}`,
  '    let rx = [0u8; 64]',
  '    provide { Recorded(move wire, move lengths) } {');
 const call=`esp_proto.session.read_packet(${c.op===null?-1:c.op}, 123u64, mut rx)`;
 if(c.result.error)text.push(`        let r = try ${call}`,`        assert r is .Err(e) && e is .${c.result.error==='UnsupportedCommandError'?'Unsupported':'InvalidResponse'}`);
 else{
  text.push(`        let r = ${call}?`,`        assert r.value == ${c.result.value} && r.payload_length == ${c.result.bytes.length}u64 && r.reads == ${c.reads}u64`);
  for(let j=0;j<c.result.bytes.length;j++)text.push(`        assert rx[${8+j}] == ${c.result.bytes[j]}u8`);
 }
 text.push('        let stats = esp_proto.session.Transport.read(124u64, mut rx)?',`        assert stats == 2u64 && rx[0] == ${c.reads}u8 && rx[1] == ${c.drains}u8`,'    }','}');
}
console.log(text.join('\n'));
