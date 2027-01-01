/** Reproducible inventory of the pinned original, not an estimate of code parity. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const upstream=resolve(process.argv[2]??'../upstream');
const base='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
const git=(...args)=>execFileSync('git',['-C',upstream,...args],{encoding:'utf8'}).trim();
if(git('rev-parse','HEAD')!==base)throw Error('incorrect baseline SHA');
const files=git('ls-files','src','test').split('\n').filter(p=>p.endsWith('.ts')||p.endsWith('.js')).sort();
const entries=[];
for(const path of files){
 const code=execFileSync('git',['-C',upstream,'show',`${base}:${path}`]);
 const sha256=createHash('sha256').update(code).digest('hex');
 let issue=4,status='pending';
 if(path.startsWith('test/')){issue=5;status='baseline-only';}
 else if(path==='src/util.ts'){issue=1;status='partial';}
 else if(path==='src/md5.ts'){issue=4;status='partial';}
 else if(path==='src/webserial.ts'){issue=2;status='partial';}
 else if(path==='src/webusb.ts'||path==='src/reset.ts'){issue=2;}
 else if(path==='src/esploader.ts'){issue=3;status='partial';}
 else if(path.startsWith('src/targets/')){issue=3;}
 else if(path==='src/index.ts'||path.startsWith('src/types/')){issue=5;}
 entries.push({path,sha256,issue,status});
}
const api=Object.keys(await import(pathToFileURL(resolve(upstream,'lib/index.js')))).sort().map(name=>({name,status:'pending-public-api'}));
const chips=(await import(pathToFileURL(resolve(upstream,'lib/targets/index.js')))).CHIP_LIST;
const inventory={upstream:base,version:'0.8.3',scope:'all tracked src/*.ts recursively, upstream test/*.js and runtime public exports; TypeScript types and method-level acceptance reviewed separately',files:entries,runtimeExports:api,targets:[...chips].sort().map(name=>({name,status:'pending-hardware-and-simulation'})),notes:{partial:'only selected behaviors of module verified',baselineOnly:'original tests run, not yet transferred to equivalent candidate public API'}};
const output=JSON.stringify(inventory,null,2)+'\n';
if(process.argv[3])await writeFile(process.argv[3],output);else console.log(output);
