"""Verify exact source candidate multi-file flash records; CI reruns native replay."""
from datetime import datetime
from pathlib import Path
import hashlib
import json
root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-multi-file/provenance"
expected={"check":"ok: check","native":"picked=521 executed=521 passed=521 failed=0","ubsan":"picked=521 executed=521 passed=521 failed=0","replay":"picked=18 executed=18 passed=18 failed=0","workflow":"PASS: YAML parsed"}
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
for name,phrase in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="5e3418b7ed8eb3cfffaf990ab8d75d1bfb48be41"
    assert m["candidate_tree"]=="09e2d1a1558bf09591755674b50648419fb40be2"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert m["log_sha256"]==hashlib.sha256(log.read_bytes()).hexdigest()
    assert phrase in log.read_text(),name
    print(name,"record verified")
assert hashlib.sha256((root/"evidence/port-004-multi-file/baseline.json").read_bytes()).hexdigest()=="951a26d757f6b14afa00e08f3d3ee1aedeec5a982c1335f1b69694a30dad41ee"
print("PASS: 5 multi-file flash provenance records")
