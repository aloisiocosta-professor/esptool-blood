import {readFile} from 'node:fs/promises';
import {runCases} from './serial-recovery-host-cases.mjs';
const root=new URL('../',import.meta.url);
const identity=JSON.parse(await readFile(new URL('evidence/port-003-identity/baseline.json',root),'utf8'));
const connect=JSON.parse(await readFile(new URL('evidence/port-003-connect/baseline.json',root),'utf8'));
const count=await runCases(await readFile(new URL('protocol.wasm',root)),identity,connect);
console.log('PASS: '+count+' recovery host ROM checks; actual pinned fixtures, Blood WASM, fake port, no hardware');
