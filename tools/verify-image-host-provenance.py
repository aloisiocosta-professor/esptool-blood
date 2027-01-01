"""Validate retained clean-source image host test evidence."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
evidence=root/"evidence/port-004-image-host/provenance"
expected={
    "node":["PASS: 579 image host checks","PASS: 30 pinned stub decoded lengths","0e43ab7b25e5c279e87260f65a31c4c2be3dfde4c8bac3d9d313789d7ce2ddea","eb3777a600c357cee8df8b99b1e5fdebc3acfc85b06feca6bdeeda2ef7aeaf09","7220d6e4ab028426c89dad2a6151ad05ad195b82d32923e5155c8e423803c3d1","ba1ed37482e8cc988ec3aeca88e33c96202815c81999a176c76ab4c7cf931e7e"],
    "browser":["PASS: 579 image host checks; Blood WASM, no hardware"],
    "full-native":["picked=503 executed=503 passed=503 failed=0"],
}
assert {p.parent.name for p in evidence.glob("*/manifest.json")}==set(expected)
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
for name,phrases in expected.items():
    path=evidence/name
    m=json.loads((path/"manifest.json").read_text())
    assert m["candidate_commit"]=="1747dd9461a6f46f78ebf96431fc70aac96285d6"
    assert m["candidate_tree"]=="e4c7f41d616d5b04a290f84faed00f32b75a8f9f"
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"]>=0 and m["command_argv"]
    log=path/"command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest()==m["log_sha256"]
    assert all(phrase in log.read_text() for phrase in phrases),name
    print(name,"record verified, exit 0")
print("PASS: three image host provenance manifests")
