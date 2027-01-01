import {readFile} from 'node:fs/promises';
import {runBaudCases} from './baud-cases.mjs';
const baseline=JSON.parse(await readFile(new URL('../evidence/port-003-baud/baseline.json',import.meta.url),'utf8'));
const connectBaseline=JSON.parse(await readFile(new URL('../evidence/port-003-connect/baseline.json',import.meta.url),'utf8'));
const n=await runBaudCases(await readFile(new URL('../protocol.wasm',import.meta.url)),baseline,connectBaseline);
console.log('PASS: '+n+' baud checks; original traces, fake host, Blood WASM, no hardware');
