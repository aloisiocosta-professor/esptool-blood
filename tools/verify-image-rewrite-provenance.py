"""Verify exact committed candidate header rewrite results."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-rewrite/provenance"
expected={
    "differential":(0,["picked=16 executed=16 passed=16 failed=0",'"parityMatches":207','"documentedDifferences":12','"boundaryChecks":6','"unexpected":0']),
    "ubsan":(0,["picked=16 executed=16 passed=16 failed=0"]),
    "full-native":(0,["picked=312 executed=312 passed=312 failed=0"]),
    "workflow":(0,["PASS: workflow YAML parsed"]),
    "asan":(1,["LeakSanitizer has encountered a fatal error"]),
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name,(status,phrases) in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="9e53a344d0cd3ce4bd6a98c1d5fcecfab31196da"
    assert m["candidate_tree"]=="7a8de5e7b01c7227909d55d80f5fa17a61916915"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==status
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert all(phrase in log.read_text() for phrase in phrases),name
    if name=="differential":
        assert "ba1ed37482e8cc988ec3aeca88e33c96202815c81999a176c76ab4c7cf931e7e" in log.read_text()
        assert log.read_text().count("picked=16 executed=16 passed=16 failed=0")==2
    print(name,"record verified, exit",status)
print("PASS: 5 image rewrite validation manifests verified")
