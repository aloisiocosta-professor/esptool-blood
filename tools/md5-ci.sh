#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="${1:?upstream checkout required}"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
step record node tools/md5-baseline.mjs "$upstream" "$ESPT_EVIDENCE_DIR/md5-baseline.json"
step baseline-diff diff -u evidence/port-004-md5/baseline.json "$ESPT_EVIDENCE_DIR/md5-baseline.json"
step wasm node tools/md5-differential.mjs "$upstream"
step native python3 tools/native-md5.py
