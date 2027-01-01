"""Validate exact committed five-family evidence and prior-family regressions."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
base=root/"evidence/port-004-chip-observation-extra"
evidence=base/"provenance"
expected={
    "extra-replay":["picked=7 executed=7 passed=7 failed=0",'"runtime": "native", "cases": 4192, "shortOutputChecks": 4101, "unexpectedDivergences": 0','"runtime":"wasm","cases":4192,"shortOutputChecks":4101,"unexpectedDivergences":0'],
    "original-replay":["picked=6 executed=6 passed=6 failed=0",'"runtime": "native", "cases": 1771, "shortOutputChecks": 1708, "unexpectedDivergences": 0','"runtime":"wasm","cases":1771,"shortOutputChecks":1708,"unexpectedDivergences":0'],
    "full-native":["picked=149 executed=149 passed=149 failed=0"],
    "full-vm":["picked=96 executed=96 passed=96 failed=0"],
    "full-ubsan":["picked=149 executed=149 passed=149 failed=0"],
    "hashes":["f6be3ce8341cbf9578d737948a4a554cfe1fd887dee2d00128a77217853e9813  libprotocol.so","fb6fa649834c70132c55ebde38cf2696fc364d39168679ecf4007e59082e4911  protocol.wasm"],
    "yaml":["PASS: old and new observation workflow gates retained"],
}
fixtures={
    "esp32c2.json":"3053658c86e9fe9672ca1107727401891f17e60fdf8beae59ebef10d4bd0155b",
    "esp32c6.json":"7a04e0b1b5102b45da66b2b2e7a14e4ca2af1e414def34d016e8d02a520b2e13",
    "esp32h2.json":"abd715b076894f687247eb141c095fffcfdecdaeeedf45ffeaa7621e17273aaa",
    "esp32h21.json":"784dea07b25344ee72ae4af04b250cee706b9fb45be11761ce781edee8e6cb9f",
    "esp32h4.json":"7121b476ac43adb6d56406589b61463cd4f80b7093cc052520a802519eb6ebb8",
}
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for f,d in fixtures.items(): assert sha(base/f)==d
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=sha(root/"tools/provenance-run.py")
for name,phrases in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="a68d21486fd42b6c748001d6badf2d0bd01afd13"
    assert m["candidate_tree"]=="202afec95ea9c89498b85fb6f707211893db64da"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert sha(log)==m["log_sha256"]
    assert all(p in log.read_text() for p in phrases),name
    print(name,"record verified")
print("PASS: 7 additional-family committed-candidate records verified")
