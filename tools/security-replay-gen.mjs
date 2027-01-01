import {readFile} from 'node:fs/promises';
const b=JSON.parse(await readFile(new URL('../evidence/port-003-security/baseline.json',import.meta.url),'utf8'));
const arr=(a,t)=>a.length?'['+a.map(x=>x+t).join(', ')+']':'[0'+t+']';
let lines=['// generated from pinned actual upstream getSecurityInfo traces','namespace esp_proto.tests.security_replay'];
for(const c of b.security){
 lines.push('',`test "original security info: ${c.id}" {`,`    let wire: Vec<u8> = ${arr(c.packets.flat(),'u8')}`,`    let lengths: Vec<u64> = ${arr(c.packets.map(x=>x.length),'u64')}`,
 '    let tx = [0u8; 64]','    let rx = [0u8; 64]',`    provide { Recorded(move wire, move lengths, ${c.failAt}) } {`);
 if(c.result.info){
  const x=c.result.info;
  lines.push('        let r = esp_proto.security.get_security_info(mut tx, mut rx)?',`        assert r.flags == ${x.flags}u32 && r.flash_crypt_count == ${x.flashCryptCnt}u8`);
  for(let i=0;i<7;i++)lines.push(`        assert r.key_purposes[${i}] == ${x.keyPurposes[i]}u8`);
  if(x.chipId===null)lines.push('        assert r.chip_id is .None && r.api_version is .None');
  else lines.push(`        assert (r.chip_id is .Some(v) && v == ${x.chipId}u32) && (r.api_version is .Some(a) && a == ${x.apiVersion}u32)`);
  let bit=0;for(const flag of Object.values(x.parsedFlags))lines.push(`        assert esp_proto.security.flag_set(r.flags, ${bit++}u8) == ${flag}`);
 }else{
  const e=c.result.error==='UnsupportedCommandError'?'Unsupported':c.result.message==='synthetic timeout'?'Timeout':'ShortStatus';
  lines.push('        let r = try esp_proto.security.get_security_info(mut tx, mut rx)',`        assert r is .Err(e) && e is .${e}`);
 }
 const count=k=>c.events.filter(x=>x.op===k).length;
 lines.push('        let stats = esp_proto.session.Transport.read(18446744073709551615u64, mut rx)?',`        assert stats == 4u64 && rx[0] == ${count('flush')}u8 && rx[1] == ${count('write')}u8 && rx[2] == ${count('read')}u8 && rx[3] == ${count('drain')}u8`,'    }','}');
}
console.log(lines.join('\n'));
