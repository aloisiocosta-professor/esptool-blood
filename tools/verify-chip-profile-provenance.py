"""Verify exact committed chip-profile candidate evidence and retained log hashes."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-chip-profiles/provenance"
expected={
    "profile-replay":["picked=7 executed=7 passed=7 failed=0",'"runtime": "native", "cases": 7166, "shortOutputChecks": 6539, "unexpectedDivergences": 0','"runtime":"wasm","cases":7166,"shortOutputChecks":6539,"unexpectedDivergences":0'],
    "full-native":["picked=136 executed=136 passed=136 failed=0"],
    "full-vm":["picked=83 executed=83 passed=83 failed=0"],
    "full-ubsan":["picked=136 executed=136 passed=136 failed=0"],
    "hashes":["0c969ef5918133ef24017d24f6a5df8111027929c86290cb4e0699a5706a70e8  libprotocol.so","6700fae21b1d2037842f3f2e35708ea2aa5ced24746e29b11523344807e6f5ef  protocol.wasm"],
    "yaml":["PASS: dedicated workflow YAML parsed"],
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
sha=lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(root/"evidence/port-004-chip-profiles/baseline.json")=="d9001620254444b01f5051013e841cdb77e12804b405b4f63646d97ed7a54ac0"
runner=sha(root/"tools/provenance-run.py")
for name,phrases in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="3d5d93ccf15ff3cb9127027bd2e07232427a6bc9"
    assert m["candidate_tree"]=="542966e09f1c27b37a813a26d0666c0d0a9a7e52"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert sha(log)==m["log_sha256"]
    assert all(phrase in log.read_text() for phrase in phrases),name
    print(name,"record verified")
print("PASS: 6 chip profile committed-candidate records verified")
