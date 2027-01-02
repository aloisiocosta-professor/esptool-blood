#!/usr/bin/env python3
"""Deterministic Stage A workflow inventory and offline evidence contract.

This does not interpret GitHub Actions filters or authenticate API receipts.
A complete result requires every inventoried job; no implicit skipped gate.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import yaml

SCHEMA = 1
SHA = re.compile(r"[0-9a-f]{40}")
SHA256 = re.compile(r"[0-9a-f]{64}")
class ValidationError(ValueError):
    pass

class UniqueLoader(yaml.BaseLoader):
    """Keep 'on' as a key and reject ambiguous duplicate YAML mappings."""
    def construct_mapping(self, node, deep=False):
        mapping = {}
        for key, value in node.value:
            name = self.construct_object(key, deep=deep)
            if not isinstance(name, str) or name in mapping or name == "<<":
                raise ValidationError(f"unsupported or duplicate YAML key: {name!r}")
            mapping[name] = self.construct_object(value, deep=deep)
        return mapping

def digest(data):
    return hashlib.sha256(data).hexdigest()

def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")

def inventory(root):
    root = Path(root)
    files = sorted(p for p in (root/".github/workflows").glob("*") if p.suffix in (".yml", ".yaml"))
    if not files:
        raise ValidationError("no inventoried workflows")
    workflows = []
    for path in files:
        if not path.is_file() or path.is_symlink():
            raise ValidationError(f"nonregular workflow {path}")
        raw = path.read_bytes()
        try:
            data = yaml.load(raw, Loader=UniqueLoader)
            if not isinstance(data, dict) or not isinstance(data.get("on"), dict) or not isinstance(data.get("jobs"), dict) or not data["jobs"]:
                raise ValidationError("unsupported or empty triggers/jobs")
            jobs = []
            for key, job in sorted(data["jobs"].items()):
                if not isinstance(job, dict) or not isinstance(job.get("steps"), list) or not job["steps"]:
                    raise ValidationError(f"unsupported or empty job {key}")
                steps = []
                for step in job["steps"]:
                    if not isinstance(step, dict) or ("run" in step) == ("uses" in step):
                        raise ValidationError(f"unsupported step in {key}")
                    steps.append({"name":step.get("name"),"id":step.get("id"),"type":"run" if "run" in step else "uses","sha256":digest(canonical(step))})
                jobs.append({"id":key,"sha256":digest(canonical(job)),"needs":job.get("needs"),"if":job.get("if"),"continue_on_error":job.get("continue-on-error"),"steps":steps})
            workflows.append({"path":path.relative_to(root).as_posix(),"name":data.get("name"),"sha256":digest(raw),"triggers":data["on"],"jobs":jobs})
        except (yaml.YAMLError, UnicodeError, RecursionError, TypeError, ValidationError) as exc:
            raise ValidationError(f"invalid workflow {path.name}: {exc}") from exc
    result={"schema":SCHEMA,"workflow_count":len(workflows),"job_count":sum(len(w["jobs"]) for w in workflows),"workflows":workflows}
    return result

def validate_inventory(value):
    if not isinstance(value,dict) or type(value.get("schema")) is not int or value["schema"]!=SCHEMA:
        raise ValidationError("invalid inventory schema")
    workflows=value.get("workflows")
    if not isinstance(workflows,list) or not workflows or type(value.get("workflow_count")) is not int or value["workflow_count"]!=len(workflows):
        raise ValidationError("empty or inconsistent inventory workflows")
    paths=set()
    jobs={}
    for w in workflows:
        if not isinstance(w,dict):
            raise ValidationError("invalid workflow entry")
        path=w.get("path"); sha=w.get("sha256")
        if not isinstance(path,str) or not path.startswith(".github/workflows/") or path in paths or not isinstance(sha,str) or not SHA256.fullmatch(sha):
            raise ValidationError("invalid or duplicate workflow path/hash")
        paths.add(path)
        entries=w.get("jobs")
        if not isinstance(entries,list) or not entries:
            raise ValidationError("empty or invalid job list")
        for j in entries:
            if not isinstance(j,dict) or not isinstance(j.get("id"),str) or not j["id"]:
                raise ValidationError("invalid job ID")
            key=(path,j["id"])
            if key in jobs:
                raise ValidationError("duplicate job")
            jobs[key]=sha
    if type(value.get("job_count")) is not int or value["job_count"]!=len(jobs):
        raise ValidationError("inconsistent inventory job count")
    return jobs

def compare(expected, actual):
    validate_inventory(expected)
    validate_inventory(actual)
    if expected != actual:
        old={w["path"]:w for w in expected.get("workflows",[])}
        new={w["path"]:w for w in actual.get("workflows",[])}
        raise ValidationError(f"inventory drift: missing={sorted(old.keys()-new.keys())}; added={sorted(new.keys()-old.keys())}; changed={sorted(p for p in old.keys()&new.keys() if old[p]!=new[p])}")

def git(root,*args):
    try:
        return subprocess.run(["git","-C",str(root),*args],check=True,text=True,capture_output=True).stdout.strip()
    except subprocess.CalledProcessError as exc:
        raise ValidationError("git verification failed: "+" ".join(args)) from exc

def require_sha(value, label):
    if not isinstance(value,str) or not SHA.fullmatch(value):
        raise ValidationError(f"invalid {label} SHA")

def validate_proof(proof):
    if not isinstance(proof,dict) or set(proof)!={"event","head","base","checkout","tree"}:
        raise ValidationError("invalid proof fields")
    event,head,base,checkout,tree=(proof[k] for k in ("event","head","base","checkout","tree"))
    for name,value in (("head",head),("checkout",checkout),("tree",tree)):
        require_sha(value,name)
    if event not in ("push","pull_request"):
        raise ValidationError("unsupported event")
    if event=="push":
        if base is not None or head!=checkout:
            raise ValidationError("push requires HEAD=checkout and null base")
    else:
        require_sha(base,"base")
        if len({base,head,checkout})!=3:
            raise ValidationError("PR requires distinct base, head and merged checkout")

def prove_checkout(root,event,head,base,checkout,tree):
    proof={"event":event,"head":head,"base":base,"checkout":checkout,"tree":tree}
    validate_proof(proof)
    if git(root,"rev-parse","HEAD") != checkout or git(root,"rev-parse","HEAD^{tree}") != tree:
        raise ValidationError("checkout/tree mismatch")
    # Lowercase tags denote assume-unchanged; S denotes skip-worktree.
    # Reject any non-normal cached entry rather than trusting status alone.
    entries=git(root,"ls-files","-v","-z").split("\0")
    if any(entry and not entry.startswith("H ") for entry in entries):
        raise ValidationError("non-normal tracked index flags")
    if git(root,"status","--porcelain","--untracked-files=no"):
        raise ValidationError("tracked checkout dirty")
    if event=="pull_request":
        parents=git(root,"show","-s","--format=%P",checkout).split()
        if parents != [base,head]:
            raise ValidationError("PR requires checkout parents ordered [base, head]")
    return proof

def verify_receipts(expected,proof,receipts):
    jobs=validate_inventory(expected)
    validate_proof(proof)
    if not isinstance(receipts,list):
        raise ValidationError("invalid receipt set")
    seen=set()
    for row in receipts:
        if not isinstance(row,dict) or not isinstance(row.get("workflow"),str) or not isinstance(row.get("job"),str):
            raise ValidationError("invalid receipt entry")
        key=(row.get("workflow"),row.get("job"))
        if key not in jobs or key in seen:
            raise ValidationError(f"unknown or duplicate job receipt {key}")
        for k in ("event","head","base","checkout","tree"):
            if k not in row or row[k]!=proof[k]:
                raise ValidationError(f"receipt {key} mismatched {k}")
        if row.get("workflow_sha256")!=jobs[key] or row.get("conclusion")!="success":
            raise ValidationError(f"receipt {key} not exact successful gate")
        seen.add(key)
    if seen != jobs.keys():
        raise ValidationError(f"missing gates: {sorted(jobs.keys()-seen)}")
    return len(seen)

def unique_json_pairs(pairs):
    obj={}
    for key,value in pairs:
        if key in obj:
            raise ValidationError(f"duplicate JSON key: {key}")
        obj[key]=value
    return obj

def reject_json_constant(value):
    raise ValidationError(f"invalid JSON constant: {value}")

def load(path):
    with open(path,encoding="utf-8") as f:
        return json.load(f,object_pairs_hook=unique_json_pairs,parse_constant=reject_json_constant)

def github_proof(root,event,checkout,event_file):
    """Project event claims to local identity; not an authenticated receipt."""
    require_sha(checkout,"checkout")
    payload=load(event_file)
    try:
        if event=="push":
            head=payload["after"]; base=None
        elif event=="pull_request":
            head=payload["pull_request"]["head"]["sha"]
            base=payload["pull_request"]["base"]["sha"]
        else:
            raise ValidationError("unsupported GitHub event")
    except (KeyError,TypeError) as exc:
        raise ValidationError("missing or invalid GitHub event identity") from exc
    tree=git(root,"rev-parse",checkout+"^{tree}")
    return prove_checkout(root,event,head,base,checkout,tree)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="action",required=True)
    for action in ("record","verify"):
        s=sub.add_parser(action)
        s.add_argument("--root",type=Path,default=Path.cwd())
        if action=="verify": s.add_argument("--expected",required=True)
    s=sub.add_parser("prove")
    s.add_argument("--root",type=Path,default=Path.cwd())
    s.add_argument("--event",choices=["push","pull_request"],required=True)
    for name in ("head","checkout","tree"): s.add_argument("--"+name,required=True)
    s.add_argument("--base")
    s=sub.add_parser("github-proof")
    s.add_argument("--root",type=Path,default=Path.cwd())
    s.add_argument("--event",choices=["push","pull_request"],required=True)
    s.add_argument("--checkout",required=True)
    s.add_argument("--event-file",required=True)
    s=sub.add_parser("receipts")
    for name in ("expected","proof","receipts"): s.add_argument("--"+name,required=True)
    args=p.parse_args()
    if args.action=="record": result=inventory(args.root)
    elif args.action=="verify":
        actual=inventory(args.root); compare(load(args.expected),actual)
        result={"workflow_count":actual["workflow_count"],"job_count":actual["job_count"],"status":"inventory-match"}
    elif args.action=="prove": result=prove_checkout(args.root,args.event,args.head,args.base,args.checkout,args.tree)
    elif args.action=="github-proof": result=github_proof(args.root,args.event,args.checkout,args.event_file)
    else: result={"job_count":verify_receipts(load(args.expected),load(args.proof),load(args.receipts)),"status":"complete-offline-receipt-set"}
    print(json.dumps(result,indent=2,ensure_ascii=False,sort_keys=True))
if __name__=="__main__":
    try: main()
    except (ValidationError,OSError,json.JSONDecodeError,KeyError,TypeError) as exc:
        print(f"BLOCKED: {exc}",file=sys.stderr)
        raise SystemExit(1)
