#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/flash-multi-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/multi-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/multi-original.json"; }
generate(){ python3 tools/flash-multi-gen.py "$ESPT_EVIDENCE_DIR/multi-original.json" > "$ESPT_EVIDENCE_DIR/multi-cases.blood.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/multi-cases.blood.txt"; }
step record record
record_erase(){ node tools/flash-multi-erase-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/erase-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/erase-original.json"; }
step erase-record record_erase
step erase-diff cmp evidence/port-004-multi-file/review/erase-baseline.json "$ESPT_EVIDENCE_DIR/erase-original.json"
step original-diff cmp evidence/port-004-multi-file/baseline.json "$ESPT_EVIDENCE_DIR/multi-original.json"
step generate generate
step generated-diff cmp tests/flash_multi_cases.blood "$ESPT_EVIDENCE_DIR/multi-cases.blood.txt"
step native-replay blood test --engine native esp_proto.tests.flash_multi_cases esp_proto.tests.flash_multi_test
step ubsan-replay blood test --engine native --ubsan esp_proto.tests.flash_multi_cases esp_proto.tests.flash_multi_test
step vm-erase-guard blood test --engine vm 'esp_proto.tests.flash_multi_test.erase coverage includes padded image, not just raw length'
