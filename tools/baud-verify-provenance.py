"""Validate exact source provenance; CI separately replays current candidate."""
import hashlib,json
from datetime import datetime
from pathlib import Path
root=Path(__file__).resolve().parents[1];base=root/'evidence/port-003-baud'
expected={'integrated':(0,['picked=507 executed=507 passed=507 failed=0','PASS: 36 baud checks','PASS: 53 connect checks','PASS: 44 async ROM checks','PASS: 23 WebUSB checks']), 'asan':(1,['LeakSanitizer does not work under ptrace'])}
runner=hashlib.sha256((root/'tools/provenance-run.py').read_bytes()).hexdigest()
assert {p.parent.name for p in (base/'provenance').glob('*/manifest.json')}==set(expected)
for name,(rc,phrases) in expected.items():
    p=base/'provenance'/name;m=json.loads((p/'manifest.json').read_text());log=p/'command.log'
    assert m['candidate_commit']=='b71aca9bacf8f78f69db90b6261a9fc030a9439d' and m['candidate_tree']=='350333bfb6d7fee3de07fb883aae2b4655644842'
    assert m['baseline_commit']=='a7d2f6ff48eafa1a51b13986d9ea4a975e565912' and m['runner_sha256']==runner
    assert m['clean_before'] and m['clean_after'] and m['verdict_cache_disabled'] and m['exit_status']==m['child_exit_status']==rc
    assert datetime.fromisoformat(m['started_utc'])<=datetime.fromisoformat(m['finished_utc']) and m['duration_seconds']>=0 and m['command_argv']
    assert m['log_sha256']==hashlib.sha256(log.read_bytes()).hexdigest() and all(x in log.read_text() for x in phrases)
    if name=='integrated':assert log.read_text().count('PASS: 36 baud checks')>=2
    print(name,'record verified','(local BLOCKED; hosted ASan required)' if rc else '')
assert hashlib.sha256((base/'baseline.json').read_bytes()).hexdigest()=='c491eca578f8d09fd244de3ade8fbc1c78bf63acb9875410cf69c20151ca127e'
print('PASS: 2 exact baud evidence records')
