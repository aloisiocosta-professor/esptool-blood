import {readFileSync} from 'node:fs';
const fixtures=JSON.parse(readFileSync('evidence/port-004-binary/baseline.json','utf8')).images;
const baseline=JSON.parse(readFileSync(process.argv[2]??'evidence/port-004-rewrite/baseline.json','utf8')).cases;
const bytes=x=>'['+x.map(x=>x+'u8').join(',')+']';
const selected=['digest','legacy','without-digest','alignment0','alignment15','alignment4','digest-mismatch','unsupported-frequency','invalid-truncated-digest','bad-magic','legacy-v2-skip','unchanged','all-keep'];
const errors={[-1]:'InputLimit',[-2]:'UnknownFamily',[-3]:'InvalidImage',[-4]:'DigestMismatch',[-5]:'InvalidParameters',[-6]:'ShortOutput'};
const outcomes={0:'Unchanged',1:'Changed',2:'TooShort',3:'NonBootloader',4:'Keep',5:'BadMagic'};
const lines=['namespace esp_proto.tests.image_rewrite_replay_cases','// Representative direct Blood cases selected from 219 actual upstream rewrite traces.'];
for(const id of selected){
 const c=baseline.find(x=>x.id===id),f=fixtures.find(x=>x.id===c.image),exp=c.candidate??c.original;
 lines.push('','test "rewrite '+id+'" {','    let input = '+bytes(f.input),'    let original = '+bytes(f.input),'    let out = [0xabu8; '+f.input.length+']','    let opts=esp_proto.image_rewrite.Options {family:'+c.family+'u8,address:'+c.address+'u32,boot_offset:'+c.bootOffset+'u32,mode:'+c.resolved.mode+',frequency:'+c.resolved.frequency+',size:'+c.resolved.size+'}');
 if(exp.status<0)lines.push('    let got=try esp_proto.image_rewrite.rewrite(input,opts,mut out)','    assert got is .Err(e) && e is .'+errors[exp.status]);
 else lines.push('    let got=esp_proto.image_rewrite.rewrite(input,opts,mut out)?','    assert got is .'+outcomes[exp.status]);
 if(exp.status===1){
  lines.push('    let expected = '+bytes(exp.output),'    for j in 0u64..'+exp.output.length+'u64 { assert out[j] == expected[j] }');
  if(f.family===1&&f.original.digestState===1)lines.push('    let parsed=esp_proto.binary_image.parse_image(out,1u8)?','    assert parsed.digest_state==1u8');
 }else lines.push('    for b in out {assert b==0xabu8}');
 lines.push('    for j in 0u64..'+f.input.length+'u64 { assert input[j] == original[j] }','}');
}
console.log(lines.join('\n'));
