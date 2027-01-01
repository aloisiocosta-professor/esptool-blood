"""Verify committed exact-source records; CI independently replays tests."""
import hashlib
import json
from datetime import datetime
from pathlib import Path
root=Path(__file__).resolve().parents[1]
evidence=root/'evidence/port-003-flash-read'
expected={
    'check':(0,'ok: check'), 'lint':(0,'0 lint findings'),
    'native':(0,'picked=255 executed=255 passed=255 failed=0'),
    'vm':(0,'picked=5 executed=5 passed=5 failed=0'),
    'replay':(0,'"randomProgressCases": 1024'),
    'ubsan':(0,'picked=255 executed=255 passed=255 failed=0'),
    'asan':(1,'LeakSanitizer does not work under ptrace'),
}
assert {x.parent.name for x in (evidence/'provenance').glob('*/manifest.json')}==set(expected)
runner=hashlib.sha256((root/'tools/provenance-run.py').read_bytes()).hexdigest()
for name,(rc,phrase) in expected.items():
    path=evidence/'provenance'/name
    manifest=json.loads((path/'manifest.json').read_text())
    assert manifest['candidate_commit']=='b873666c905dccbcca29055e063dc6e3d026a95e'
    assert manifest['candidate_tree']=='b631009137ca9fe8e37ed8b2b4cb18e9f01a75b9'
    assert manifest['baseline_commit']=='a7d2f6ff48eafa1a51b13986d9ea4a975e565912'
    assert manifest['runner_sha256']==runner and manifest['clean_before'] and manifest['clean_after'] and manifest['verdict_cache_disabled']
    assert manifest['exit_status']==manifest['child_exit_status']==rc
    assert datetime.fromisoformat(manifest['started_utc'])<=datetime.fromisoformat(manifest['finished_utc'])
    assert manifest['duration_seconds']>=0 and manifest['command_argv']
    log=path/'command.log'
    assert manifest['log_sha256']==hashlib.sha256(log.read_bytes()).hexdigest()
    assert phrase in log.read_text(),name
    print(name,'record verified', '(local BLOCKED; CI required)' if rc else '')
assert hashlib.sha256((evidence/'baseline.json').read_bytes()).hexdigest()=='55f79588b67ac86d809925e808601623bfbc518f287f1ae67dd00b827724ff70'
print('PASS: 7 flash read provenance records')
