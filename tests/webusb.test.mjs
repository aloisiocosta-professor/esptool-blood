import {readFile} from 'node:fs/promises';
import {runWebUSBCases} from './webusb-cases.mjs';
const bytes=await readFile(new URL('../protocol.wasm',import.meta.url));
const baseline=JSON.parse(await readFile(new URL('../evidence/port-002-webusb/baseline.json',import.meta.url),'utf8'));
const count=await runWebUSBCases(bytes,baseline);
if(count!==23)throw Error("unexpected WebUSB check count "+count);
console.log('PASS: '+count+' WebUSB checks; fake device, Blood WASM, no hardware');
