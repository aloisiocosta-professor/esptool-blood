"""Verify exact deferred dispatch correction records."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-002-lifecycle/review-fixes/dispatch/provenance"
expected={
    "wasm-build":"ok: built esp_proto -> protocol.wasm",
    "lifecycle":"PASS: 26 lifecycle and reset checks",
    "serial":"pass 13",
    "session":"PASS: 27 async command checks",
    "workflow":"PASS: workflow parsed",
    "retained":"PASS: 11 corrected lifecycle integration manifests verified",
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name, phrase in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="543f691a096bed50637f54f9eedd8c55df3da642"
    assert m["candidate_tree"]=="85fe41911fea88dc12aa509f2a56e47d1021b185"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert phrase in log.read_text(),name
    print(name,"record verified")
print("PASS: 6 lifecycle dispatch correction manifests verified")
