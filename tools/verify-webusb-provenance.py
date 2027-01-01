"""Verify exact WebUSB candidate records without substituting for CI."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-002-webusb/provenance"
expected={
    "baseline":"PASS: exact WebUSB baseline traces",
    "check":"ok: check",
    "lint":"ok: 0 lint findings",
    "native":"picked=143 executed=143 passed=143 failed=0",
    "vm":"picked=3 executed=3 passed=3 failed=0",
    "ubsan":"picked=143 executed=143 passed=143 failed=0",
    "wasm-build":"ok: built esp_proto -> protocol.wasm",
    "webusb":"PASS: 23 WebUSB checks",
    "lifecycle":"PASS: 26 lifecycle and reset checks",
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
    assert m["candidate_commit"]=="a3a070a6338c3aadcb12c8f7d9a93b7f4112345c"
    assert m["candidate_tree"]=="c3de5ee415c4bea9037192ff7b2338658bc7e337"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==(1 if name=="chrome" else 0)
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert phrase in log.read_text(),name
    print(name,"record verified")
print("PASS: 14 WebUSB candidate manifests verified")
