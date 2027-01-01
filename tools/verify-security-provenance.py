"""Verify retained security/lookup candidate validation evidence."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
evidence = root / "evidence/port-003-security/provenance"
expected = dict(check=0, lint=0, vm=0, native=0, ubsan=0, asan=1)
expected.update({"native-build":0,"wasm-build":0,"security-replay":0,"artifact-hashes":0})
runner_sha = hashlib.sha256((root / "tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")} == set(expected)
for name, rc in sorted(expected.items()):
    run = evidence / name
    m = json.loads((run / "manifest.json").read_text())
    assert m["candidate_commit"] == "18d7f5e819d5273a65ff25dde69a0692b362305f"
    assert m["candidate_tree"] == "25acf83103d544524fb26a5724d5e072ce680c6d"
    assert m["baseline_commit"] == "a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"] == runner_sha and m["clean_before"] and m["clean_after"]
    assert m["exit_status"] == rc == m["child_exit_status"] and m["verdict_cache_disabled"]
    assert datetime.fromisoformat(m["started_utc"]) <= datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"] >= 0 and m["command_argv"]
    log = run / "command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest() == m["log_sha256"]
    if name in ("native", "ubsan"):
        assert "picked=111 executed=111 passed=111 failed=0" in log.read_text()
    elif name == "vm":
        assert "picked=73 executed=73 passed=73 failed=0" in log.read_text()
    elif name == "security-replay":
        assert "picked=66 executed=66 passed=66 failed=0" in log.read_text()
        assert log.read_text().count('"unexpectedDivergences"') == 2
    print(name, "record verified, exit", rc)
print("PASS: 10 security validation manifests verified; exact source, commands, log hashes, status")
