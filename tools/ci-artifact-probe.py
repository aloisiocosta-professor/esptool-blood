"""Read-only, scoped CI inventory ZIP probe. Does not authenticate arbitrary local files
or approve merges. API/signed-download origin must be established separately."""
import argparse
import hashlib
import io
import json
import pathlib
import re
import stat
import subprocess
import zipfile

MEMBERS = frozenset(("checkout-proof.json", "inventory.json", "inventory-verification.json",
                    "fixture-tests.log", "reconcile-tests.log", "reconcile-hashes.log",
                    "reconcile-report.json"))
MAX_ARCHIVE = 1_048_576
MAX_MEMBER = 524_288
MAX_TOTAL = 2_097_152

def fail(message):
    raise ValueError(message)

def unique(pairs):
    out = {}
    for k,v in pairs:
        if k in out: fail("duplicate JSON key")
        out[k] = v
    return out

def json_bytes(data):
    return json.loads(data, object_pairs_hook=unique,
                      parse_constant=lambda x: fail("nonstandard JSON constant"))

def digest(data):
    return hashlib.sha256(data).hexdigest()

def valid_sha(s):
    return isinstance(s,str) and re.fullmatch("[0-9a-f]{40}",s) is not None

def verify_bytes(raw, metadata, proof, inventory_bytes, historical_bytes, parents, tree):
    if not isinstance(raw,bytes) or not 0 < len(raw) <= MAX_ARCHIVE: fail("archive size limit")
    if metadata.get("expired") is not False: fail("artifact is expired or expiry unknown")
    if not isinstance(metadata.get("id"),int) or metadata["id"]<=0: fail("artifact ID missing")
    if not isinstance(metadata.get("workflow_run",{}).get("id"),int) or metadata["workflow_run"]["id"]<=0: fail("artifact run ID missing")
    if metadata.get("size_in_bytes") != len(raw): fail("API size mismatch")
    if metadata.get("digest") != "sha256:"+digest(raw): fail("API digest mismatch")
    if not isinstance(proof,dict) or set(proof)!={"head","base","checkout","event","tree"}: fail("proof shape")
    if proof["event"]!="pull_request" or not all(valid_sha(proof[k]) for k in ("head","base","checkout","tree")):
        fail("not a valid PR proof")
    if len({proof["head"],proof["base"],proof["checkout"]})!=3: fail("non-distinct PR commits")
    if tuple(parents)!=(proof["base"],proof["head"]) or tree!=proof["tree"]: fail("Git checkout ancestry/tree mismatch")
    if metadata.get("workflow_run",{}).get("head_sha")!=proof["head"]: fail("API head mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        entries=z.infolist()
        names=[e.filename for e in entries]
        if len(names)!=len(set(names)) or set(names)!=MEMBERS: fail("unexpected/duplicate archive member")
        if any(e.is_dir() or e.flag_bits&1 or stat.S_ISLNK(e.external_attr>>16)
               or e.file_size<0 or e.file_size>MAX_MEMBER for e in entries): fail("invalid archive member")
        if sum(e.file_size for e in entries)>MAX_TOTAL: fail("uncompressed size limit")
        data={e.filename:z.read(e) for e in entries}
    if json_bytes(data["checkout-proof.json"])!=proof: fail("recorded proof mismatch")
    if data["inventory.json"]!=inventory_bytes: fail("candidate inventory bytes mismatch")
    if data["reconcile-report.json"]!=historical_bytes: fail("historical report bytes mismatch")
    inv=json_bytes(inventory_bytes); old=json_bytes(historical_bytes)
    if old.get("merge_authorized") is not False or old.get("trust")!="offline-observation":
        fail("historical report trust drift")
    if json_bytes(data["inventory-verification.json"])!={"status":"inventory-match","workflow_count":inv["workflow_count"],"job_count":inv["job_count"]}:
        fail("inventory verification summary mismatch")
    return {"schema":1,"bytes_verified":True,"archive_size":len(raw),"archive_sha256":digest(raw),
            "proof":proof,"checkout_tree_verified":True,"merge_authorized":False,
            "members":[{"name":name,"size":len(body),"sha256":digest(body)} for name,body in sorted(data.items())],
            "limitations":["Scoped CI inventory artifact only; no signed execution attestation.",
                           "Historical reconciliation inside artifact remains offline-observation.",
                           "Logs are bytes/digest bound, not a standalone proof of all commands.",
                           "No approval or gate reduction from this probe."]}

def supported_match(pattern,value):
    # Positive simple subset used by the recorded current inventory only.
    if not isinstance(pattern,str) or not pattern or any(x in pattern for x in ("!","?","[","]","+","\\","***")):
        raise ValueError("unsupported positive glob")
    rx=""; i=0
    while i<len(pattern):
        if pattern.startswith("**",i): rx+=".*"; i+=2
        elif pattern[i]=="*": rx+="[^/]*"; i+=1
        else: rx+=re.escape(pattern[i]); i+=1
    return re.fullmatch(rx,value) is not None

def pr_paths(workflows,branch,changed,observed_names):
    if len(changed)!=len(set(changed)) or any(not isinstance(f,str) or not f for f in changed):
        fail("invalid changed-file list")
    if len(observed_names)!=len(set(observed_names)): fail("duplicate observed names")
    known=[w["name"] for w in workflows]
    if len(known)!=len(set(known)) or set(observed_names)-set(known): fail("ambiguous observed workflow name")
    rows=[]
    for w in workflows:
        present=w["name"] in observed_names; trigger=w.get("triggers",{}).get("pull_request")
        expected=None
        if not isinstance(trigger,dict) or set(trigger)-{"branches","paths"}:
            label="unclassified-filter"
        elif len(changed)>=300:
            label="unclassified-file-list-limit"
        else:
            try:
                branches=trigger.get("branches",["**"]); patterns=trigger.get("paths",["**"])
                if not isinstance(branches,list) or not branches or not isinstance(patterns,list) or not patterns:
                    fail("unsupported filter shape")
                # Validate all patterns even if earlier entries match.
                branch_match=any([supported_match(p,branch) for p in branches])
                file_match=any([supported_match(p,f) for p in patterns for f in (changed or [""])]) if changed else False
                expected=branch_match and ("paths" not in trigger or file_match)
                label="observed-expected" if present and expected else "expected-not-observed" if expected else "observed-unexpected" if present else "path-filter-consistent-absence"
            except ValueError: label="unclassified-filter"
        rows.append({"path":w["path"],"name":w["name"],"observed":present,"classification":label})
    return {"schema":1,"event":"pull_request","branch":branch,"changed_file_count":len(changed),
            "workflows":rows,"merge_authorized":False,
            "limitations":["Analytical positive-pattern subset; not GitHub trigger execution proof.",
                           "No absent workflow reported as passed.",
                           "Push before/after event diff not available; push expectation unclassified."]}

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--archive",required=True); ap.add_argument("--observation",required=True)
    ap.add_argument("--repo-root",required=True)
    args=ap.parse_args(); obs=json_bytes(pathlib.Path(args.observation).read_bytes())
    proof=obs["expected_proof"]; metadata=obs["artifact_metadata"]
    def git(*args):
        return subprocess.check_output(["git","-C",args0.repo_root,*args])
    args0=args
    actual=git("show","-s","--format=%T %P",proof["checkout"]).decode().strip().split()
    head_tree=git("show","-s","--format=%T",proof["head"]).decode().strip()
    if head_tree!=proof["tree"]: fail("candidate head tree mismatch")
    inv=git("show",proof["head"]+":evidence/ci-efficiency/inventory-current.json")
    report=git("show",proof["head"]+":evidence/ci-reconcile/pr56-report.json")
    result=verify_bytes(pathlib.Path(args.archive).read_bytes(),metadata,proof,inv,report,actual[1:],actual[0])
    local_paths=git("diff","--name-only",proof["base"],proof["head"]).decode().splitlines()
    if set(local_paths)!=set(obs["changed_files"]): fail("connector PR paths differ from Git diff")
    if len(obs["pr_runs"])!=len({r["id"] for r in obs["pr_runs"]}): fail("duplicate run IDs")
    if obs.get("pr_query")!={"commit_sha":proof["head"],"event":"pull_request"} or obs.get("push_query")!={"commit_sha":proof["head"],"event":"push"}:
        fail("wrong recorded run query scope")
    # The authorized connector normalizes run results and omits raw event/head fields.
    # Query scope is historical observation, not self-authenticating evidence.
    result["same_tree_as_head"]=True
    result["pr_query_scope"]=obs["pr_query"]
    result["pr_successful_metadata_count"]=sum(r.get("status")=="completed" and r.get("conclusion")=="success" for r in obs["pr_runs"])
    result["pr_path_observation"]=pr_paths(json_bytes(inv)["workflows"],obs["base_branch"],obs["changed_files"],
                                          [r["name"] for r in obs["pr_runs"]])
    result["push_metadata_count"]=len(obs["push_runs"])
    result["push_expectation"]="unclassified-before-diff-not-observed"
    print(json.dumps(result,indent=2,sort_keys=True))
if __name__=="__main__":
    main()
