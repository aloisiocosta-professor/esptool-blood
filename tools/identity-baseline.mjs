/** Actual upstream identity and cache behavior with synthetic ROM packets. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
function packet(op,val,bytes){return [1,op,bytes.length,0,val&255,(val>>>8)&255,(val>>>16)&255,(val>>>24)&255,...bytes];}
function info(flags,chip,version=1){const data=new Uint8Array(chip===null?12:20);const d=new DataView(data.buffer);d.setUint32(0,flags,true);data[4]=37;data.set([0,1,2,7,15,31,255],5);if(chip!==null){d.setUint32(12,chip,true);d.setUint32(16,version,true);}return packet(0x14,0,[...data,0,0]);}
const unsupported=packet(0x15,0,[1,5]),unsupportedReg=packet(0x0b,0,[1,5]);
const magic=x=>packet(0x0a,x,[0,0]);
function fake(packets,failAt=[]){
 const events=[];let reads=0;
 const transport={getInfo:()=>'fake ROM',tracing:false,flushInput(){events.push({op:'flush'});},
  async write(bytes){events.push({op:'write',bytes:[...bytes]});},
  async read(timeout){events.push({op:'read',timeout});const i=reads++;if(failAt.includes(i))throw Error('synthetic timeout');const p=packets[i];return p?Uint8Array.from(p):undefined;},
  async drainInput(){events.push({op:'drain'});}
 };
 const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
 return {loader,events};
}
const cases=[
 ['known-id-secure',[info(4,9)],[]],
 ['known-id-not-secure',[info(0,13)],[]],
 ['unknown-id',[info(0,0xffffffff)],[]],
 ['legacy-magic',[unsupported,magic(0x00f01d83)],[]],
 ['legacy-negative-magic',[unsupported,magic(0xfff0c101)],[]],
 ['unknown-magic',[unsupported,magic(0x12345678)],[]],
 ['s2-magic',[info(0,null),info(0,null),magic(0x7c6)],[]],
 ['s2-magic-secure',[info(4,null),info(4,null),magic(0x7c6)],[]],
 ['s2-inference-secure',[info(4,null),info(4,null),unsupportedReg],[]],
 ['s2-inference-nonsecure',[info(0,null),info(0,null),unsupportedReg],[]],
 ['legacy-both-unsupported',[unsupported,unsupportedReg,unsupported],[]],
 ['timeout-before-magic',[[],[]],[0,1]],
];
const identity=[];
for(const [id,packets,failAt] of cases){
 const f=fake(packets,failAt);let result;
 try{const c=await f.loader.identifyChip();result={name:c.CHIP_NAME,secureDownloadMode:f.loader.secureDownloadMode};}catch(e){result={error:e.constructor.name,message:e.message};}
 identity.push({id,packets,failAt,result,events:f.events});
}
const cache=[];
for(const [id,packets,failAt] of [['hit-refresh',[info(4,9),info(0,13)],[]],['refresh-failure',[info(4,9),[],[]],[1,2]],['reset-cache',[info(4,9),info(0,13)],[]]]){
 const f=fake(packets,failAt);const results=[];
 const useCache=id==='reset-cache'?[true,true,true,true]:[true,true,false,true];
 for(const [index,refresh] of useCache.entries()){
  if(id==='reset-cache'&&index===2)f.loader.securityInfoCache=null;
  try{const v=await f.loader.getSecurityInfo(refresh);results.push({chipId:v.chipId,flags:v.flags});}
  catch(e){results.push({error:e.constructor.name,message:e.message});}
 }
 cache.push({id,packets,failAt,useCache,clearAt:id==='reset-cache'?2:null,results,events:f.events});
}
console.log(JSON.stringify({upstream:sha,scope:'actual upstream identifyChip/getSecurityInfo; simulated packets, no reset/connect or physical access',identity,cache},null,2));
