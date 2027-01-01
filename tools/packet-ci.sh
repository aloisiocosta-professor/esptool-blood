#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/packet-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/packet-baseline.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/packet-baseline.json"; }
step record record
step baseline-diff diff -u evidence/port-003-packets/baseline.json "$ESPT_EVIDENCE_DIR/packet-baseline.json"
step wasm node tools/packet-differential.mjs "$upstream"
step native python3 tools/native-packet.py
