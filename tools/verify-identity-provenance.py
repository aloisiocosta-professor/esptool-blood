"""Verify retained identity/cache candidate validation evidence."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
evidence = root / "evidence/port-003-identity/provenance"
expected = dict(check=0, lint=0, vm=0, native=0, ubsan=0, asan=1)
expected.update({"native-build":0,"wasm-build":0,"identity-replay":0,"artifact-hashes":0})
runner_sha = hashlib.sha256((root / "tools/provenance-run.py").read_bytes()).hexdigest()
assert {p.parent.name for p in evidence.glob("*/manifest.json")} == set(expected)
for name, rc in sorted(expected.items()):
    run = evidence / name
    m = json.loads((run / "manifest.json").read_text())
    assert m["candidate_commit"] == "839e2371e692fba8815346b7b2221d1849a67a37"
    assert m["candidate_tree"] == "18f99b270f5fbf6112eafe64ac72863e3810df61"
    assert m["baseline_commit"] == "a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"] == runner_sha and m["clean_before"] and m["clean_after"]
    assert m["exit_status"] == rc == m["child_exit_status"] and m["verdict_cache_disabled"]
    assert datetime.fromisoformat(m["started_utc"]) <= datetime.fromisoformat(m["finished_utc"])
    assert m["duration_seconds"] >= 0 and m["command_argv"]
    log = run / "command.log"
    assert hashlib.sha256(log.read_bytes()).hexdigest() == m["log_sha256"]
    if name in ("native", "ubsan"):
        assert "picked=126 executed=126 passed=126 failed=0" in log.read_text()
    elif name == "vm":
        assert "picked=73 executed=73 passed=73 failed=0" in log.read_text()
    elif name == "identity-replay":
        assert "picked=15 executed=15 passed=15 failed=0" in log.read_text()
    print(name, "record verified, exit", rc)
print("PASS: 10 identity validation manifests verified; exact source, commands, log hashes, status")
