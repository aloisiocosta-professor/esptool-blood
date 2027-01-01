/** Actual pinned esptool-js read-only flash APIs. SPI register I/O mocked;
 *  all ROM packets synthetic; no port, hardware, physical write/erase/eFuse.
 */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912',upstream=resolve(process.argv[2]??'../upstream');
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const {CHIP_DEFS,CHIP_LIST}=await import(pathToFileURL(resolve(upstream,'lib/targets/index.js')));
const hash=(data,kind='sha256')=>createHash(kind).update(data).digest('hex');
const bytes=(length,seed=17)=>Uint8Array.from({length},(_,i)=>(i*37+seed)&255);
const packet=(op,val,data)=>Uint8Array.from([1,op,data.length&255,(data.length>>>8)&255,val&255,(val>>>8)&255,(val>>>16)&255,(val>>>24)&255,...data]);
function resultOf(error){return {error:error.constructor.name,message:error.message};}
function compact(data){return data===undefined?null:{length:data.length,sha256:hash(data),hex:data.length<=64?Buffer.from(data).toString('hex'):undefined};}
function fake(packets){
 const events=[];let readIndex=0;
 const transport={getInfo:()=> 'fake ROM',tracing:false,
  flushInput(){events.push({op:'flush'});},
  async write(data){events.push({op:'write',bytes:[...data]});},
  async read(timeout){const p=packets[readIndex++];events.push({op:'read',timeout,packet:compact(p)});return p;},
  async drainInput(){events.push({op:'drain'});}
 };
 return {events,loader:new ESPLoader({transport,baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}})};
}
const md5Specs=[
 {id:'stub-raw',stub:true,addr:0,size:16,response:[...bytes(16),0,0]},
 {id:'rom-uppercase',stub:false,addr:0x10000,size:1000000,response:[...Buffer.from('0123456789ABCDEF0123456789ABCDEF'),0,0]},
 {id:'rom-fractional-timeout',stub:false,addr:0xffffffff,size:1000001,response:[...Buffer.from('abcdef0123456789abcdef0123456789'),0,0]},
 {id:'rom-nonhex',stub:false,addr:0,size:1,response:[...Buffer.from('ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ'),0,0]},
 {id:'stub-short',stub:true,addr:0,size:1,response:[0,0]},
 {id:'rom-short',stub:false,addr:0,size:1,response:[...bytes(16),0,0]},
 {id:'stub-status',stub:true,addr:0,size:1,response:[...bytes(16),1,5]},
 {id:'rom-negative-address',stub:false,addr:-1,size:1,response:[...Buffer.from('0123456789abcdef0123456789abcdef'),0,0]},
 {id:'rom-zero-size',stub:false,addr:0,size:0,response:[...Buffer.from('d41d8cd98f00b204e9800998ecf8427e'),0,0]},
];
const md5=[];
for(const c of md5Specs){
 const f=fake([packet(0x13,0,c.response)]);f.loader.IS_STUB=c.stub;
 let result;try{result={digest:await f.loader.flashMd5sum(c.addr,c.size)};}catch(e){result=resultOf(e);}
 md5.push({...c,result,events:f.events});
}
const readSpecs=[
 {id:'one-tail',addr:0x1000,size:17,frames:[{length:17}]},
 {id:'one-full',addr:0,size:4096,frames:[{length:4096}]},
 {id:'full-plus-tail',addr:0x100000,size:4099,frames:[{length:4096},{length:3,seed:31}]},
 {id:'empty-between',addr:0,size:4099,frames:[{length:4096},{length:0},{length:3}]},
 {id:'zero-size',addr:0,size:0,frames:[]},
 {id:'short-interior',addr:0,size:17,frames:[{length:8},{length:9}]},
 {id:'oversize-tail',addr:0,size:17,frames:[{length:18}]},
 {id:'oversize-block',addr:0,size:4097,frames:[{length:4097}]},
 {id:'missing-data',addr:0,size:1,frames:[null],digest:'none'},
 {id:'bad-digest',addr:0,size:17,frames:[{length:17}],digest:'wrong'},
 {id:'short-digest',addr:0,size:17,frames:[{length:17}],digest:'short'},
 {id:'missing-digest',addr:0,size:17,frames:[{length:17}],digest:'none'},
 {id:'nonzero-read-value',addr:0,size:1,frames:[{length:1}],reply:1},
 {id:'status-failed',addr:0,size:1,frames:[{length:1}],status:[1,5]},
 {id:'unsupported',addr:0,size:1,frames:[{length:1}],unsupported:true}
];
const read=[];
for(const c of readSpecs){
 const frames=c.frames.map(x=>x===null?undefined:bytes(x.length,x.seed));
 const all=Buffer.concat(frames.filter(Boolean));
 let digest=Buffer.from(hash(all,'md5'),'hex');
 if(c.digest==='wrong')digest=Buffer.alloc(16,0);
 if(c.digest==='short')digest=Buffer.alloc(15,0);
 if(c.digest==='none')digest=undefined;
 const first=c.unsupported?packet(0xd3,0,[1,5]):packet(0xd2,c.reply??0,c.status??[0,0]);
 const f=fake([first,...frames,digest]);f.loader.IS_STUB=true;
 const callbacks=[];
 let result;try{result={received:compact(await f.loader.readFlash(c.addr,c.size,(data,total,size)=>callbacks.push({packet:compact(data),total,size})))};}
 catch(e){result=resultOf(e);}
 read.push({...c,expectedFixtureMd5:hash(all,'md5'),result,events:f.events,callbacks});
}
const spiSpecs=CHIP_LIST.map(chip=>({id:'jedec-'+chip,chip,method:'readFlashId',status:0x1640ef,busyReads:2}));
spiSpecs.push(
 {id:'size-known',chip:'esp32s3',method:'detectFlashSize',status:0x1840ef,busyReads:0},
 {id:'size-alias',chip:'esp32',method:'detectFlashSize',status:0x3640ef,busyReads:0},
 {id:'size-unknown',chip:'esp32s3',method:'detectFlashSize',status:0x9940ef,busyReads:0},
 {id:'all-ones',chip:'esp32s3',method:'detectFlashSize',status:0xffffff,busyReads:0},
 {id:'all-zero',chip:'esp32s3',method:'detectFlashSize',status:0,busyReads:0},
 {id:'sfdp',chip:'esp32s3',method:'runSpiflashCommand',command:0x5a,input:[],readBits:32,address:0x123456,addressLen:24,dummyLen:8,status:0x50444653,busyReads:0},
 {id:'sfdp-zero-address',chip:'esp32s3',method:'runSpiflashCommand',command:0x5a,input:[],readBits:32,address:0,addressLen:24,dummyLen:8,status:0x50444653,busyReads:0},
 {id:'read-too-many-bits',chip:'esp32s3',method:'runSpiflashCommand',command:0x9f,input:[],readBits:33,status:0,busyReads:0},
 {id:'write-length-preflight',chip:'esp32s3',method:'runSpiflashCommand',command:0x9f,input:Array(65).fill(0),readBits:24,status:0,busyReads:0},
 {id:'busy-timeout',chip:'esp32s3',method:'readFlashId',status:0,busyReads:10},
);
const spi=[];
for(const c of spiSpecs){
 const events=[],f=fake([]),chip=CHIP_DEFS[c.chip],base=chip.SPI_REG_BASE;
 f.loader.chip=chip;if(chip.SPI_ADDR_REG_MSB!==undefined)f.loader.SPI_ADDR_REG_MSB=chip.SPI_ADDR_REG_MSB;
 let polls=0;
 // Register reads/writes recorded only; no calls to transport or hardware.
 f.loader.readReg=async address=>{
  let value=address===base+chip.SPI_USR_OFFS?0xa5a5a5a5|0:address===base+chip.SPI_USR2_OFFS?0x12345678:address===base?polls++<c.busyReads?1<<18:0:address===base+chip.SPI_W0_OFFS?c.status|0:0;
  events.push({op:'readReg',address,value});return value;
 };
 f.loader.writeReg=async (address,value)=>{events.push({op:'writeReg',address,value});};
 let result;
 try{
  const v=c.method==='runSpiflashCommand'?await f.loader.runSpiflashCommand(c.command,Uint8Array.from(c.input),c.readBits,c.address??null,c.addressLen??0,c.dummyLen??0):await f.loader[c.method]();
  result={value:v??null};
 }catch(e){result=resultOf(e);}
 if(f.events.length)throw Error('unexpected packet transport I/O');
 spi.push({...c,profile:{base,usr:chip.SPI_USR_OFFS,usr1:chip.SPI_USR1_OFFS,usr2:chip.SPI_USR2_OFFS,w0:chip.SPI_W0_OFFS,mosi:chip.SPI_MOSI_DLEN_OFFS??null,miso:chip.SPI_MISO_DLEN_OFFS??null,addrMsb:f.loader.SPI_ADDR_REG_MSB},result,events});
}
console.log(JSON.stringify({upstream:sha,scope:'actual original flashMd5sum/readFlash over synthetic packets; actual runSpiflashCommand/readFlashId/detectFlashSize with mocked register calls; no physical hardware',md5,read,spi},null,2));
