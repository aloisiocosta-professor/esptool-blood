"""Verify exact committed seven-family candidate and its retained actual-source corpora."""
from datetime import datetime
from pathlib import Path
import hashlib,json
root=Path(__file__).resolve().parents[1]
evidence=root/'evidence/port-004-chip-observation-remaining'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
corpora={'esp32c5':'f8d5addb25a9aeb9f190626876fc77f40001448dfb4845b3c94b1cace300ceaf','esp32c61':'1d0f1fb9c7627b38c59038a16875369819ce53be90d5d310006c5e6731540370','esp32e22':'244b7b2683adba91ccf8c3c18b42f740a37a0082bc273b2680afe55284b042a5','esp32p4':'3fc9e48bc2cd5f7843275d9fc0686a4c13cce8b73f28de22f0bc8c305e5ca2ae','esp32s2':'d40d0d2ef7a5c1193c5fe699622b9059c27820e7246fb1a6997b6449822b3f3a','esp32s31':'b6aae1999839633b8bd91fd850de405a62e55b49554e52ab0146f11cc17f7bbf','esp8266':'419a3f8a381649d7944378e39c5509bd3afe1809655ff5c37bc4c880b8ff0b24'}
assert {p.stem for p in evidence.glob('*.json')}==set(corpora)
rows=[];snapshots=0
for family,digest in corpora.items():
 p=evidence/(family+'.json'); assert sha(p)==digest
 j=json.loads(p.read_text());assert j['upstream']=='a7d2f6ff48eafa1a51b13986d9ea4a975e565912' and j['family']==family
 snapshots+=len(j['cases']);rows.extend(v for item in j['cases'] for v in item['results'].values())
assert snapshots==802 and len(rows)==5728 and sum('error' in v for v in rows)==96 and sum('Unknown OUI' in v['errors'] for v in rows)==3
expected={'remaining-replay':['picked=4 executed=4 passed=4 failed=0','"sourceOutcomes":5728,"intentionalUnknownOUI":3,"guardCases":44','"runtime": "native", "cases": 5772, "shortOutputChecks": 5629, "unexpectedDivergences": 0','"runtime":"wasm","cases":5772,"shortOutputChecks":5629,"unexpectedDivergences":0','0d45c85781e17d7a11fca1be2a7422c68ea510006184aae1abad0a70a0888998  libprotocol.so','d026814ac51b16ac35b499f2169d15a9bb1a7e8c5b8d6ba76fa40f6383ff68ee  protocol.wasm'],'original-replay':['"runtime": "native", "cases": 1764, "shortOutputChecks": 1708, "unexpectedDivergences": 0','"runtime":"wasm","cases":1764,"shortOutputChecks":1708,"unexpectedDivergences":0'],'extra-replay':['"runtime": "native", "cases": 4192, "shortOutputChecks": 4101, "unexpectedDivergences": 0','"runtime":"wasm","cases":4192,"shortOutputChecks":4101,"unexpectedDivergences":0'],'full-native':['picked=507 executed=507 passed=507 failed=0'],'full-ubsan':['picked=507 executed=507 passed=507 failed=0'],'observation-vm':['picked=17 executed=17 passed=17 failed=0'],'yaml':['PASS: observation workflow retained old and added new replays']}
proof=evidence/'provenance'
assert {p.parent.name for p in proof.glob('*/manifest.json')}==set(expected)
for name,phrases in expected.items():
 p=proof/name;m=json.loads((p/'manifest.json').read_text())
 assert m['candidate_commit']=='36bab4a23ac2d4fc85d2d3f7ed309fdd3fb0f2d7' and m['candidate_tree']=='5c39b82ad152c8a6e5f65e7d70a47be9e378716f'
 assert m['baseline_commit']=='a7d2f6ff48eafa1a51b13986d9ea4a975e565912' and m['runner_sha256']==sha(root/'tools/provenance-run.py')
 assert m['clean_before'] and m['clean_after'] and m['verdict_cache_disabled'] and m['exit_status']==m['child_exit_status']==0
 assert datetime.fromisoformat(m['started_utc'])<=datetime.fromisoformat(m['finished_utc']) and m['duration_seconds']>=0 and m['command_argv']
 log=p/'command.log';assert sha(log)==m['log_sha256'] and all(s in log.read_text() for s in phrases),name
 print(name,'verified')
print('PASS: seven exact committed-candidate remaining observations verified')
