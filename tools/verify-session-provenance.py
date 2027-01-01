"""Verify the immutable local rerun evidence attached to PORT-003."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
evidence = root / "evidence/port-003-session/provenance"
expected = {
    "check": 0, "lint": 0, "vm": 0, "native": 0, "ubsan": 0, "native-build": 0,
    "wasm-build": 0, "session-replay": 0, "repeated-session-replay": 0,
    "regression-checksum": 0, "regression-slip": 0, "regression-md5": 0,
    "regression-packet": 0, "regression-serial": 0, "regression-retention": 0,
    "artifact-hashes": 0, "vm-effectful-refusal": 2, "asan": 1, "bloodport": 1,
    "wrapper-failure": 23,
}
runner_sha = hashlib.sha256((root / "tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")} == set(expected)
for name, rc in sorted(expected.items()):
    run = evidence / name
    d = json.loads((run / "manifest.json").read_text())
    assert d["candidate_commit"] == "ea34221afbc9cb54d3b92c26258ef7b4e535e73a", name
    assert d["candidate_tree"] == "9aa1950402d90acc974540085beb8a7774bc8079", name
    assert d["baseline_commit"] == "a7d2f6ff48eafa1a51b13986d9ea4a975e565912", name
    assert d["runner_sha256"] == runner_sha and d["clean_before"] and d["clean_after"], name
    assert d["verdict_cache_disabled"], name
    assert d["exit_status"] == rc and d["child_exit_status"] == rc, name
    assert datetime.fromisoformat(d["started_utc"]) <= datetime.fromisoformat(d["finished_utc"]), name
    assert d["duration_seconds"] >= 0 and d["command_argv"], name
    assert hashlib.sha256((run / "command.log").read_bytes()).hexdigest() == d["log_sha256"], name
    if name in ("native", "ubsan"):
        assert d["command_argv"] == (["blood", "test", "--engine", "native"] if name == "native" else ["blood", "test", "--ubsan"])
        assert "picked=33 executed=33 passed=33 failed=0" in (run / "command.log").read_text()
    if name in ("session-replay", "repeated-session-replay"):
        assert "picked=18 executed=18 passed=18 failed=0" in (run / "command.log").read_text()
    print(name, "record verified, exit", rc)
assert "candidate must be a clean checkout" in (evidence / "dirty-refusal.log").read_text()
print("PASS: 20 per-command manifests, exact candidate/tree, log hashes and statuses verified")
