#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/flash-progress-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/compressed-transport-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/compressed-transport-original.json"; }
project(){ node tools/flash-progress-project-baseline.mjs "$ESPT_EVIDENCE_DIR/compressed-transport-original.json" > "$ESPT_EVIDENCE_DIR/compressed-progress-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/compressed-progress-original.json"; }
generate(){ node tools/flash-progress-gen.mjs > "$ESPT_EVIDENCE_DIR/compressed-progress-cases.blood.txt" || return $?; node tools/flash-progress-gen.mjs native > "$ESPT_EVIDENCE_DIR/compressed-transfer-cases.blood.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/compressed-progress-cases.blood.txt" "$ESPT_EVIDENCE_DIR/compressed-transfer-cases.blood.txt"; }
step record record
step transport-diff cmp evidence/port-004-compressed-progress/transport-baseline.json "$ESPT_EVIDENCE_DIR/compressed-transport-original.json"
step project project
step progress-diff cmp evidence/port-004-compressed-progress/baseline.json "$ESPT_EVIDENCE_DIR/compressed-progress-original.json"
step generate generate
step pure-cases-diff cmp tests/flash_progress_cases.blood "$ESPT_EVIDENCE_DIR/compressed-progress-cases.blood.txt"
step transfer-cases-diff cmp tests/flash_progress_transfer_cases.blood "$ESPT_EVIDENCE_DIR/compressed-transfer-cases.blood.txt"
step native blood test --engine native esp_proto.tests.flash_progress_cases esp_proto.tests.flash_progress_test esp_proto.tests.flash_progress_transfer_cases esp_proto.tests.flash_progress_abi_test
# Explicit VM scope: 1MiB interpreted case timed out at 30, 60 and 120s;
# full native lane above still executes it. Effectful traces are native-only.
step vm-scoped blood test --engine vm \
  'esp_proto.tests.flash_progress_cases.pako progress tiny-byte-splits' \
  'esp_proto.tests.flash_progress_cases.pako progress random-small-rom' \
  'esp_proto.tests.flash_progress_cases.pako progress random-small-stub' \
  'esp_proto.tests.flash_progress_cases.pako progress pattern-32KiB' \
  'esp_proto.tests.flash_progress_cases.pako progress mixed-4097' \
  'esp_proto.tests.flash_progress_cases.pako progress zeros-large-rom' \
  'esp_proto.tests.flash_progress_cases.pako progress zeros-large-stub' \
  esp_proto.tests.flash_progress_test esp_proto.tests.flash_progress_abi_test

# Pure compiled ABI replay and observational performance; no speed threshold.
step build-native blood build --emit cdylib -o libprotocol.so
step build-wasm blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step artifact-hashes sha256sum libprotocol.so protocol.wasm
step wasm-compiled node tools/flash-progress-wasm.mjs
step native-compiled python3 tools/flash-progress-native.py
