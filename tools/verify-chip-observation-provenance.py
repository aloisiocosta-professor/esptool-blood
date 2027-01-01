"""Verify stable-register observation evidence from exact committed candidate."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
base=root/"evidence/port-004-chip-observation"
evidence=base/"provenance"
expected={
    "observation-replay":["picked=6 executed=6 passed=6 failed=0",'"runtime": "native", "cases": 1776, "shortOutputChecks": 1708, "unexpectedDivergences": 0','"runtime":"wasm","cases":1776,"shortOutputChecks":1708,"unexpectedDivergences":0'],
    "full-native":["picked=142 executed=142 passed=142 failed=0"],
    "full-vm":["picked=89 executed=89 passed=89 failed=0"],
    "full-ubsan":["picked=142 executed=142 passed=142 failed=0"],
    "hashes":["a4ba9e569d24ff78c6a7bfbcb8fb176f363e423d71130aec908d762ff0c53046  libprotocol.so","1bed4feb13528ce7f6bfad5545587222be4b6cf7284d03f9d3c25f42476a1492  protocol.wasm"],
    "yaml":["PASS: dedicated observation workflow YAML parsed"],
}
fixtures={"esp32.json":"b27d58464f9fd1035a1ab02548ddd2d9be73404c4ef9da4d2de95b47b1c6fc04","esp32s3.json":"1796e4dd2e8e1e7e09ade428b7b22d4b8070cca1e8ea30aaa743df974cbe7479","esp32c3.json":"21f6dd1bd68926c872cba43f4dc542ff8980947b091ae0300a8a2ffd5258c78e"}
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for f,d in fixtures.items(): assert sha(base/f)==d
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=sha(root/"tools/provenance-run.py")
for name,phrases in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="681a74b40a57327448c1b1bb85f6a5a302ca480b"
    assert m["candidate_tree"]=="f79cb3761c2af59e983a210b66b14b4d5d75d810"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert sha(log)==m["log_sha256"]
    assert all(p in log.read_text() for p in phrases),name
    print(name,"record verified")
print("PASS: 6 observation committed-candidate records verified")
