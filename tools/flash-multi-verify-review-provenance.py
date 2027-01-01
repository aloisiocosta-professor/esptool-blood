"""Verify exact source candidate multi-file flash records; CI reruns native replay."""
from datetime import datetime
from pathlib import Path
import hashlib
import json
root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-multi-file/review/provenance"
expected={"check":"ok: check","native":"picked=522 executed=522 passed=522 failed=0","ubsan":"picked=522 executed=522 passed=522 failed=0","replay":"picked=19 executed=19 passed=19 failed=0"}
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
for name,phrase in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="11a7751bfcbcda3d2edde52e113eeef2e6861e0d"
    assert m["candidate_tree"]=="090761dbf2fe45f66914425d9ff30a3e918fb6d9"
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
assert hashlib.sha256((root/"evidence/port-004-multi-file/review/erase-baseline.json").read_bytes()).hexdigest()=="1e3521801a4411e4fdb1861054d27dcfa7b71d71f4df33768dbf4dab4a6606b8"
assert "picked=1 executed=1 passed=1 failed=0" in (evidence/"replay/command.log").read_text()
assert "exit=1" in (root/"evidence/port-004-multi-file/review/erase-red.log").read_text()
print("PASS: 4 exact erase-review provenance records")
