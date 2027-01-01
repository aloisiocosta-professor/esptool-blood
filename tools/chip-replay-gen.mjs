import {readFile} from 'node:fs/promises';
const b=JSON.parse(await readFile(new URL('../evidence/port-003-security/baseline.json',import.meta.url),'utf8'));
const lines=['// generated from pinned upstream ROM lookup and flags','namespace esp_proto.tests.chip_replay',''];
for(const [category,data] of [['by_id',b.byId],['by_magic',b.byMagic]])for(const c of data){
 const value=c.id??c.magic;
 lines.push(`test "${category} ${value}" {`,`    let chip = esp_proto.security.${category}(${value}u32)`,`    assert esp_proto.security.chip_name(chip) == "${c.name??''}"`,'}');
}
for(const c of b.flags){
 lines.push(`test "flag bits ${c.value}" {`);
 let bit=0;for(const flag of Object.values(c.parsed))lines.push(`    assert esp_proto.security.flag_set(${c.value}u32, ${bit++}u8) == ${flag}`);
 lines.push('}');
}
console.log(lines.join('\n'));
