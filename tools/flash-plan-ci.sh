#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/flash-plan-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/flash-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/flash-original.json"; }
step record record
step compare cmp evidence/port-004-flash-plan/baseline.json "$ESPT_EVIDENCE_DIR/flash-original.json"
step native-unit blood test --engine native esp_proto.tests.flash_plan_test
step vm-unit blood test --engine vm esp_proto.tests.flash_plan_test
step build-native blood build --emit cdylib -o libprotocol.so
step build-wasm blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step artifact-hashes sha256sum libprotocol.so protocol.wasm
step wasm-replay node tools/flash-plan-replay.mjs
step native-replay python3 tools/flash-plan-native.py
