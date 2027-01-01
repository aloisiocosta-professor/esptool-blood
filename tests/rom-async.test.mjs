import {readFile} from 'node:fs/promises';
import {runCases} from './rom-async-cases.mjs';
const names=['rom','security','identity'],data={};
for(const name of names)data[name]=JSON.parse(await readFile(new URL('../evidence/port-003-'+name+'/baseline.json',import.meta.url),'utf8'));
const count=await runCases(await readFile(new URL('../protocol.wasm',import.meta.url)),data);
console.log('PASS: '+count+' async ROM checks; actual original traces, fake port, Blood WASM, no hardware');
