"""Bounded process-identity evidence. No raw trace or arguments are printed."""
import hashlib
import os
from pathlib import Path
import re
import sys

MAX_BYTES = 1_048_576
MAX_LINE = 8192
MAX_MATCHES = 128
ELF_LINKERS = frozenset(("ld", "ld.bfd", "ld.gold", "ld.lld", "ld.lld-19", "x86_64-linux-gnu-ld", "x86_64-linux-gnu-ld.bfd", "mold"))
WASM_LINKERS = frozenset(("wasm-ld", "wasm-ld-19"))
# Only complete successful execve records. Refuse ambiguous escaping or relative executable paths.
EXEC = re.compile(r'^(?:\d+\s+|\[pid\s+\d+\]\s+)?execve\("([^"\\]+)",.*\)\s+=\s+0\s*$')
PREFIX = re.compile(r'^(?:\d+\s+|\[pid\s+\d+\]\s+)?execve\("([^"\\]+)"')
FAIL = re.compile(r'^(?:\d+\s+|\[pid\s+\d+\]\s+)?execve\("([^"\\]+)",.*\)\s+=\s+-1\s+[A-Z0-9_]+(?:\s+\([^\r\n]*\))?\s*$')
PATH = re.compile(r"^/[A-Za-z0-9_./+-]+$")


def parse_trace(data, target):
    if target not in ("native", "wasm"):
        raise ValueError("target")
    if len(data) > MAX_BYTES or not data.endswith(b"\n"):
        raise ValueError("trace bytes/final LF")
    text = data.decode("ascii", errors="strict")
    allowed = ELF_LINKERS if target == "native" else WASM_LINKERS
    paths = set()
    matches = 0
    for line in text.splitlines():
        if len(line) > MAX_LINE:
            raise ValueError("trace line")
        prefix = PREFIX.match(line)
        if not prefix or os.path.basename(prefix.group(1)) not in allowed:
            continue
        match = EXEC.fullmatch(line)
        if not match:
            if FAIL.fullmatch(line):
                continue
            raise ValueError("incomplete or ambiguous linker exec record")
        p = match.group(1)
        matches += 1
        if matches > MAX_MATCHES or not PATH.fullmatch(p) or ".." in p.split("/"):
            raise ValueError("trace path/count")
        paths.add(p)
    if not paths:
        raise ValueError("no complete successful linker exec observed")
    return sorted(paths)


def hash_executable(path):
    p = Path(path).resolve(strict=True)
    # Do not disclose arbitrary paths or hash files from the checkout, HOME or /tmp.
    if not any(p.is_relative_to(Path(root)) for root in ("/usr/bin", "/usr/lib", "/usr/local/bin", "/usr/local/lib")):
        raise ValueError("linker outside system tool roots")
    if not p.is_file() or p.stat().st_size > 256 * 1024 * 1024:
        raise ValueError("unexpected executable size/type")
    with p.open("rb") as fh:
        h = hashlib.file_digest(fh, "sha256").hexdigest()
    return p.name, h


def main():
    try:
        if len(sys.argv) != 3:
            raise ValueError("arguments")
        target, trace = sys.argv[1:]
        with open(trace, "rb") as fh:
            data = fh.read(MAX_BYTES + 1)
        outputs = [hash_executable(p) for p in parse_trace(data, target)]
        for name, digest in sorted(set(outputs)):
            print(f"OBSERVED {target} process basename={name} sha256={digest}")
        print("OBSERVED_PROCESS_IDENTITY_ONLY; final link inputs and archive-member closure NOT established")
    except (OSError, UnicodeError, ValueError):
        print("BLOCKED: bounded complete trace/allowlisted executable identity unavailable", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
