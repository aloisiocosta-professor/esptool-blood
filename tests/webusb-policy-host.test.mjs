import {readFile} from 'node:fs/promises';
import {runWebUSBPolicyHostCases,reproduceMembershipBypass,outBoundaryChecks,sharedOutBoundary} from './webusb-policy-host-cases.mjs';
import {loadWebUSBPlanner} from '../web/webusb.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const bytes=await readFile(new URL('../protocol.wasm',import.meta.url));
const fixture=JSON.parse(await readFile(new URL('../evidence/port-002-webusb-policy/baseline.json',import.meta.url),'utf8'));
test('real production Blood policy exports, no fallback',async()=>{
  const p=await loadWebUSBPlanner(bytes);
  for(const name of ['requestVendor','admitDevice','descriptorBounds','selectInterface','readLimit','readStep'])assert.equal(typeof p[name],'function',name);
});
test('membership bypass rejected before claim on actual fake host',async()=>reproduceMembershipBypass(bytes));
test('actual original fake traces, typed Blood policy and host guards',async()=>{
 const result=await runWebUSBPolicyHostCases(bytes,fixture);
 assert.deepEqual(result,{matched:140,deliberate:11,guards:21});
 console.log('PASS: 140 original WebUSB policy outcomes; 11 intentional hardenings; 21 host guards; actual Blood WASM, fake USB only');
});

const outPlanner=await loadWebUSBPlanner(bytes);
for(const [name,fn] of outBoundaryChecks(outPlanner))test(name,fn);
test('OUT shared storage rejected before effects (Node)',{skip:typeof SharedArrayBuffer!=='function'},()=>sharedOutBoundary(outPlanner));
