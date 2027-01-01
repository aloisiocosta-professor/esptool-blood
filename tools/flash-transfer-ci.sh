#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/flash-transfer-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/flash-transfer-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/flash-transfer-original.json"; }
generate(){ node tools/flash-transfer-gen.mjs > "$ESPT_EVIDENCE_DIR/flash-transfer-cases.blood.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/flash-transfer-cases.blood.txt"; }
step record record
step original-diff cmp evidence/port-004-flash-transfer/baseline.json "$ESPT_EVIDENCE_DIR/flash-transfer-original.json"
step generate generate
step generated-diff cmp tests/flash_transfer_cases.blood "$ESPT_EVIDENCE_DIR/flash-transfer-cases.blood.txt"
step native-replay blood test --engine native esp_proto.tests.flash_transfer_replay
