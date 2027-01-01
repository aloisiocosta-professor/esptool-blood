/** Actual upstream readReg and SYNC with a synthetic in-memory ROM transport. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const packet=(op,value,bytes)=>[1,op,bytes.length,0,value&255,(value>>>8)&255,(value>>>16)&255,(value>>>24)&255,...bytes];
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
const registers=[];
for(const [id,address,value,timeout,failAt] of [['zero',0,0,123,-1],['esp32s3-magic-address',0x40001000,9,123,-1],['high-address',0xffffffff,-2147483648,456,-1],['negative-value',0x60000000,-1,3000,-1],['timeout',0x40001000,9,321,0]]){
 const packets=[packet(0x0a,value,[0,0])];const f=fake(packets,failAt);let result;
 try{result={value:await f.loader.readReg(address,timeout)};}catch(e){result={error:e.constructor.name,message:e.message};}
 registers.push({id,address,timeout,packets,failAt,result,events:f.events});
}
const sync=[];
for(const [id,values,failAt] of [['all-stub',[0,0,0,0,0,0,0,0],-1],['rom',[1,1,1,1,1,1,1,1],-1],['mixed-last',[0,0,0,0,0,0,0,1],-1],['mixed-first',[1,0,0,0,0,0,0,0],-1],['negative-final',[0,0,0,0,0,0,0,-1],-1],['first-read-error',[0,0,0,0,0,0,0,0],0],['last-read-error',[0,0,0,0,0,0,0,0],7]]){
 const packets=values.map((v,i)=>packet(8,v,[i,0]));const f=fake(packets,failAt);let result;
 try{const r=await f.loader.sync();result={value:r[0],bytes:[...r[1]]};}catch(e){result={error:e.constructor.name,message:e.message};}
 sync.push({id,packets,failAt,result,stubDetected:f.loader.syncStubDetected,events:f.events});
}
console.log(JSON.stringify({upstream:sha,scope:'actual ESPLoader readReg and sync; fabricated packets; no physical device',registers,sync},null,2));
