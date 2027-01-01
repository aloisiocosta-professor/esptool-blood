import {readFile} from 'node:fs/promises';
import {runLifecycleCases,runReviewCases,runDispatchCases,runAbortCase} from './serial-lifecycle-cases.mjs';
const wasm=await readFile(new URL('../protocol.wasm',import.meta.url));
const baseline=JSON.parse(await readFile(new URL('../evidence/port-002-lifecycle/baseline.json',import.meta.url),'utf8'));
const count=await runLifecycleCases(wasm,baseline)+await runReviewCases(wasm)+await runDispatchCases(wasm)+await runAbortCase(wasm);
if(count!==26)throw Error('unexpected lifecycle check count '+count);
console.log('PASS: 26 lifecycle and reset checks; fake port, Blood WASM, no hardware');
