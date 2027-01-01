"""Verify exact source records for the central-directory review correction."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
p=root/"evidence/port-005-package/review-fixes/provenance"
commit="f8eecbe221e180f5d70fa028be924ba72b271887"
tree="aba310fbfc1dabc30838965dd8c52fce2fba403d"
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
requirements={
    "unit":"Ran 16 tests",
    "prior":"PASS: 4 exact package validation records",
    "assembly":"PASS: local download simulation, trusted candidate identity and executable consumer smoke",
    "actual-hashes":"PASS: corrected actual archive/member hashes",
}
assert {m.parent.name for m in p.glob("*/manifest.json")}==set(requirements)
logs={}
for name,phrase in requirements.items():
    folder=p/name
    m=json.loads((folder/"manifest.json").read_text())
    assert m["candidate_commit"]==commit and m["candidate_tree"]==tree
    assert m["baseline_commit"]=="a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
    assert m["runner_sha256"]==runner and m["clean_before"] and m["clean_after"] and m["verdict_cache_disabled"]
    assert m["exit_status"]==m["child_exit_status"]==0 and m["command_argv"]
    assert datetime.fromisoformat(m["started_utc"])<=datetime.fromisoformat(m["finished_utc"]) and m["duration_seconds"]>=0
    raw=(folder/"command.log").read_bytes()
    assert hashlib.sha256(raw).hexdigest()==m["log_sha256"]
    logs[name]=raw.decode()
    assert phrase in logs[name],name
    print(name,"correction record verified")
actual=json.loads(logs["actual-hashes"].splitlines()[0])
assembly=json.loads(next(x for x in logs["assembly"].splitlines() if x.startswith('{"artifacts":')))
assert actual["commit"]==assembly["commit"]==commit and actual["tree"]==assembly["tree"]==tree
assert actual["zip_sha256"]==assembly["zip_sha256"]=="b7d75a1bcb6b3474fa5a5c041f9e8508ad547aabf4475d69ebe2435fb03ed30d"
assert actual["artifact_sha256"]==assembly["artifacts"] and actual["verified_members"]==assembly["source_files"]+2==391
assert assembly["fixed_input_zip_reproducible"] is True and assembly["signed"] is False
assert "PASS: packaged WASM/ESM consumer checksum, SLIP and packet smoke" in logs["assembly"]
assert "PASS: packaged native ELF consumer checksum smoke" in logs["assembly"]
print("PASS: 4 exact central-directory correction records and actual archive/391 member hashes")
