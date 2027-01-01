#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" > "$ESPT_EVIDENCE_DIR/$label.log" 2>&1 || rc=$?; cat "$ESPT_EVIDENCE_DIR/$label.log"; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ local chip="$1"; node tools/chip-observation-extra-baseline.mjs "$upstream" "$chip" > "$ESPT_EVIDENCE_DIR/$chip.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/$chip.json"; }
cases(){ node tools/chip-observation-extra-cases.mjs "$ESPT_EVIDENCE_DIR" > "$ESPT_EVIDENCE_DIR/cases.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/cases.json"; }
for chip in esp32c2 esp32c6 esp32h2 esp32h21 esp32h4; do
  step "$chip-record" record "$chip"
  step "$chip-diff" cmp "evidence/port-004-chip-observation-extra/$chip.json" "$ESPT_EVIDENCE_DIR/$chip.json"
done
step cases cases
step check blood check
step lint blood lint
step native-unit blood test --engine native esp_proto.tests.chip_observation_extra_test
step vm-unit blood test --engine vm esp_proto.tests.chip_observation_extra_test
step native-build blood build --emit cdylib -o libprotocol.so
step wasm-build blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step native-replay python3 tools/chip-observation-native.py "$ESPT_EVIDENCE_DIR/cases.json"
step wasm-replay node tools/chip-observation-wasm.mjs "$ESPT_EVIDENCE_DIR/cases.json"
step hashes sha256sum libprotocol.so protocol.wasm
