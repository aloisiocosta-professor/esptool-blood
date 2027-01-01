#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/image-rewrite-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/original.json"; }
generate(){ node tools/image-rewrite-replay-gen.mjs "$ESPT_EVIDENCE_DIR/original.json" > "$ESPT_EVIDENCE_DIR/cases.blood.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/cases.blood.txt"; }
step record record
step original-diff diff -u evidence/port-004-rewrite/baseline.json "$ESPT_EVIDENCE_DIR/original.json"
step generate generate
step generated-diff diff -u tests/image_rewrite_replay_cases.blood "$ESPT_EVIDENCE_DIR/cases.blood.txt"
step check blood check
step lint blood lint
step native blood test --engine native esp_proto.tests.image_rewrite_test esp_proto.tests.image_rewrite_replay_cases
step vm blood test --engine vm esp_proto.tests.image_rewrite_test esp_proto.tests.image_rewrite_replay_cases
step native-build blood build --emit cdylib -o libprotocol.so
step wasm-build blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step artifact-hashes sha256sum libprotocol.so protocol.wasm
step native-abi python3 tools/native-image-rewrite.py
step wasm-abi node tools/image-rewrite-differential.mjs
