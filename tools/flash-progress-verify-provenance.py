"""Verify exact candidate provenance; replay and CI separately execute tests."""
from datetime import datetime
from pathlib import Path
import hashlib
import json
root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-compressed-progress/provenance"
expected={"check":["0 lint findings"],"native":["picked=173 executed=173 passed=173 failed=0"],"ubsan":["picked=173 executed=173 passed=173 failed=0"],"replay":["picked=19 executed=19 passed=19 failed=0","picked=9 executed=9 passed=9 failed=0 skipped=0 refused=0"],"workflow":["PASS: YAML parsed"]}
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
for name,phrases in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="9143f01292451862f874afa468dd3e595a1f5858"
    assert m["candidate_tree"]=="7d74a00288fa6a61e2616b4b2c90d604a525d9b5"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert m["log_sha256"]==hashlib.sha256(log.read_bytes()).hexdigest()
    for phrase in phrases: assert phrase in log.read_text(),name
    print(name,"record verified")
base=root/"evidence/port-004-compressed-progress"
assert hashlib.sha256((base/"baseline.json").read_bytes()).hexdigest()=="bf2ea1343ef1e14d5f53a5e8e17b0a02672bdc48c7695b5e89075030dea3fee1"
assert hashlib.sha256((base/"transport-baseline.json").read_bytes()).hexdigest()=="371bcc4f1b06f23f6ef95eeac2211c5183023cb297fd927213a29ad93ee26ef9"
d=json.loads((base/"transport-baseline.json").read_text())
assert len(d["cases"])==8 and sum(len(c["blocks"]) for c in d["cases"])==124 and sum(len(c["events"]) for c in d["cases"])==540
print("PASS: 5 compressed progress provenance records; 8 cases, 124 blocks, 540 events")
