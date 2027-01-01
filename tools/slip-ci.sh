#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="${1:?upstream checkout required}"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
step record node tools/decode-baseline.mjs "$upstream" "$ESPT_EVIDENCE_DIR/slip-baseline.json"
step baseline-diff diff -u evidence/port-002/decode-baseline.json "$ESPT_EVIDENCE_DIR/slip-baseline.json"
step inventory node tools/coverage-inventory.mjs "$upstream" "$ESPT_EVIDENCE_DIR/port-coverage.json"
step inventory-diff diff -u docs/port-coverage.json "$ESPT_EVIDENCE_DIR/port-coverage.json"
step wasm node tools/decode-differential.mjs "$upstream"
step native python3 tools/native-decode.py
