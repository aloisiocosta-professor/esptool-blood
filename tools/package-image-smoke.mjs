// Consumer-only smoke against synthetic data, using the verified package's WASM.
// No upstream download, device APIs, vendor binaries, or firmware operation.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadImageHost,ImageHostError} from '../web/image.mjs';
const wasm=await readFile(new URL('../../artifacts/protocol.wasm',import.meta.url));
const host=await loadImageHost(wasm);
let checks=0;
const check=(actual,expected)=>{assert.deepEqual(actual,expected);checks++};
const typedFailure=(fn,code)=>{
 assert.throws(fn,error=>error instanceof ImageHostError&&error.code===code);
 checks++;
};

// Tiny synthetic Intel HEX records already established by #51's host tests.
const regions=host.parseIntelHex(':021000001122BB\n:00000001FF\n');
check(regions.map(x=>({address:x.address,data:[...x.data]})),[{address:4096,data:[17,34]}]);
typedFailure(()=>host.parseIntelHex(':021000001122BC\n:00000001FF\n'),'Checksum');
check(host.parseIntelHex(':00000001FF\n'),[]);
check([...regions[0].data],[17,34]);

// Base64 uses a tiny text fixture and a domain-error recovery check.
const decoded=host.decodeBase64('YWJj');
check([...decoded],[97,98,99]);
typedFailure(()=>host.decodeBase64('%%%'),'InvalidBase64');
check([...host.decodeBase64('Zg==')],[102]);
check([...decoded],[97,98,99]);

// Synthetic family-ESP32 parser fixture from the retained #51 binary baseline.
// Data is four arbitrary bytes, not a firmware program or vendor payload.
const fixture=Uint8Array.of(233,1,2,32,0,0,8,64,238,33,67,101,0,2,52,18,120,86,0,0,0,0,0,1,0,0,251,63,4,0,0,0,1,2,3,4,0,0,0,0,0,0,0,0,0,0,0,235,151,59,100,49,118,48,2,3,170,132,156,131,152,179,177,31,107,126,112,84,116,33,150,96,39,113,178,195,145,197,170,68,222,173);
const parsed=host.parseImage(fixture,'ESP32');
check([parsed.family,parsed.version,parsed.checksumEnd,parsed.digestState],[1,1,48,1]);
check(parsed.segments.map(s=>[s.fileOffset,s.dataOffset,s.length,[...s.data]]),[[24,32,4,[1,2,3,4]]]);
const invalid=fixture.slice();invalid[0]=0;
typedFailure(()=>host.parseImage(invalid,'ESP32'),'BadMagic');
fixture.fill(0);
check([...parsed.segments[0].data],[1,2,3,4]);
console.log(`PASS: packaged image adapter ${checks} synthetic checks; extracted WASM only; no hardware`);
