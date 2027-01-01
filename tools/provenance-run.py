#!/usr/bin/env python3
"""Run one validation command against a clean committed checkout; retain auditable evidence.

Outputs are deliberately outside the checkout; public logs redact only the checkout,
workspace parent and home prefixes. Commands should use relative paths, no secrets.
A nonzero child status remains nonzero; source mutation is also a validation failure.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import time

def sha(path):
    return hashlib.file_digest(path.open("rb"), "sha256").hexdigest()

def utc():
    return datetime.now(timezone.utc).isoformat()

def capture(argv, root):
    return subprocess.check_output(argv, cwd=root, text=True, stderr=subprocess.STDOUT).strip()

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo", required=True, type=Path)
    p.add_argument("--baseline", required=True, type=Path)
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("command", nargs=argparse.REMAINDER)
    a = p.parse_args()
    cmd = a.command[1:] if a.command and a.command[0] == "--" else a.command
    if not cmd:
        p.error("missing command")
    root, baseline, out = a.repo.resolve(), a.baseline.resolve(), a.out.resolve()
    if out.is_relative_to(root):
        p.error("evidence must be outside candidate checkout")
    if not all(os.path.isabs(x) is False for x in cmd):
        p.error("use relative argv to keep public command record portable")
    if capture(["git", "status", "--porcelain", "--untracked-files=all"], root):
        p.error("candidate must be a clean checkout")
    commit = capture(["git", "rev-parse", "HEAD"], root)
    tree = capture(["git", "rev-parse", "HEAD^{tree}"], root)
    base_sha = capture(["git", "rev-parse", "HEAD"], baseline)
    out.mkdir(parents=True, exist_ok=False)
    prefixes = sorted({str(root): "<candidate>", str(root.parent): "<workspace>",
                       str(Path.home()): "<home>"}.items(), key=lambda x: -len(x[0]))
    def redact(s):
        for prefix, replacement in prefixes:
            s = s.replace(prefix, replacement)
        return re.sub(r"/tmp/blood-cache-[0-9]+", "<fallback-cache>", s)
    def tool(executable, version_args):
        resolved = shutil.which(executable)
        if not resolved:
            return {"available": False}
        try:
            version = redact(capture([resolved, *version_args], root)).splitlines()[0]
        except subprocess.CalledProcessError as e:
            version = f"version command exit {e.returncode}"
        return {"version": version, "sha256": sha(Path(resolved).resolve())}
    manifest = {
        "schema": 1, "candidate_commit": commit, "candidate_tree": tree,
        "baseline_commit": base_sha, "runner_sha256": sha(Path(__file__)),
        "command_argv": cmd, "cwd": "candidate checkout", "started_utc": utc(),
        "system": platform.system(), "architecture": platform.machine(),
        "kernel": platform.release(), "tools": {
            "blood": tool("blood", ["--version"]), "node": tool("node", ["--version"]),
            "python3": tool("python3", ["--version"]),
            "clang": tool(os.environ.get("BLOOD_CC", "clang"), ["--version"]),
            "wasm_ld": tool(os.environ.get("BLOOD_WASM_LD", "wasm-ld"), ["--version"]),
        }, "verdict_cache_disabled": os.environ.get("BLOOD_NO_VERDICT_CACHE") == "1",
        "redactions": ["candidate checkout", "workspace parent", "home", "fallback cache"],
        "clean_before": True,
    }
    start = time.monotonic()
    try:
        child = subprocess.run(cmd, cwd=root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        rc = child.returncode
        log = child.stdout.decode("utf-8", errors="replace")
    except OSError as e:
        rc, log = 127, str(e) + "\n"
    log_path = out / "command.log"
    log_path.write_text(redact(log), encoding="utf-8")
    clean_after = (not capture(["git", "status", "--porcelain", "--untracked-files=all"], root)
                   and capture(["git", "rev-parse", "HEAD"], root) == commit)
    wrapper_status = (128-rc if rc < 0 else rc) if clean_after else 74
    manifest.update(finished_utc=utc(), duration_seconds=round(time.monotonic()-start, 6),
                    child_exit_status=rc, exit_status=wrapper_status, clean_after=clean_after,
                    log_sha256=sha(log_path))
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")
    print(f"{out.name}: child={rc}, exit={wrapper_status}, clean={clean_after}")
    return wrapper_status

if __name__ == "__main__":
    raise SystemExit(main())
