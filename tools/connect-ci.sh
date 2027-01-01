#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)";cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/connect-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/connect-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/connect-original.json"; }
step record record
step original-diff diff -u evidence/port-003-connect/baseline.json "$ESPT_EVIDENCE_DIR/connect-original.json"
step native blood test --engine native esp_proto.tests.connect_test
step vm blood test --engine vm esp_proto.tests.connect_test
step node node tests/connect.test.mjs
