import {readFile} from 'node:fs/promises';
const baseline=JSON.parse(await readFile(new URL('../evidence/port-004-flash-transfer/baseline.json',import.meta.url),'utf8'));
const arr=(a,t)=>'['+(a.length?a:[0]).map(x=>x+t).join(', ')+']';
const l=['// Generated from recorded actual upstream simulated transfer events.','namespace esp_proto.tests.flash_transfer_replay'];
for(const c of baseline.cases){
 const kinds=[],args1=[],args2=[],lengths=[],wire=[];
 for(const e of c.events){
  kinds.push({flush:1,write:2,read:3,drain:4,sleep:5,progress:6}[e.type]);
  args1.push(e.timeout??e.ms??e.written??0);
  args2.push(e.result==='timeout'?1:e.total??0);
  lengths.push(e.bytes?.length??0);wire.push(...(e.bytes??[]));
 }
 const n=Math.ceil(c.raw.length/4)*4,prepared=[...c.raw,...Array(n-c.raw.length).fill(255)];
 const data=c.kind==='flow'?prepared:c.raw;
 l.push('',`test "upstream flash transfer ${c.id}" {`,
 `    let kinds: Vec<u8> = ${arr(kinds,'u8')}`,
 `    let a: Vec<u64> = ${arr(args1,'u64')}`,
 `    let b: Vec<u64> = ${arr(args2,'u64')}`,
 `    let lengths: Vec<u64> = ${arr(lengths,'u64')}`,
 `    let wire: Vec<u8> = ${arr(wire,'u8')}`,
 `    let ${c.kind==='control'?'_input':'input'} = ${arr(data,'u8')}`,
 '    let payload = [0u8;64]',
 '    let tx = [0u8;72]',
 '    let rx = [0u8;64]',
 `    provide { Records(move kinds,move a,move b,move lengths,move wire,${kinds.length}u64), FakeTransport, FakeHost } {`);
 if(c.kind==='control'){
  const start=`esp_proto.flash_transfer.start(${c.size}u64,${c.compsize}u64,8192u64,${c.block}u64,0u64,esp_proto.flash_plan.BeginMode {stub:${c.stub},compressed:true,extended:true},mut payload,mut tx,mut rx)`;
  if(c.result==='status'&&c.fail[0])l.push(`        let result = try ${start}`,`        assert result is .Err(e) && e is .Session(s) && s is .StatusFailed`);
  else {
   l.push(`        let plan = ${start}?`,`        assert plan.blocks==${Math.ceil(c.compsize/c.block)}u64`);
   const end=`esp_proto.flash_transfer.end(esp_proto.flash_transfer.EndMode {compressed:true,reboot:${c.reboot}},1234u64,mut payload,mut tx,mut rx)`;
   if(c.result==='ok')l.push(`        ${end}?`);
   else l.push(`        let result = try ${end}`,`        assert result is .Err(e) && e is .Session(s) && s is .ShortStatus`);
  }
  l.push('        Trace.done()','    }','}');continue;
 }
 const call=c.kind==='flow'?`esp_proto.flash_transfer.transfer_prepared(input[..${data.length}u64],8192u64,${c.block}u64,${n}u64,${c.stub},mut payload,mut tx,mut rx)`:`esp_proto.flash_transfer.send_block(input[..${data.length}u64],7u64,${c.block}u64,true,1234u64,mut payload,mut tx,mut rx)`;
 if(c.result==='ok'){
   const blocks=c.kind==='flow'?Math.ceil(n/c.block):0;
   const attempts=c.events.filter(e=>e.type==='write'&&(e.bytes[1]===3||e.bytes[1]===17)).length;
   l.push(`        let result = ${call}?`);
   if(c.kind==='flow')l.push(`        assert result.blocks==${blocks}u64 && result.written==${n}u64 && result.attempts==${attempts}u64`);
   else l.push(`        assert result==${attempts}u64`);
 }else l.push(`        let result = try ${call}`,`        assert result is .Err(e) && e is .Session(s) && s is .${{timeout:'Timeout',status:'StatusFailed',short:'ShortStatus'}[c.result]}`);
 l.push('        Trace.done()','    }','}');
}
console.log(l.join('\n'));
