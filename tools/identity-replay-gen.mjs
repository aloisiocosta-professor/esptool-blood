import {readFile} from 'node:fs/promises';
const b=JSON.parse(await readFile(new URL('../evidence/port-003-identity/baseline.json',import.meta.url),'utf8'));
const arr=(a,t)=>a.length?'['+a.map(x=>x+t).join(', ')+']':'[]';
const lines=['// generated from actual upstream identity and cache traces','namespace esp_proto.tests.identity_replay'];
for(const [kind,cases] of [['identity',b.identity],['cache',b.cache]])for(const c of cases){
 const writes=c.events.filter(e=>e.op==='write').map(x=>x.bytes);
 const events=c.events.map(e=>({flush:1,write:2,read:3,drain:4})[e.op]);
 lines.push('',`test "original ${kind}: ${c.id}" {`,`    let events: Vec<u8> = ${arr(events,'u8')}`,`    let write_bytes: Vec<u8> = ${arr(writes.flat(),'u8')}`,`    let write_sizes: Vec<u64> = ${arr(writes.map(x=>x.length),'u64')}`,
 `    let wire: Vec<u8> = ${arr(c.packets.flat(),'u8')}`,`    let lengths: Vec<u64> = ${arr(c.packets.map(x=>x.length),'u64')}`,`    let fail_at: Vec<u64> = ${arr(c.failAt,'u64')}`,
 '    let cache = esp_proto.identity.new_cache()','    defer esp_proto.identity.close_cache(move cache)','    let tx = [0u8; 64]','    let rx = [0u8; 64]',
 '    provide { Recorded(move events, move write_bytes, move write_sizes, move wire, move lengths, move fail_at) } {');
 if(kind==='identity'){
  const call='esp_proto.identity.identify(mut cache, mut tx, mut rx)';
  if(c.result.name){
   const method=c.id.startsWith('known-id')?'ById':c.id.startsWith('s2-inference')?'InferredS2':'ByMagic';
   lines.push(`        let r = ${call}?`,`        assert esp_proto.security.chip_name(r.chip) == "${c.result.name}" && r.method is .${method}`);
   if(c.id.startsWith('legacy-'))lines.push('        assert r.secure_download is .None'); // false upstream default is not evidence
   else lines.push(`        assert r.secure_download is .Some(v) && v == ${c.id==='s2-magic-secure'?true:c.result.secureDownloadMode}`);
  }else{
   const e=c.result.error;
   lines.push(`        let r = try ${call}`);
   if(e==='UnexpectedChipIdError')lines.push('        assert r is .Err(e) && e is .UnknownChipId(v) && v == 4294967295u32');
   else if(e==='UnexpectedChipMagicError')lines.push('        assert r is .Err(e) && e is .UnknownMagic(v) && v == 0x12345678u32');
   else lines.push(`        assert r is .Err(e) && e is .Session(s) && s is .${e==='UnsupportedCommandError'?'Unsupported':'Timeout'}`);
  }
 }else{
  for(let i=0;i<c.results.length;i++){
   if(c.clearAt===i)lines.push('        esp_proto.identity.clear_cache(mut cache)');
   const result=c.results[i],call=`esp_proto.identity.cached_security(mut cache, ${c.useCache[i]}, mut tx, mut rx)`;
   if(result.error)lines.push(`        let r${i} = try ${call}`,`        assert r${i} is .Err(e) && e is .Timeout`);
   else lines.push(`        let r${i} = ${call}?`,`        assert r${i}.flags == ${result.flags}u32 && r${i}.chip_id is .Some(id) && id == ${result.chipId}u32`);
  }
 }
 lines.push('        let _ = esp_proto.session.Transport.read(18446744073709551615u64, mut rx)?','    }','}');
}
console.log(lines.join('\n'));
