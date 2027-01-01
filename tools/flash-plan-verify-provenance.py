"""Verify exact source candidate results; CI separately replays the checks."""
from datetime import datetime
import hashlib
import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-flash-plan/provenance"
expected={"check":"0 lint findings","native":"picked=137 executed=137 passed=137 failed=0","ubsan":"picked=137 executed=137 passed=137 failed=0","replay":"\"beginCases\":68,\"exactBlocks\":60,\"finishCases\":4,\"compressionCases\":12,\"byteIdenticalCompression\":10","workflow":"PASS: YAML parsed"}
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
for name,phrase in expected.items():
    path=evidence/name
    manifest=json.loads((path/"manifest.json").read_text())
    assert manifest["candidate_commit"]=="90a565ed725615b43627d589cb2ccc871ffca15f"
    assert manifest["candidate_tree"]=="0e2bd7322054561f82563baa16edf24928315190"
    assert manifest["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert manifest["runner_sha256"]==runner and manifest["clean_before"] and manifest["clean_after"] and manifest["verdict_cache_disabled"]
    assert manifest["exit_status"]==manifest["child_exit_status"]==0
    assert datetime.fromisoformat(manifest["started_utc"])<=datetime.fromisoformat(manifest["finished_utc"])
    assert manifest["duration_seconds"]>=0 and manifest["command_argv"]
    log=path/"command.log"
    assert manifest["log_sha256"]==hashlib.sha256(log.read_bytes()).hexdigest()
    assert phrase in log.read_text(),name
    print(name,"record verified")
assert hashlib.sha256((root/"evidence/port-004-flash-plan/baseline.json").read_bytes()).hexdigest()=="fb299e9494efdf2cd8dd136627a563c1687875cb3814782023703fa8d89bb78d"
print("PASS: 5 flash planning provenance records")
