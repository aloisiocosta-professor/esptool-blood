#!/usr/bin/env python3
"""Stage B: non-mutating GitHub observation and fail-closed reconciliation.

No merge/approval, artifact-byte verification, workflow changes or checkout
attestation. Offline JSON remains unauthenticated regardless of its labels.
"""
import argparse
import hashlib
import json
import pathlib
import re
import subprocess
import sys
import urllib.parse

REPO = "aloisiocosta-professor/esptool-blood"
REPO_ID = 1520647529
SHA = re.compile(r"[0-9a-f]{40}")
SHA256 = re.compile(r"sha256:[0-9a-f]{64}")
STAMP = re.compile(r"^\d{4}-\d\d-\d\dT[\d:.]+Z ")
ANSI = re.compile(r"\x1b\[[0-9;]*m")
EVENTS = ("push", "pull_request")
MAX_PAGES = 10

class ReconciliationError(ValueError):
    pass

def fail(message):
    raise ReconciliationError(message)

def require(condition, message):
    if not condition:
        fail(message)

def strict_json(raw):
    def pairs(rows):
        out = {}
        for key, value in rows:
            require(key not in out, "duplicate JSON key")
            out[key] = value
        return out
    def constant(_):
        fail("nonstandard JSON constant")
    try:
        return json.loads(raw, object_pairs_hook=pairs, parse_constant=constant)
    except (ValueError, TypeError) as exc:
        if isinstance(exc, ReconciliationError):
            raise
        fail("invalid JSON")

def sha(value):
    require(isinstance(value, str) and SHA.fullmatch(value), "invalid Git SHA")
    return value

def positive(value):
    require(type(value) is int and value > 0, "invalid GitHub numeric ID")
    return value

def array(value):
    require(isinstance(value, list), "expected list")
    return value

def checkout_markers(log):
    """Extract only the exact checkout action's SHA marker, never raw logs."""
    require(isinstance(log, str), "invalid log payload")
    rows = [ANSI.sub("", STAMP.sub("", line)) for line in log.splitlines()]
    return [rows[i+1] for i, line in enumerate(rows[:-1])
            if line == "[command]/usr/bin/git log -1 --format=%H"
            and SHA.fullmatch(rows[i+1])]

def git(root, *args):
    try:
        return subprocess.run(["git", "-C", str(root), *args], check=True,
                              capture_output=True, timeout=30).stdout
    except (OSError, subprocess.SubprocessError):
        fail("Git object unavailable; fetch the exact public object before reconciliation")

def git_identity(root, head, base, checkout):
    result = {}
    for commit in (head, base, checkout):
        commit = sha(commit)
        fields = git(root, "show", "-s", "--format=%H %T %P", commit).decode().split()
        require(len(fields) >= 2 and fields[0] == commit, "Git identity mismatch")
        result[commit] = {"tree": sha(fields[1]), "parents": [sha(p) for p in fields[2:]]}
    return result

def read_inventory(root, head):
    """Read the candidate's committed inventory and check every workflow hash."""
    value = strict_json(git(root, "show", sha(head)+":evidence/ci-efficiency/inventory-current.json"))
    for w in array(value.get("workflows")):
        path = w.get("path")
        require(isinstance(path, str) and re.fullmatch(r"\.github/workflows/[A-Za-z0-9_-]+\.ya?ml", path),
                "invalid workflow path")
        actual = hashlib.sha256(git(root, "show", head+":"+path)).hexdigest()
        require(actual == w.get("sha256"), "committed workflow hash mismatch")
    # Detect an omitted workflow even if snapshot itself was manipulated.
    tracked = git(root, "ls-tree", "-r", "--name-only", head, "--", ".github/workflows").decode().splitlines()
    require(set(tracked) == {w["path"] for w in value["workflows"]}, "inventory does not cover Git tree")
    return value

def expected_workflows(inventory):
    require(isinstance(inventory, dict) and inventory.get("schema") == 1,
            "invalid inventory shape")
    workflows = {}
    paths = set()
    for workflow in array(inventory.get("workflows")):
        name, path = workflow.get("name"), workflow.get("path")
        require(isinstance(name, str) and name and name not in workflows and
                isinstance(path, str) and path not in paths, "duplicate/invalid workflow")
        require(isinstance(workflow.get("sha256"), str) and
                re.fullmatch(r"[0-9a-f]{64}", workflow["sha256"]), "invalid workflow digest")
        jobs = [job.get("id") for job in array(workflow.get("jobs"))]
        require(jobs and all(isinstance(j, str) and j for j in jobs)
                and len(set(jobs)) == len(jobs), "empty/duplicate expected job set")
        workflows[name] = (path, set(jobs))
        paths.add(path)
    require(workflows and inventory.get("workflow_count") == len(workflows)
            and inventory.get("job_count") == sum(len(j) for _, j in workflows.values()),
            "incomplete or empty inventory")
    return workflows

def reconcile(observation, inventory, identity):
    """Validate an observation; its contents NEVER establish authenticity."""
    try:
        return _reconcile(observation, inventory, identity)
    except (KeyError, TypeError, AttributeError, IndexError) as exc:
        raise ReconciliationError("malformed observation") from exc

