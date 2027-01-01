"""Verify exact async ROM committed-source validation records. CI reruns them."""
from datetime import datetime
from pathlib import Path
import hashlib
import json

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-003-rom-async/provenance"
expected={
    "check": "ok: check",
    "lint": "ok: 0 lint findings",
    "native": "picked=133 executed=133 passed=133 failed=0",
    "vm": "picked=80 executed=80 passed=80 failed=0",
    "ubsan": "picked=133 executed=133 passed=133 failed=0",
    "native-build": "ok: built esp_proto -> libprotocol.so",
    "wasm-build": "ok: built esp_proto -> protocol.wasm",
    "artifacts": "protocol.wasm",
    "upstream-replay": "PASS: 44 async ROM checks",
    "session": "PASS: 27 async command checks",
    "serial": "pass 13",
    "workflow": "PASS: workflow parsed",
    "asan": "LeakSanitizer has encountered a fatal error",
    "chrome": "Chrome exited: 127/null",
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name,phrase in expected.items():
    path=evidence/name
    manifest=json.loads((path/"manifest.json").read_text())
    assert manifest["candidate_commit"]=="baa79374c80f21179bf881424c953433b4c3f24e"
    assert manifest["candidate_tree"]=="34e879d9826902c0a09dab81a5ae31b49f4c3bbb"
    assert manifest["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert manifest["runner_sha256"]==runner and manifest["clean_before"] and manifest["clean_after"]
    assert manifest["verdict_cache_disabled"]
    assert manifest["exit_status"]==manifest["child_exit_status"]==(1 if name in ("asan","chrome") else 0)
    assert datetime.fromisoformat(manifest["started_utc"])<=datetime.fromisoformat(manifest["finished_utc"])
    assert manifest["duration_seconds"]>=0 and manifest["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==manifest["log_sha256"]
    assert phrase in log.read_text(),name
    if name=="upstream-replay":
        for name2 in ("rom","security","identity"):
            base=root/"evidence"/("port-003-"+name2)/"baseline.json"
            assert hashlib.sha256(base.read_bytes()).hexdigest() in log.read_text()
    print(name,"record verified",manifest["exit_status"])
print("PASS: 14 exact async ROM validation manifests verified")
