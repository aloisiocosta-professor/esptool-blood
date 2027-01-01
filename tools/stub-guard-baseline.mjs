// Actual original memBegin with fake checkCommand; no transport, no hardware.
// No binary payload copied to this repository. esp-flasher-stub 1.5.0 (Apache-2.0 OR MIT).
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const root=resolve(process.argv[2]??'../upstream');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream');
const lock=JSON.parse(readFileSync(resolve(root,'package-lock.json'))).packages['node_modules/esp-flasher-stub'];
const installed=JSON.parse(readFileSync(resolve(root,'node_modules/esp-flasher-stub/package.json')));
if(lock.version!=='1.5.0'||installed.version!==lock.version||installed.license!=='Apache-2.0 OR MIT')throw Error('wrong dependency');
const {CHIP_DEFS}=await import(pathToFileURL(resolve(root,'lib/targets/index.js')));
const {ESPLoader}=await import(pathToFileURL(resolve(root,'lib/esploader.js')));
const {getStubJsonByChipName}=await import(pathToFileURL(resolve(root,'lib/stubFlasher.js')));
const sha=x=>createHash('sha256').update(x).digest('hex');
const profiles=[],cases=[]; let seed=0x65022512;
const random=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
const families=Object.values(CHIP_DEFS);
for(const [i,chip] of families.entries())for(const revision of chip.CHIP_NAME==='ESP32-P4'?[undefined,0,1,215,299,300,301]:[undefined]){
 const stub=await getStubJsonByChipName(chip.CHIP_NAME,revision);
 const chipIndex=i+1;
 let direct=null;
 if(chip.CHIP_NAME==='ESP32-P4'&&revision!==undefined&&revision%100<=15){
  const major=Math.floor(revision/100),minor=revision%100;
  const word=((major&4)<<21)|((major&3)<<4)|minor;
  direct=await chip.getStubJsonPath({async readReg(){return word;}});
 }
 const meta=stub?{entry:stub.entry,textStart:stub.text_start,dataStart:stub.data_start,bssStart:stub.bss_start??null,textLength:stub.decodedText.length,dataLength:stub.decodedData.length,textSha256:sha(stub.decodedText),dataSha256:sha(stub.decodedData)}:null;
 profiles.push({chipIndex,chip:chip.CHIP_NAME,revision:revision??null,direct,meta});
 const points=[0,1,0xffffffff];
 if(stub)for(const [a,b] of [[stub.bss_start||stub.data_start,stub.data_start+stub.decodedData.length],[stub.text_start,stub.text_start+stub.decodedText.length]])points.push(a-1,a,a+1,b-1,b,b+1);
 const pairs=[];for(const p of new Set(points))for(const n of [0,1,2,4096,0xffffffff])pairs.push([p,n]);
 if(stub)for(let j=0;j<24;j++)pairs.push([stub.text_start+(random()%16384)-8192,random()%16384]);
 for(const [offset,size] of pairs)for(const resident of [false,true]){
  let commandCount=0;
  const fake=Object.create(ESPLoader.prototype);
  Object.assign(fake,{IS_STUB:resident,chip:{CHIP_NAME:chip.CHIP_NAME,getChipRevision:async()=>revision},ESP_MEM_BEGIN:5,debug(){},async checkCommand(){commandCount++;}});
  let error=null;try{await fake.memBegin(size,1,1024,offset);}catch(e){error=e.message;}
  if(error&&!error.startsWith('Software loader is resident at'))throw Error(error);
  if(commandCount!==(error?0:1))throw Error('unexpected command count');
  let conflict=0; if(error){const match=/resident at 0x([a-f0-9]+)-0x([a-f0-9]+)/.exec(error); if(!match)throw Error(error); const start=parseInt(match[1],16); conflict=start===(stub.bss_start||stub.data_start)?-4:start===stub.text_start?-5:99;if(conflict===99)throw Error(error);}
  cases.push([chipIndex,revision??null,resident,offset,size,conflict,commandCount]);
 }
}
console.log(JSON.stringify({schema:1,pin,dependency:{version:lock.version,integrity:lock.integrity,license:lock.license},seed:0x65022512,profiles,cases}));
