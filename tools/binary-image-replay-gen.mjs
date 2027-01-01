import {readFileSync} from 'node:fs';
const d=JSON.parse(readFileSync(process.argv[2]??'evidence/port-004-binary/baseline.json','utf8'));
const bytes=x=>'['+Array.from(x).map(x=>x+'u8').join(',')+']';
const lines=['namespace esp_proto.tests.binary_image_replay_cases','// Generated from actual pinned upstream binary and Base64 recordings.'];
function array(x){lines.push('    let input = '+(x.length?bytes(x):'[0u8]'));return x.length?'input':'input[..0]';}
const fields=[['family','family','u8'],['version','version','u8'],['flash_mode','flashMode','u8'],['flash_size_freq','flashSizeFreq','u8'],['entrypoint','entrypoint','u32'],['wp_pin','wpPin','u8'],['chip_id','chipId','u8'],['min_rev','minRev','u8'],['min_rev_full','minRevFull','u16'],['max_rev_full','maxRevFull','u16'],['digest_state','digestState','u8'],['checksum','checksum','u8'],['checksum_end','checksumEnd','u64']];
for(const c of d.images){
 lines.push('', 'test "binary '+c.id+'" {');
 const arg=array(c.input),exp=c.candidate??c.original;
 if(exp.error) lines.push('    let got = try esp_proto.binary_image.parse_image('+arg+','+c.family+'u8)','    assert got is .Err(e) && e is .'+exp.error);
 else{
  lines.push('    let got = esp_proto.binary_image.parse_image('+arg+','+c.family+'u8)?');
  for(const [a,b,t] of fields)lines.push('    assert got.'+a+' == '+exp[b]+t);
  for(let j=0;j<3;j++)lines.push('    assert got.drive_config['+j+'] == '+exp.drives[j]+'u8');
  lines.push('    assert got.v2_count_unexpected == '+Boolean(exp.flags&1),'    assert got.v2_header_disagrees == '+Boolean(exp.flags&2),'    assert got.segments.len() == '+exp.segments.length+'u64');
  for(let j=0;j<exp.segments.length;j++){
   const s=exp.segments[j],q='got.segments['+j+']';
   lines.push('    assert '+q+'.address == '+s.address+'u32','    assert '+q+'.file_offset == '+s.fileOffset+'u64','    assert '+q+'.data_offset == '+s.dataOffset+'u64','    assert '+q+'.length == '+s.length+'u64','    assert '+q+'.include_checksum == '+s.includeChecksum);
  }
 }
 lines.push('}');
}
for(const c of d.base64){
 lines.push('', 'test "'+c.id+'" {');
 const arg=array(new TextEncoder().encode(c.input)),exp=c.original;
 if(exp.error)lines.push('    let got = try esp_proto.base64.decode('+arg+')','    assert got is .Err(e) && e is .InvalidBase64');
 else{
  lines.push('    let got = esp_proto.base64.decode('+arg+')?', '    assert got.len() == '+exp.data.length+'u64');
  if(exp.data.length)lines.push('    let expected = '+bytes(exp.data),'    for j in 0u64..'+exp.data.length+'u64 { assert got[j] == expected[j] }');
 }
 lines.push('}');
}
console.log(lines.join('\n'));
