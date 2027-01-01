// Runtime oracle: actual compiled esptool-js ROM objects and stub resolver.
// No hardware access: all calls are purely declarative or synthetic arithmetic.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.argv[2]??'../upstream');
const pin='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
if(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==pin)throw Error('wrong upstream commit');
const {CHIP_DEFS}=await import(pathToFileURL(resolve(root,'lib/targets/index.js')));
const {getStubJsonByChipName}=await import(pathToFileURL(resolve(root,'lib/stubFlasher.js')));
const hash=x=>createHash('sha256').update(x).digest('hex');
const fields=[
 'IMAGE_CHIP_ID','BOOTLOADER_FLASH_OFFSET','FLASH_WRITE_SIZE','USES_MAGIC_VALUE',
 'SPI_REG_BASE','SPI_USR_OFFS','SPI_USR1_OFFS','SPI_USR2_OFFS','SPI_W0_OFFS',
 'SPI_MOSI_DLEN_OFFS','SPI_MISO_DLEN_OFFS','SPI_ADDR_REG_MSB',
 'UART_CLKDIV_REG','UART_CLKDIV_MASK','UART_DATE_REG_ADDR','USB_RAM_BLOCK','USB_OTG_SUPPORTED',
 'EFUSE_RD_REG_BASE','MAC_EFUSE_REG','XTAL_CLK_DIVIDER','IROM_MAP_START','IROM_MAP_END',
 'DROM_MAP_START','DROM_MAP_END','FLASH_ENCRYPTED_WRITE_ALIGN','SUPPORTS_ENCRYPTED_FLASH','UF2_FAMILY_ID'
];
const revisions=[null,0,1,299,300,301];
const num=x=>x===undefined?null:typeof x==='boolean'?Number(x):Number.isInteger(x)&&x>=0&&x<=0xffffffff?x:(()=>{throw Error('invalid profile value '+x)})();
let seed=0x3d6502;const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
const eraseInputs=[[0,0],[0,1],[0,4096],[0xffffffff,0xffffffff],[0x1000,0x100001],...Array.from({length:64},()=>[next(),next()])];
const hex=Array.from({length:256},(_,i)=>i);
const lock=JSON.parse(readFileSync(resolve(root,'package-lock.json'),'utf8'));
const dependency=lock.packages['node_modules/esp-flasher-stub'];
const roms=[];
for(const [key,chip] of Object.entries(CHIP_DEFS)){
  const metadata=Object.fromEntries(fields.map(x=>[x,num(chip[x]??(x==='IROM_MAP_START'||x==='IROM_MAP_END'?chip.constructor[x]:undefined))]));
  const stubs=[];
  for(const revision of revisions){
    const stub=await getStubJsonByChipName(chip.CHIP_NAME,revision??undefined);
    stubs.push({revision,metadata:stub?{entry:num(stub.entry),text_start:num(stub.text_start),data_start:num(stub.data_start),bss_start:num(stub.bss_start),text_length:stub.decodedText.length,data_length:stub.decodedData.length,text_sha256:hash(stub.decodedText),data_sha256:hash(stub.decodedData)}:null});
  }
  roms.push({key,name:chip.CHIP_NAME,fields:metadata,flashSizes:chip.FLASH_SIZES,flashFrequency:chip.FLASH_FREQUENCY,
    memoryMap:chip.MEMORY_MAP,erase:eraseInputs.map(([offset,size])=>chip.getEraseSize(offset,size)),
    hex:hex.map(i=>chip._d2h(i)).join(''),stubs});
}
const header={upstream:pin,stubDependency:{version:dependency.version,integrity:dependency.integrity},
 scope:'declarative runtime ROM fields, ordered maps, pure erase sizing and byte hex, stub resolver metadata/hashes; no device I/O',
 fields,revisions,eraseInputs,seed:'0x3d6502'};
console.log(JSON.stringify(header).slice(0,-1)+',"roms":[\n'+roms.map(r=>JSON.stringify(r)).join(',\n')+'\n]}');
