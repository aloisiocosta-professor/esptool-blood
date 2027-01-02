import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildInventory, validateMapping} from '../../tools/public-api-inventory.mjs';
const root = new URL('../../', import.meta.url).pathname;
const upstream = process.env.API_UPSTREAM || new URL('../../../upstream', import.meta.url).pathname;
const mapping = JSON.parse(readFileSync(new URL('../../docs/public-api-evidence-map.json', import.meta.url)));
const snapshot = readFileSync(new URL('../../docs/public-api-inventory.json', import.meta.url), 'utf8');
const record = () => buildInventory({upstream, root, mapping});
test('pinned upstream lists exactly 22 runtime exports, 19 type-only exports and 42 tests in 9 files', () => {
  const x=record(); assert.equal(x.runtime.length,22); assert.equal(x.types.length,19); assert.equal(x.testFiles.length,9);
  assert.equal(x.testFiles.flatMap(f=>f.cases).length,42); assert.equal(new Set(x.runtime.map(x=>x.name)).size,22);
  assert.ok(x.runtime.every(x=>x.declaration.path.startsWith('src/')));
});
test('deterministic original Git blob metadata and checked snapshot are byte-identical',()=>{
  assert.equal(JSON.stringify(record(),null,2)+'\n',snapshot); assert.equal(JSON.stringify(record(),null,2)+'\n',snapshot);
});
test('missing, unknown or false completed runtime mappings fail closed',()=>{
  for(const change of [m=>delete m.runtime.ESPLoader,m=>m.runtime.Unknown={status:'pending',evidence:[],remaining:'unknown'},m=>m.runtime.ESPLoader.status='complete']) {
    const m=structuredClone(mapping); change(m); assert.throws(()=>buildInventory({upstream,root,mapping:m}));
  }
});
test('missing, unknown or falsely passed upstream case mappings fail closed',()=>{
  for(const change of [m=>delete m.tests['change-baud.test.js'],m=>m.tests['change-baud.test.js'].cases[0]='complete',m=>m.tests['change-baud.test.js'].cases.push('partial')]) {
    const m=structuredClone(mapping); change(m); assert.throws(()=>buildInventory({upstream,root,mapping:m}));
  }
});
test('unknown or mutable evidence paths cannot be treated as recorded provenance',()=>{
  for(const change of [m=>m.runtime.ESPLoader.evidence=['no-such-file'],m=>m.runtime.ESPLoader.evidence=['../upstream/src/index.ts'],m=>m.runtime.ESPLoader.evidence=[]]) {
    const m=structuredClone(mapping); change(m); assert.throws(()=>buildInventory({upstream,root,mapping:m}));
  }
});
test('strict snapshot leaves full runtime and type compatibility unproved',()=>{
  const x=record(); assert.equal(x.summary.completeRuntimeContracts,0); assert.equal(x.summary.completeTypeContracts,0); assert.equal(x.summary.completeOriginalCaseEquivalents,0);
  assert.equal(x.summary.physical,'not tested'); assert.equal(x.historicalOriginalTestLog.passed,42); assert.equal(x.summary.partialOriginalCases+x.summary.pendingOriginalCases,42); assert.ok(x.testFiles.flatMap(f=>f.cases).every(c=>c.evidenceScope)); assert.equal(x.summary.releaseReady,false); assert.ok(x.runtime.some(x=>x.declaration.members.length));
  assert.throws(()=>validateMapping({status:'complete',evidence:['evidence/x'],remaining:'x'}));
});
