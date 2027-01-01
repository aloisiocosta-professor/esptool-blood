#!/usr/bin/env bash
# Compile isolated fixture-only exports, execute actual Blood composition under WASM.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node tools/flash-multi-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/multi-wasm-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/multi-wasm-original.json"; }
generate(){ python3 tools/flash-multi-gen.py "$ESPT_EVIDENCE_DIR/multi-wasm-original.json" > "$ESPT_EVIDENCE_DIR/multi-wasm-native-fixtures.txt" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/multi-wasm-native-fixtures.txt"; }
build(){ (cd "$scratch" && blood build --target wasm32-unknown-unknown --emit cdylib -o multi-harness.wasm); }
step record record
step original-diff cmp evidence/port-004-multi-file/baseline.json "$ESPT_EVIDENCE_DIR/multi-wasm-original.json"
step generate generate
step generated-diff cmp tests/flash_multi_cases.blood "$ESPT_EVIDENCE_DIR/multi-wasm-native-fixtures.txt"
cp -a src "$scratch/"
step wasm-generate python3 tools/flash-multi-wasm-gen.py "$scratch"
cp "$scratch/cases.json" "$ESPT_EVIDENCE_DIR/wasm-cases.json"
# Retain source hashes for the fixture transform independently of production FFI.
(cd "$scratch" && sha256sum package.blood src/*_wasm.blood src/flash_multi_wasm_harness.blood) > "$ESPT_EVIDENCE_DIR/wasm-harness-source-sha256.txt"
step wasm-build build
step execute node tools/flash-multi-wasm-replay.mjs "$scratch/multi-harness.wasm" "$scratch/cases.json" "$ESPT_EVIDENCE_DIR/multi-wasm-original.json"
