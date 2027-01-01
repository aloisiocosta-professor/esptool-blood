"""Verify exact compiled progress candidate records and observational metrics."""
from datetime import datetime
from pathlib import Path
import hashlib
import json
root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-compressed-progress/compiled/provenance"
expected={
    "check":["0 lint findings"],
    "native":["picked=175 executed=175 passed=175 failed=0"],
    "ubsan":["picked=175 executed=175 passed=175 failed=0"],
    "replay":["picked=21 executed=21 passed=21 failed=0","picked=11 executed=11 passed=11 failed=0 skipped=0 refused=0"],
    "wasm-compiled":["Node compiled Blood WASM"],
    "native-compiled":["Python ctypes compiled Blood native"],
    "artifact-hashes":["dd5dd130aea3175aee0177c60a03cd866d348ff5dd471e62babf61fc942409d6","0e39744bb9c1cead526f3ccf4e8d9f7addadf1345b372f8173c1daf8098b7ba1"],
}
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
for name,phrases in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="0119add27906fe466b776af653cfaefecccd605d"
    assert m["candidate_tree"]=="f54c5bf3b7e4f8a0e323f156c5f82a6096ff634f"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert m["log_sha256"]==hashlib.sha256(log.read_bytes()).hexdigest()
    for phrase in phrases: assert phrase in log.read_text(),name
    if name in ("wasm-compiled","native-compiled"):
        d=json.loads(log.read_text())
        assert (d["cases"],d["blocks"],d["guards"],d["repetitions"])==(8,124,8,3)
        assert len(d["measurements"])==8 and sum(x["blocks"] for x in d["measurements"])==124
        bound=next(x for x in d["measurements"] if x["id"]=="bound-1MiB")
        assert (bound["prepared"],bound["compressed"],bound["blocks"],bound["workBound"])==(1048576,4396,9,9460021)
        assert 0<=bound["minMs"]<=bound["medianMs"]<=bound["maxMs"]
    print(name,"record verified")
print("PASS: 7 compiled progress provenance records; 8 cases, 124 boundaries, 8 guards in both compiled runtimes")
