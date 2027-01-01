import {readFile} from 'node:fs/promises';
const baseline=JSON.parse(await readFile(new URL('../evidence/port-004-compressed-progress/transport-baseline.json',import.meta.url),'utf8'));
const arr=(a,t)=>'['+(a.length?a:[0]).map(x=>x+t).join(', ')+']';
const pure=['// Generated from actual pinned writeFlash compressed progress.','namespace esp_proto.tests.flash_progress_cases'];
const transfer=['// Generated from actual pinned writeFlash compressed transport traces.','namespace esp_proto.tests.flash_progress_transfer_cases'];
for(const c of baseline.cases){
 const header=[
  '    let stream_bytes=std.bytes.Bytes.new()',
  `    let _=stream_bytes.push_hex_decoded("${c.compressedHex}")?`,
  '    let stream=std.bytes.Bytes.into_vec(move stream_bytes)',
  '    let input: Vec<u8> = []',
  ...(c.pattern==='random'||c.pattern==='mixed'?[`    let seed=${c.seed}u64`]:[]),
  `    for ${c.pattern==='zero'||c.pattern==='random'?'_i':'i'} in 0u64..${c.n}u64 {`,
 ];
 if(c.pattern==='random'||c.pattern==='mixed'){
  header.push('        seed=(seed*1664525u64+1013904223u64)%4294967296u64');
  header.push(c.pattern==='random'?'        input.push((seed>>24u64).to_u8())':'        input.push(if i%128u64<100u64{42u8}else{(seed>>24u64).to_u8()})');
 }else header.push(c.pattern==='zero'?'        input.push(0u8)':'        input.push((i&255u64).to_u8())');
 header.push('    }',`    while input.len()<${c.preparedSize}u64 {input.push(255u8)}`);
 const counts=c.progress.slice(1).map(e=>e.written);
 pure.push('',`test "pako progress ${c.id}" {`,...header,`    let expected:Vec<u64> = ${arr(counts,'u64')}`,
 `    let result=esp_proto.flash_progress.preflight(input,stream,${c.block}u64)?`,
 '    assert result.counts.len()==expected.len()','    for i in 0u64..expected.len(){assert result.counts[i]==expected[i]}','}');
 const kinds=[],args1=[],args2=[],lengths=[],wire=[];
 for(const e of c.events){
  kinds.push({flush:1,write:2,read:3,drain:4,sleep:5,progress:6}[e.type]);
  args1.push(e.timeout_us!==undefined?Math.ceil(e.timeout_us/1000):e.ms??e.written??0);
  args2.push(e.total??0);
  const bytes=e.wireHex?[...Buffer.from(e.wireHex,'hex')]:[];
  lengths.push(bytes.length);wire.push(...bytes);
 }
 transfer.push('',`test "compressed native replay ${c.id}" {`,...header,
 `    let kinds:Vec<u8>=${arr(kinds,'u8')}`,
 `    let a:Vec<u64>=${arr(args1,'u64')}`,
 `    let b:Vec<u64>=${arr(args2,'u64')}`,
 `    let lengths:Vec<u64>=${arr(lengths,'u64')}`,
 '    let wire_bytes=std.bytes.Bytes.new()',
 `    let _=wire_bytes.push_hex_decoded("${Buffer.from(wire).toString('hex')}")?`,
 '    let wire=std.bytes.Bytes.into_vec(move wire_bytes)',
 '    let payload=[0u8;1024]','    let tx=[0u8;1032]','    let rx=[0u8;64]',
 `    provide { esp_proto.tests.flash_transfer_replay.Records(move kinds,move a,move b,move lengths,move wire,${kinds.length}u64), esp_proto.tests.flash_transfer_replay.FakeTransport, esp_proto.tests.flash_transfer_replay.FakeHost } {`,
 `        let result=esp_proto.flash_progress.transfer_compressed(input,stream,8192u64,${c.block}u64,esp_proto.flash_plan.BeginMode {stub:${c.stub},compressed:true,extended:true},mut payload,mut tx,mut rx)?`,
 `        assert result.blocks==${c.blocks.length}u64 && result.written==${c.preparedSize}u64 && result.attempts==${c.blocks.length}u64`,
 '        esp_proto.tests.flash_transfer_replay.Trace.done()','    }','}');
}
if(process.argv[2]==='native')console.log(transfer.join('\n'));
else console.log(pure.join('\n'));
