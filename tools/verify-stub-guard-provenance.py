"""Verify retained exact-source candidate and source oracle, never infer hardware support."""
from datetime import datetime
import hashlib
import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
evidence=root/'evidence/port-004-stub-validation'
sha=lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(evidence/'baseline.json')=='03f5810dc9aad6621457350af9e70b91ec70552606fbac1466f6458a27da356c'
j=json.loads((evidence/'baseline.json').read_text())
assert j['pin']=='a7d2f6ff48eafa1a51b13986d9ea4a975e565912' and len(j['profiles'])==21 and len(j['cases'])==3990
assert sum(x[5]!=0 for x in j['cases'])==1141
assert sum(x[3]+x[4]>2**32 for x in j['cases'])==606
assert sum(x[0]==11 and x[2] and x[3]+x[4]<=2**32 for x in j['cases'])==12
expected={'replay':['picked=6 executed=6 passed=6 failed=0','"runtime": "native", "sourceCases": 3990, "totalCases": 3996, "declaredDifferences": {"overflow": 606, "missing": 12, "intentional": 618}, "unexpected": 0','"runtime":"wasm","sourceCases":3990,"totalCases":3996,"declaredDifferences":{"overflow":606,"missing":12,"intentional":618},"unexpected":0','3c91d72b5e8d459c510baf81f8c6abc393466fe2468ee8c3208e0f979769e9ce  libprotocol.so','41731af3e7bbfe5f1112d2cb2e4acc59c54a1669c8b7ab321159354cbcc2d66c  protocol.wasm'],'native':['picked=256 executed=256 passed=256 failed=0'],'ubsan':['picked=256 executed=256 passed=256 failed=0'],'yaml':['PASS: dedicated stub guard workflow YAML parsed']}
proof=evidence/'provenance'
assert {p.parent.name for p in proof.glob('*/manifest.json')}==set(expected)
for name,phrases in expected.items():
 p=proof/name
 m=json.loads((p/'manifest.json').read_text())
 assert m['candidate_commit']=='44dbaa377e9931b466639e2d82621eb8b4156663'
 assert m['candidate_tree']=='8e5f424cf63b53a9bcbdfb1fc6ea90c6bb446168' and m['baseline_commit']==j['pin']
 assert m['runner_sha256']==sha(root/'tools/provenance-run.py') and m['clean_before'] and m['clean_after'] and m['verdict_cache_disabled']
 assert m['exit_status']==m['child_exit_status']==0
 assert datetime.fromisoformat(m['started_utc'])<=datetime.fromisoformat(m['finished_utc']) and m['duration_seconds']>=0 and m['command_argv']
 log=p/'command.log'; assert sha(log)==m['log_sha256'] and all(s in log.read_text() for s in phrases)
 print(name,'verified')
print('PASS: four exact committed-candidate stub guard records verified')