def _reconcile(obs, inventory, identity):
    workflows = expected_workflows(inventory)
    require(obs.get("schema") == 1 and obs.get("repository") == REPO and
            obs.get("repository_id") == REPO_ID, "wrong repository/schema")
    head, base, merge = [sha(obs[k]) for k in ("head", "base", "checkout")]
    require(len({head, base, merge}) == 3, "distinct candidate/base/merge required")
    pr = obs["pull_request"]
    require(positive(pr["number"]) == positive(obs["pr_number"]) and
            pr["head_repo_full_name"] == REPO and pr["head_sha"] == head and
            pr["base_sha"] == base, "PR identity mismatch")
    tree = sha(identity[head]["tree"])
    require(sha(identity[merge]["tree"]) == tree and identity[merge]["parents"] == [base, head]
            and SHA.fullmatch(identity[base]["tree"]), "PR checkout tree or ordered parents mismatch")
    seen_run, seen_job, seen_art, seen_evt = set(), set(), set(), set()
    wf_ids, id_wf = {}, {}
    successful = {}
    nonpassing = set()
    observed = {}
    for e in array(obs["events"]):
        event = e["event"]
        require(event in EVENTS and event not in seen_evt, "duplicate/unsupported event")
        seen_evt.add(event)
        event_names = set()
        for run in array(e["runs"]):
            rid, name = positive(run["id"]), run["name"]
            workflow_id = positive(run["workflow_id"])
            require(rid not in seen_run and name in workflows and name not in event_names,
                    "duplicate/unknown run or multiple attempts; explicit reconciliation required")
            seen_run.add(rid)
            event_names.add(name)
            path, expected_jobs = workflows[name]
            require(run.get("path", path) == path, "workflow API path mismatch")
            require(wf_ids.setdefault(name, workflow_id) == workflow_id and
                    id_wf.setdefault(workflow_id, name) == name, "workflow identity mismatch")
            ok = run["status"] == "completed" and run["conclusion"] == "success"
            job_names = set()
            for job in array(run["jobs"]):
                jid, job_name = positive(job["id"]), job["name"]
                require(jid not in seen_job and job_name in expected_jobs and job_name not in job_names
                        and job["run_id"] == rid, "duplicate, unknown or wrong-run job")
                seen_job.add(jid)
                job_names.add(job_name)
                allowed = {head} if event == "push" else {head, merge}
                require(job["logs_available"] is True and len(array(job["checkout_markers"])) == 1
                        and job["checkout_markers"][0] in allowed, "missing/ambiguous/wrong checkout marker")
                steps = array(job["steps"])
                nums = [positive(s["number"]) for s in steps]
                require(steps and nums == sorted(set(nums)), "missing/duplicate/unordered job steps")
                ok &= job["status"] == "completed" and job["conclusion"] == "success"
                # A skipped/failing step is not silently promoted to complete coverage.
                ok &= all(s["status"] == "completed" and s["conclusion"] == "success" for s in steps)
            ok &= job_names == expected_jobs
            artifacts = array(run["artifacts"])
            ok &= bool(artifacts)
            for artifact in artifacts:
                aid = positive(artifact["id"])
                ar = artifact["workflow_run"]
                require(aid not in seen_art and ar["id"] == rid and
                        ar["repository_id"] == REPO_ID and ar["head_repository_id"] == REPO_ID
                        and ar["head_sha"] == head, "duplicate or wrong-run/artifact repository/SHA")
                seen_art.add(aid)
                ok &= artifact["expired"] is False and type(artifact["size_in_bytes"]) is int and artifact["size_in_bytes"] > 0
                ok &= isinstance(artifact.get("digest"), str) and bool(SHA256.fullmatch(artifact["digest"]))
            observed.setdefault(path, []).append({"event": event, "run": rid, "successful_metadata": bool(ok)})
            if ok:
                successful[path] = len(expected_jobs)
            else:
                nonpassing.add(path)
    require(seen_evt == set(EVENTS), "both event lanes must be queried")
    missing = sorted({p for p, _ in workflows.values()} - successful.keys())
    return {"schema": 1, "trust": "offline-observation", "head": head, "base": base,
            "checkout": merge, "tree": tree, "observed_workflows": len(successful),
            "observed_jobs": sum(successful.values()), "expected_workflows": len(workflows),
            "expected_jobs": sum(len(j) for _, j in workflows.values()),
            "missing_workflows": missing, "nonpassing_observations": sorted(nonpassing),
            "observations": observed, "actual_artifact_bytes_verified": False,
            "merge_authorized": False,
            "limitations": ["Offline input is not authenticated, regardless of labels.",
                            "Job logs and artifact metadata are observed, not signed execution attestation.",
                            "Artifact bytes and digest-to-content not verified.",
                            "No path-filter omissions are classified as passing.",
                            "Step list and job success do not independently prove every command or artifact payload."]}

