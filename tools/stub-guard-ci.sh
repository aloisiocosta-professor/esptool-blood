#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" > "$ESPT_EVIDENCE_DIR/$label.log" 2>&1 || rc=$?; cat "$ESPT_EVIDENCE_DIR/$label.log"; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/stub-guard-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/original.json"; }
cases(){ node tools/stub-guard-cases.mjs "$ESPT_EVIDENCE_DIR/original.json" > "$ESPT_EVIDENCE_DIR/cases.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/cases.json"; }
step original record
step original-diff cmp evidence/port-004-stub-validation/baseline.json "$ESPT_EVIDENCE_DIR/original.json"
step cases cases
step check blood check
step lint blood lint
step native-unit blood test --engine native esp_proto.tests.stub_guard_test
step vm-unit blood test --engine vm esp_proto.tests.stub_guard_test
step native-build blood build --emit cdylib -o libprotocol.so
step wasm-build blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step native-replay python3 tools/stub-guard-native.py "$ESPT_EVIDENCE_DIR/cases.json"
step wasm-replay node tools/stub-guard-wasm.mjs "$ESPT_EVIDENCE_DIR/cases.json"
step hashes sha256sum libprotocol.so protocol.wasm
