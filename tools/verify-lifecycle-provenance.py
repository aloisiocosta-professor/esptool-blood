"""Verify exact serial lifecycle candidate records; CI independently reruns."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-002-lifecycle/provenance"
expected={
    "baseline":"PASS: exact baseline traces",
    "check":"ok: check",
    "lint":"ok: 0 lint findings",
    "native":"picked=132 executed=132 passed=132 failed=0",
    "vm":"picked=3 executed=3 passed=3 failed=0",
    "ubsan":"picked=132 executed=132 passed=132 failed=0",
    "wasm-build":"ok: built esp_proto -> protocol.wasm",
    "lifecycle":"PASS: 17 lifecycle and reset checks",
    "serial":"pass 13",
    "session":"PASS: 27 async command checks",
    "workflow":"PASS: workflow parsed",
    "artifact-hash":"protocol.wasm",
    "chrome":"Chrome exited: 127/null",
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name, phrase in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="7a7b504423a77e7faf83766dd2cba0041807a4df"
    assert m["candidate_tree"]=="65a8f8529cc9916fad0cc484d9a6691baee4afb5"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==(1 if name=="chrome" else 0)
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert phrase in log.read_text(),name
    print(name,"record verified")
print("PASS: 13 lifecycle candidate manifests verified")
