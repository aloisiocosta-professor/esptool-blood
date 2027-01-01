#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/security-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/security-baseline.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/security-baseline.json"; }
generate(){ node tools/security-replay-gen.mjs > "$ESPT_EVIDENCE_DIR/security_cases.blood.txt" || return $?; node tools/chip-replay-gen.mjs > "$ESPT_EVIDENCE_DIR/chip_cases.blood.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/"*cases.blood.txt; }
step record record
step baseline-diff diff -u evidence/port-003-security/baseline.json "$ESPT_EVIDENCE_DIR/security-baseline.json"
step generate generate
step security-diff diff -u tests/security_replay_cases.blood "$ESPT_EVIDENCE_DIR/security_cases.blood.txt"
step chip-diff diff -u tests/chip_replay_cases.blood "$ESPT_EVIDENCE_DIR/chip_cases.blood.txt"
step native-session blood test --engine native esp_proto.tests.security_replay esp_proto.tests.chip_replay esp_proto.tests.security_abi_test
step wasm node tools/security-differential.mjs
step native-abi python3 tools/native-security.py
