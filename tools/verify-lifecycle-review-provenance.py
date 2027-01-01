"""Verify corrected integrated lifecycle candidate records."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-002-lifecycle/review-fixes/provenance"
expected={
    "check":"ok: check",
    "lint":"ok: 0 lint findings",
    "native":"picked=140 executed=140 passed=140 failed=0",
    "ubsan":"picked=140 executed=140 passed=140 failed=0",
    "wasm-build":"ok: built esp_proto -> protocol.wasm",
    "lifecycle":"PASS: 20 lifecycle and reset checks",
    "serial":"pass 13",
    "session":"PASS: 27 async command checks",
    "workflow":"PASS: workflow parsed",
    "retained":"PASS: 13 lifecycle candidate manifests verified",
    "flash-provenance":None,
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name, phrase in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="76f30150086a2090dc8d4466632f7800924ceb38"
    assert m["candidate_tree"]=="7d2ea27db0ccd1cdf3e6630f7ae2bf45bd4651cb"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    if phrase is not None: assert phrase in log.read_text(),name
    print(name,"record verified")
print("PASS: 11 corrected lifecycle integration manifests verified")
