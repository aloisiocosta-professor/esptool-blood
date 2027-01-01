"""Verify retained evidence for the committed read-only ROM candidate."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
evidence = root / "evidence/port-003-rom/provenance"
expected = {
    "check": 0, "lint": 0, "vm": 0, "native": 0, "ubsan": 0,
    "native-build": 0, "wasm-build": 0, "rom-replay": 0, "session-replay": 0,
    "artifact-hashes": 0, "retained-provenance": 0, "asan": 1,
}
runner_sha = hashlib.sha256((root / "tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")} == set(expected)
for name, rc in sorted(expected.items()):
    run = evidence / name
    m = json.loads((run / "manifest.json").read_text())
    assert m["candidate_commit"] == "0d6188afbf65cd4ab92d48e2220e080490e4cb69"
    assert m["candidate_tree"] == "ccc9454a40d3292e8fb7956545fa2f8aad6e027b"
    assert m["baseline_commit"] == "a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"] == runner_sha and m["clean_before"] and m["clean_after"]
    assert m["exit_status"] == rc == m["child_exit_status"] and m["verdict_cache_disabled"]
    assert datetime.fromisoformat(m["started_utc"]) <= datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"] >= 0 and m["command_argv"]
    log = run / "command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest() == m["log_sha256"]
    if name in ("native", "ubsan"):
        assert "picked=45 executed=45 passed=45 failed=0" in log.read_text()
    elif name == "rom-replay":
        assert "picked=12 executed=12 passed=12 failed=0" in log.read_text()
    elif name == "session-replay":
        assert "picked=18 executed=18 passed=18 failed=0" in log.read_text()
    print(name, "record verified, exit", rc)
print("PASS: 12 ROM validation manifests verified; exact source, commands, log hashes, status")
