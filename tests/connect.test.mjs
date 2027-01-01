import {readFile} from 'node:fs/promises';
import {runCases} from './connect-cases.mjs';
const baseline=JSON.parse(await readFile(new URL('../evidence/port-003-connect/baseline.json',import.meta.url),'utf8'));
const count=await runCases(await readFile(new URL('../protocol.wasm',import.meta.url)),baseline);
console.log('PASS: '+count+' connect checks; actual original traces, fake port, Blood WASM, no hardware');
