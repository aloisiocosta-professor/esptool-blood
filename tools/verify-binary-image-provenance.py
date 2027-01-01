"""Verify exact committed binary-image/Base64 validation records."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-binary/provenance"
expected={
    "differential":(0,["picked=167 executed=167 passed=167 failed=0",'"imageParity":74','"imageDifferences":4','"base64BrowserEntry":84','"base64NodeDifferences":18','"stubHashes":30','"boundaryChecks":4','"unexpected":0']),
    "ubsan":(0,["picked=167 executed=167 passed=167 failed=0"]),
    "full-native":(0,["picked=296 executed=296 passed=296 failed=0"]),
    "workflow":(0,["PASS: workflow YAML parsed"]),
    "asan":(1,["LeakSanitizer has encountered a fatal error"]),
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name,(status,phrases) in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="f625095557fd3533483eda5cc374f7a375fb606a"
    assert m["candidate_tree"]=="60af68d53a5ba277d867d0bb10073d71e19770d8"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==status
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert all(phrase in log.read_text() for phrase in phrases),name
    if name=="differential":
        assert "7220d6e4ab028426c89dad2a6151ad05ad195b82d32923e5155c8e423803c3d1" in log.read_text()
        assert log.read_text().count("picked=167 executed=167 passed=167 failed=0")==2
    print(name,"record verified, exit",status)
print("PASS: 5 binary image validation manifests verified")
