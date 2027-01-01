"""Verify exact Intel HEX committed candidate, logs, status and hashes."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-intelhex/provenance"
expected={
    "differential":(0,["picked=99 executed=99 passed=99 failed=0",'"parityMatches":85','"documentedDifferences":9','"boundaryChecks":4','"unexpected":0']),
    "ubsan":(0,["picked=99 executed=99 passed=99 failed=0"]),
    "full-native":(0,["picked=228 executed=228 passed=228 failed=0"]),
    "workflow":(0,["PASS: workflow YAML parsed"]),
    "asan":(1,["LeakSanitizer has encountered a fatal error"]),
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name,(status,phrases) in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="789c2b6f3dcce6457605b848b663f5078a776eb7"
    assert m["candidate_tree"]=="07c602ded8799b30402074b7791f25be3f7804b6"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==status
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert all(phrase in log.read_text() for phrase in phrases),name
    if name=="differential":
        assert "eb3777a600c357cee8df8b99b1e5fdebc3acfc85b06feca6bdeeda2ef7aeaf09" in log.read_text()
        assert log.read_text().count("picked=99 executed=99 passed=99 failed=0")==2
    print(name,"record verified, exit",status)
print("PASS: 5 Intel HEX validation manifests verified")
