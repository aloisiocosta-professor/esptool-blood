"""Validate async session committed-candidate records; CI separately reruns tests."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-003-async/provenance"
names="check lint native vm ubsan native-build wasm-build async-host serial session-replay artifact-hashes browser-retention asan chrome".split()
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(names)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
required={
    "native":"picked=129 executed=129 passed=129 failed=0",
    "ubsan":"picked=129 executed=129 passed=129 failed=0",
    "vm":"picked=76 executed=76 passed=76 failed=0",
    "async-host":"PASS: 27 async command checks",
    "serial":"pass 11",
    "session-replay":"picked=18 executed=18 passed=18 failed=0",
    "asan":"LeakSanitizer has encountered a fatal error",
    "chrome":"Chrome exited: 127/null",
}
for name in names:
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="187c1c13de5968d453a19c28095aace333afcfee"
    assert m["candidate_tree"]=="00d233fe8dedc05cfe4fdc5b0571c7ea57988d0b"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==(1 if name in ("asan","chrome") else 0)
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    if name in required: assert required[name] in log.read_text(), name
    print(name,"record verified, exit",m["exit_status"])
print("PASS: 14 async validation manifests verified")
