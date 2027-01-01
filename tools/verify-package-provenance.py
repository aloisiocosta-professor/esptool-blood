"""Check retained historical exact source/package observations; CI builds its current head."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
e=root/"evidence/port-005-package"
p=e/"provenance"
commit="2d289d31b84a45378f210e55119029c6aef41188"
tree="2431cbea599a513393f26044ffe623b783a7ca22"
runner=hashlib.sha256((root/"tools/provenance-run.py").read_bytes()).hexdigest()
expected={
 "unit":"Ran 14 tests",
 "yaml":"PASS: dedicated workflow YAML and credential persistence disabled",
 "assembly":"PASS: local download simulation, trusted candidate identity and executable consumer smoke",
 "artifact-audit":"PASS: independent actual archive bytes and all member hashes",
}
assert {m.parent.name for m in p.glob("*/manifest.json")}==set(expected)
logs={}
for name,phrase in expected.items():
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
    print(name,"record verified")
assembly=json.loads(next(line for line in logs["assembly"].splitlines() if line.startswith('{"artifacts":')))
actual=json.loads(logs["artifact-audit"].splitlines()[0])
assert actual==json.loads((e/"local-artifact-summary.json").read_text())
for key in ("commit","tree","zip_sha256","zip_bytes","source_files","signed"):
    assert actual[key]==assembly[key],key
assert actual["artifact_sha256"]==assembly["artifacts"]
assert actual["commit"]==commit and actual["tree"]==tree and actual["source_files"]==375 and actual["members_verified"]==377 and not actual["signed"]
assert assembly["fixed_input_zip_reproducible"] is True
assert "PASS: packaged WASM/ESM consumer checksum, SLIP and packet smoke" in logs["assembly"]
assert "PASS: packaged native ELF consumer checksum smoke" in logs["assembly"]
raw=(e/"local-package-manifest.json").read_bytes()
assert hashlib.sha256(raw).hexdigest()==actual["package_manifest_sha256"]
manifest=json.loads(raw)
assert manifest["commit"]==commit and manifest["tree"]==tree and manifest["signed"] is False
entries={x["path"]:x for x in manifest["entries"]}
assert len(entries)==len(manifest["entries"])==377
assert sum(x.startswith("source/") for x in entries)==375
assert all(x in entries for x in ("source/LICENSE","source/NOTICE","source/third-party/BloodPort-LICENSE","source/package.blood"))
for n,h in actual["artifact_sha256"].items():
    assert entries["artifacts/"+n]["sha256"]==h
ci=json.loads((e/"initial-ci-artifact-observation.json").read_text())
assert ci["candidate_commit"]==commit and ci["candidate_tree"]==tree and ci["conclusion"]=="success"
assert ci["artifact_sha256"]["protocol.wasm"]==actual["artifact_sha256"]["protocol.wasm"]
assert ci["artifact_sha256"]["libprotocol.so"]!=actual["artifact_sha256"]["libprotocol.so"]
print("PASS: 4 exact package validation records, actual archive/member hashes, native and WASM consumer evidence; local/CI native hashes differ")
