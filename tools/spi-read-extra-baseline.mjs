/** Actual esptool-js read-only SPI synthetic register corpus, no transport device. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const sha='a7d2f6ff48eafa1a51b13986d9ea4a975e565912',upstream=resolve(process.argv[2]??'../upstream');
if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)throw Error('Wrong upstream');
const {ESPLoader}=await import(pathToFileURL(resolve(upstream,'lib/index.js')));
const {CHIP_DEFS,CHIP_LIST}=await import(pathToFileURL(resolve(upstream,'lib/targets/index.js')));
const create=()=>new ESPLoader({transport:{getInfo:()=>'mock',tracing:false},baudrate:115200,terminal:{clean(){},writeLine(){},write(){}}});
const spi=[];
for(const name of CHIP_LIST){
 const chip=CHIP_DEFS[name],base=chip.SPI_REG_BASE;
 for(const [address,busyReads,status] of [[0,0,0x50444653],[0xffffff,9,0xffffffff],[0x123456,2,0xb4fabc89]]){
  const c={id:'extra-sfdp-'+name+'-'+address,chip:name,method:'runSpiflashCommand',command:0x5a,input:[],readBits:32,address,addressLen:24,dummyLen:8,status,busyReads};
  const loader=create(),events=[];loader.chip=chip;if(chip.SPI_ADDR_REG_MSB!==undefined)loader.SPI_ADDR_REG_MSB=chip.SPI_ADDR_REG_MSB;
  let polls=0;
  loader.readReg=async address=>{
   const value=address===base+chip.SPI_USR_OFFS?0xa5a5a5a5|0:address===base+chip.SPI_USR2_OFFS?0x12345678:address===base?polls++<busyReads?1<<18:0:address===base+chip.SPI_W0_OFFS?status|0:0;
   events.push({op:'readReg',address,value});return value;
  };
  loader.writeReg=async(address,value)=>{events.push({op:'writeReg',address,value});};
  const value=await loader.runSpiflashCommand(c.command,Uint8Array.from(c.input),c.readBits,c.address,c.addressLen,c.dummyLen);
  spi.push({...c,profile:{base,usr:chip.SPI_USR_OFFS,usr1:chip.SPI_USR1_OFFS,usr2:chip.SPI_USR2_OFFS,w0:chip.SPI_W0_OFFS,mosi:chip.SPI_MOSI_DLEN_OFFS??null,miso:chip.SPI_MISO_DLEN_OFFS??null,addrMsb:loader.SPI_ADDR_REG_MSB},result:{value},events});
 }
}
const sizes=[];
for(let code=0;code<256;code++){
 const raw=(0xab000000|code<<16|0x40ef)>>>0;
 const loader=create();loader.readFlashId=async()=>raw|0;
 sizes.push({raw,value:await loader.detectFlashSize()??null});
}
console.log(JSON.stringify({upstream:sha,scope:'actual original SPI SFDP over fake register calls (three addresses per family) and detectFlashSize over mock ID',spi,sizes},null,2));
