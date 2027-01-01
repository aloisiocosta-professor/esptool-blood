import {readFile} from 'node:fs/promises';
import {runCases} from './session-host-cases.mjs';
const count=await runCases(await readFile(new URL('../protocol.wasm',import.meta.url)),JSON.parse(await readFile(new URL('../evidence/port-003-packets/baseline.json',import.meta.url),'utf8')));
console.log('PASS: '+count+' async command checks; fake transport, Blood WASM, no hardware');
