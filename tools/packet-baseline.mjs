/** Record original ESPLoader command/readPacket/checkCommand behavior without hardware. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const digest=x=>createHash('sha256').update(x).digest('hex');
const response=(op,bytes=[],header=[0,0,0,0],size=bytes.length,dir=1)=>[dir,op,size&255,(size>>8)&255,...header,...bytes];
const requestSpecs=[
 ['empty',8,0,0],['reserved',10,-1,3],['sign-bit',255,-2147483648,1],['len255',8,0x12345678,255],
 ['len256',8,0x12345678,256],['len65535',8,0x12345678,65535],['len65536',8,0x12345678,65536],
 ['null',null,0,2],['op-truncation',256,0,0],
].map(([id,op,checksum,length])=>({id,op,checksum,length}));
const responseSpecs=[
 {id:'negative-value',op:8,packets:[response(8,[1,2],[0xff,0xff,0xff,0xff])]},
 {id:'minimum-signed',op:8,packets:[response(8,[],[0,0,0,128])]},
 {id:'null-op',op:null,packets:[response(9,[7])]},
 {id:'skip-short-dir-op',op:8,packets:[[1,8],response(8,[],[0,0,0,0],0,0),response(9,[0]),response(8,[9])]},
 {id:'mismatch-unsupported',op:8,packets:[response(9,[1,5])]},
 {id:'same-op-unsupported',op:8,packets:[response(8,[1,5])]},
 {id:'declared-length-small',op:8,packets:[response(8,[1,2,3],[0,0,0,0],0)]},
 {id:'declared-length-large',op:8,packets:[response(8,[1],[0,0,0,0],65535)]},
 {id:'no-response',op:8,packets:[]},
 {id:'hundredth-accepted',op:8,packets:[...Array.from({length:99},()=>[1]),response(8,[42])]},
 {id:'101st-not-read',op:8,packets:[...Array.from({length:100},()=>[1]),response(8,[42])]},
];
const checkSpecs=[
 {id:'value',n:0,value:-1,bytes:[0,0]}, {id:'data',n:2,value:5,bytes:[10,20,0,0]},
 {id:'status-error',n:2,value:0,bytes:[10,20,1,5]}, {id:'short-zero',n:2,value:0,bytes:[0]},
 {id:'short-nonzero',n:2,value:0,bytes:[1]}, {id:'empty',n:0,value:0,bytes:[]},
 {id:'extra-data',n:1,value:2,bytes:[10,0,0,99]},
];
function fixture(packets=[]){
 const events=[];let index=0,last;
 const transport={getInfo:()=>'synthetic',tracing:false,flushInput(){events.push('flush');},async write(p){events.push('write');last=p;},async read(timeout){events.push('read:'+timeout);const p=packets[index++];return p?Uint8Array.from(p):undefined;},async drainInput(){events.push('drain');}};
 const terminal={clean(){},writeLine(){},write(){}};
 const loader=new ESPLoader({transport,baudrate:115200,terminal});
 return {loader,events,get last(){return last;}};
}
const requests=[];
for(const spec of requestSpecs){
 const f=fixture(),data=Uint8Array.from({length:spec.length},(_,i)=>(i*37+0xc0)&255);
 const result=await f.loader.command(spec.op,data,spec.checksum,false,123);
 requests.push({...spec,payloadRule:'byte[i]=(i*37+0xc0)&255',events:f.events,result:[result[0],[...result[1]]],packet:f.last?{length:f.last.length,header:[...f.last.slice(0,8)],sha256:digest(f.last)}:null});
}
const responses=[];
for(const spec of responseSpecs){
 const f=fixture(spec.packets);let result;
 try{const x=await f.loader.readPacket(spec.op,123);result={value:x[0],bytes:[...x[1]]};}
 catch(e){result={error:e.constructor.name,message:e.message};}
 responses.push({...spec,result,reads:f.events.filter(x=>x.startsWith('read:')).length,drains:f.events.filter(x=>x==='drain').length});
}
const checks=[];
for(const spec of checkSpecs){
 const f=fixture();f.loader.command=async()=>[spec.value,Uint8Array.from(spec.bytes)];let result;
 try{const x=await f.loader.checkCommand('test',8,new Uint8Array(),0,spec.n,123);result={value:x instanceof Uint8Array?[...x]:x};}
 catch(e){result={error:e.constructor.name,message:e.message};}
 checks.push({...spec,result});
}
console.log(JSON.stringify({upstream:sha,scope:'actual ESPLoader methods, synthetic transport only',requests,responses,checks},null,2));
