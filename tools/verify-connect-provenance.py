"""Verify exact connect candidate records; CI reruns behavior on final SHA."""
from datetime import datetime
from pathlib import Path
import hashlib
import json

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-003-connect/provenance"
expected={
    "check":"ok: check",
    "lint":"ok: 0 lint findings",
    "native":"picked=149 executed=149 passed=149 failed=0",
    "vm":"picked=85 executed=85 passed=85 failed=0",
    "ubsan":"picked=149 executed=149 passed=149 failed=0",
    "native-build":"ok: built esp_proto -> libprotocol.so",
    "wasm-build":"ok: built esp_proto -> protocol.wasm",
    "artifact-hashes":"protocol.wasm",
    "connect-replay":"PASS: 30 connect checks",
    "rom":"PASS: 44 async ROM checks",
    "lifecycle":"PASS: 26 lifecycle and reset checks",
    "session":"PASS: 27 async command checks",
    "serial":"pass 13",
    "workflow":"PASS: ci.yml",
    "asan":"LeakSanitizer has encountered a fatal error",
    "chrome":"Chrome exited: 127/null",
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name,phrase in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="a35396a5a44a0a4cf1a88de0b748afeb55216026"
    assert m["candidate_tree"]=="76f79abdc1d6e198c2c56e35278aa97fa33049ef"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==(1 if name in ("asan","chrome") else 0)
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert phrase in log.read_text(),name
    if name=="connect-replay":
        assert hashlib.sha256((root/"evidence/port-003-connect/baseline.json").read_bytes()).hexdigest() in log.read_text()
        assert log.read_text().count("picked=5 executed=5 passed=5 failed=0")==2
    print(name,"record verified",m["exit_status"])
print("PASS: 16 exact connect validation manifests verified")
