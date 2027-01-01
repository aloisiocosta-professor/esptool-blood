"""Verify exact source candidate flash transfer records; CI reruns native replay."""
from datetime import datetime
from pathlib import Path
import hashlib
import json
root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-flash-transfer/provenance"
expected={"check":"0 lint findings","native":"picked=154 executed=154 passed=154 failed=0","ubsan":"picked=154 executed=154 passed=154 failed=0","replay":"picked=17 executed=17 passed=17 failed=0","workflow":"PASS: YAML parsed"}
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
for name,phrase in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="478e05cbfa50337010f978d3eb4e9ab9ad664587"
    assert m["candidate_tree"]=="dd7b452ba3012e350c60eecd1fc7737cc0c046eb"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert m["log_sha256"]==hashlib.sha256(log.read_bytes()).hexdigest()
    assert phrase in log.read_text(),name
    print(name,"record verified")
assert hashlib.sha256((root/"evidence/port-004-flash-transfer/baseline.json").read_bytes()).hexdigest()=="21a31a39f754c4b9f85dafdb225c735cc0e273c5eaba7df632c7b304b77b4914"
print("PASS: 5 flash transfer provenance records")
