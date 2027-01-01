#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/identity-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/identity-baseline.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/identity-baseline.json"; }
generate(){ node tools/identity-replay-gen.mjs > "$ESPT_EVIDENCE_DIR/identity_cases.blood.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/identity_cases.blood.txt"; }
step record record
step baseline-diff diff -u evidence/port-003-identity/baseline.json "$ESPT_EVIDENCE_DIR/identity-baseline.json"
step generate generate
step generated-diff diff -u tests/identity_replay_cases.blood "$ESPT_EVIDENCE_DIR/identity_cases.blood.txt"
step native blood test --engine native esp_proto.tests.identity_replay
