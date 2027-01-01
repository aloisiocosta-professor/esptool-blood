#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" > "$ESPT_EVIDENCE_DIR/$label.log" 2>&1 || rc=$?; cat "$ESPT_EVIDENCE_DIR/$label.log"; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/chip-profile-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/original.json"; }
generate(){ node tools/chip-profile-gen.mjs > "$ESPT_EVIDENCE_DIR/data.blood.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/data.blood.txt"; }
cases(){ node tools/chip-profile-cases.mjs "$ESPT_EVIDENCE_DIR/original.json" > "$ESPT_EVIDENCE_DIR/cases.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/cases.json"; }
step original record
step original-diff cmp evidence/port-004-chip-profiles/baseline.json "$ESPT_EVIDENCE_DIR/original.json"
step data generate
step data-diff cmp src/chip_profile_data.blood "$ESPT_EVIDENCE_DIR/data.blood.txt"
step cases cases
step check blood check
step lint blood lint
step native-unit blood test --engine native esp_proto.tests.chip_profile_test
step vm-unit blood test --engine vm esp_proto.tests.chip_profile_test
step native-build blood build --emit cdylib -o libprotocol.so
step wasm-build blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step native-replay python3 tools/chip-profile-native.py "$ESPT_EVIDENCE_DIR/cases.json"
step wasm-replay node tools/chip-profile-wasm.mjs "$ESPT_EVIDENCE_DIR/cases.json"
step hashes sha256sum libprotocol.so protocol.wasm