def gh_get(path):
    """Use the authorized gh client only for GET. No token or raw stderr output."""
    require(isinstance(path, str) and path.startswith("repos/"+REPO+"/")
            or path == "repos/"+REPO, "unexpected API scope")
    try:
        result = subprocess.run(["gh", "api", "--method", "GET", path], check=True,
                                capture_output=True, timeout=120)
        return result.stdout.decode("utf-8")
    except (OSError, subprocess.SubprocessError, UnicodeError):
        fail("read-only gh GET unavailable; authentication/network or endpoint failure")

def paged(get, path, key, params=None):
    items = []
    total = None
    for page in range(1, MAX_PAGES+1):
        query = urllib.parse.urlencode({**(params or {}), "per_page": 100, "page": page})
        result = strict_json(get(path+"?"+query))
        current = result.get("total_count")
        require(type(current) is int and current >= 0, "API pagination count absent")
        total = current if total is None else total
        require(current == total, "API pagination changed during observation")
        records = array(result[key])
        items.extend(records)
        require(len(items) <= total, "API pagination duplicate/overflow")
        if len(items) == total:
            return items
        require(records, "API pagination incomplete")
    fail("API pagination cap reached; no truncated pass")

def collect(head, base, checkout, pr_number, get=gh_get):
    """Read-only raw REST observation; validates identity from API response."""
    prefix = "repos/"+REPO
    repo = strict_json(get(prefix))
    require(repo.get("id") == REPO_ID and repo.get("full_name") == REPO, "API repository identity mismatch")
    pr = strict_json(get(prefix+"/pulls/"+str(positive(pr_number))))
    require(pr["number"] == pr_number and pr["head"]["sha"] == sha(head) and
            pr["base"]["sha"] == sha(base) and pr["head"]["repo"]["id"] == REPO_ID and
            pr["base"]["repo"]["id"] == REPO_ID, "API PR identity mismatch")
    obs = {"schema": 1, "repository": REPO, "repository_id": REPO_ID, "head": head,
           "base": base, "checkout": sha(checkout), "pr_number": pr_number,
           "pull_request": {"number": pr_number, "head_sha": head, "base_sha": base,
                            "head_repo_full_name": pr["head"]["repo"]["full_name"]}, "events": []}
    for event in EVENTS:
        runs = []
        for raw in paged(get, prefix+"/actions/runs", "workflow_runs",
                         {"head_sha": head, "event": event}):
            rid = positive(raw["id"])
            require(raw["head_sha"] == head and raw["event"] == event and
                    raw["repository"]["id"] == REPO_ID, "API run identity mismatch")
            wid = positive(raw["workflow_id"])
            wf = strict_json(get(prefix+"/actions/workflows/"+str(wid)))
            require(wf["id"] == wid and wf["name"] == raw["name"], "API workflow identity mismatch")
            record = {"id": rid, "name": raw["name"], "workflow_id": wid, "path": wf["path"],
                      "status": raw["status"], "conclusion": raw["conclusion"], "jobs": [], "artifacts": []}
            for j in paged(get, prefix+"/actions/runs/"+str(rid)+"/jobs", "jobs", {"filter": "latest"}):
                jid = positive(j["id"])
                require(j["run_id"] == rid and j["run_attempt"] == raw["run_attempt"],
                        "API latest job/attempt mismatch")
                log = get(prefix+"/actions/jobs/"+str(jid)+"/logs")
                record["jobs"].append({k:j[k] for k in ("id","name","status","conclusion","run_id","steps")}
                                      | {"checkout_markers":checkout_markers(log), "logs_available":bool(log)})
            for a in paged(get, prefix+"/actions/runs/"+str(rid)+"/artifacts", "artifacts"):
                record["artifacts"].append({k:a[k] for k in ("id","name","size_in_bytes","expired","digest","workflow_run")})
            runs.append(record)
        obs["events"].append({"event":event,"runs":runs})
    return obs

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=pathlib.Path, default=pathlib.Path.cwd())
    sub = p.add_subparsers(dest="action", required=True)
    replay = sub.add_parser("replay")
    replay.add_argument("--observation",type=pathlib.Path,required=True)
    live = sub.add_parser("observe")
    for name in ("head","base","checkout"):
        live.add_argument("--"+name, required=True)
    live.add_argument("--pr",type=int,required=True)
    args=p.parse_args()
    if args.action == "replay":
        obs=strict_json(args.observation.read_text())
    else:
        obs=collect(args.head,args.base,args.checkout,args.pr)
    report=reconcile(obs,read_inventory(args.root,obs["head"]),
                     git_identity(args.root,obs["head"],obs["base"],obs["checkout"]))
    if args.action == "observe":
        # Chosen by execution mode, never by input JSON.
        report["trust"]="live-read-only-gh-api-observation"
        report["limitations"][0]="Live gh API responses observed; no signed attestation or approval."
    print(json.dumps(report,sort_keys=True,indent=2))

if __name__ == "__main__":
    try:
        main()
    except (ReconciliationError, OSError, KeyError, TypeError, UnicodeError) as exc:
        print("BLOCKED: "+str(exc),file=sys.stderr)
        sys.exit(1)
