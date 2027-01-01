/** Actual upstream security info parsing and chip lookup, synthetic transport only. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const {CHIP_DEFS}=await import(pathToFileURL(resolve(upstream,'lib/targets/index.js')));
const {parseSecurityFlags}=await import(pathToFileURL(resolve(upstream,'lib/types/securityInfo.js')));
const packet=(op,bytes)=>[1,op,bytes.length,0,0,0,0,0,...bytes];
function info(flags,chip,version){const data=new Uint8Array(chip===null?12:20);const d=new DataView(data.buffer);d.setUint32(0,flags,true);data[4]=37;data.set([0,1,2,7,15,31,255],5);if(chip!==null){d.setUint32(12,chip,true);d.setUint32(16,version,true);}return [...data,0,0];}
function fake(packets,failAt=-1){
 const events=[];let reads=0;
 const transport={getInfo:()=>'fake ROM',tracing:false,flushInput(){events.push({op:'flush'});},
  async write(bytes){events.push({op:'write',bytes:[...bytes]});},
  async read(timeout){events.push({op:'read',timeout});const i=reads++;if(i===failAt)throw Error('synthetic timeout');const p=packets[i];return p?Uint8Array.from(p):undefined;},
  async drainInput(){events.push({op:'drain'});}
 };
 const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
 return {loader,events};
}
const specs=[
 ['zero',[packet(0x14,info(0,9,1))],-1],
 ['all-flags',[packet(0x14,info(0x7ff,9,0xffffffff))],-1],
 ['high-unsigned',[packet(0x14,info(0x80000404,0xffffffff,0x80000000))],-1],
 ['s2-layout',[packet(0x14,info(4,null,0)),packet(0x14,info(4,null,0))],-1],
 ['unsupported',[packet(0x15,[1,5])],-1],
 ['short-twice',[packet(0x14,[0]),packet(0x14,[0])],-1],
 ['timeout-fallback',[[],packet(0x14,info(0,null,0))],0],
 ['timeout-last',[packet(0x14,info(0,null,0)),[]],1],
];
const security=[];
for(const [id,packets,failAt] of specs){
 const f=fake(packets,failAt);let result;
 try{result={info:await f.loader.getSecurityInfo(false)};}catch(e){result={error:e.constructor.name,message:e.message};}
 security.push({id,packets,failAt,result,events:f.events});
}
const f=fake([]);
const targets=Object.entries(CHIP_DEFS).map(([key,v])=>({key,name:v.CHIP_NAME,imageId:v.IMAGE_CHIP_ID??null,usesMagic:v.USES_MAGIC_VALUE??false}));
const byId=[...new Set([...targets.map(t=>t.imageId).filter(x=>x!==null),0xffffffff,1])].map(id=>({id,name:f.loader.romFromChipId(id)?.CHIP_NAME??null}));
const magicSource=execFileSync('git',['-C',upstream,'show',sha+':src/esploader.ts'],{encoding:'utf8'}).split('async function magic2Chip')[1].split('export class ESPLoader')[0];
const magicNumbers=[...new Set([...magicSource.matchAll(/case (0x[0-9a-fA-F]+):/g)].map(m=>Number(m[1])).concat([0xffffffff,0x12345678]))];
const byMagic=[];
for(const magic of magicNumbers){
 f.loader.readReg=async()=>magic|0;
 try{byMagic.push({magic,name:(await f.loader.chipFromMagicValue()).CHIP_NAME});}
 catch(e){byMagic.push({magic,name:null,error:e.constructor.name});}
}
const flags=[0,0xffffffff,0x80000000,...Array.from({length:11},(_,i)=>1<<i)].map(value=>({value,parsed:parseSecurityFlags(value)}));
console.log(JSON.stringify({upstream:sha,scope:'actual ESPLoader getSecurityInfo/romFromChipId/chipFromMagicValue and parseSecurityFlags; synthetic transport, no hardware',security,targets,byId,byMagic,flags},null,2));
