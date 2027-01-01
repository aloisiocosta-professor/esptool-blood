/** Original getEraseSize methods, pure metadata only. No device. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream'),pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream');
const {CHIP_DEFS}=await import(pathToFileURL(resolve(upstream,'lib/targets/index.js')));
const cases=[];
for(const [key,chip] of Object.entries(CHIP_DEFS).sort(([a],[b])=>a.localeCompare(b))){
 for(const address of [0,1,4096,0x12345,0xfff000])for(const size of [0,1,4,8,4096,4097,1048576])cases.push({key,address,size,erase:chip.getEraseSize(address,size)});
}
if(cases.length!==525||cases.some(x=>x.erase!==x.size))throw Error('unexpected upstream getEraseSize behavior');
console.log(JSON.stringify({upstream:pin,scope:'actual pinned original chip getEraseSize methods on synthetic offsets/sizes, no device',cases}));
