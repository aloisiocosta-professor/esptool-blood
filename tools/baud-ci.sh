#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/baud-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/baud-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/baud-original.json"; }
step record record
step compare cmp evidence/port-003-baud/baseline.json "$ESPT_EVIDENCE_DIR/baud-original.json"
step native blood test --engine native esp_proto.tests.baud_test
step vm blood test --engine vm esp_proto.tests.baud_test
step build-wasm blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step hashes sha256sum protocol.wasm
step node node tests/baud.test.mjs
step integrated-recovery node evidence/port-003-baud/integration-49/gap.mjs
step browser bash tools/browser-test.sh baud-browser.html "PASS: 39 baud checks; original traces, fake host, Blood WASM, no hardware"
