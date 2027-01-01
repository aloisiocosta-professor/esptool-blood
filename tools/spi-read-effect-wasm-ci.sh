#!/usr/bin/env bash
# Compile and execute actual Blood SPI state against synthetic registers.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
upstream="$(realpath "${1:?built pinned upstream required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
export BLOOD_NO_VERDICT_CACHE=1
node tools/flash-read-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/original.json"
cmp evidence/port-003-flash-read/baseline.json "$ESPT_EVIDENCE_DIR/original.json"
node tools/spi-read-extra-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/extra.json"
cmp evidence/port-003-spi-read/extra-baseline.json "$ESPT_EVIDENCE_DIR/extra.json"
node tools/spi-read-gen.mjs "$ESPT_EVIDENCE_DIR/original.json" "$ESPT_EVIDENCE_DIR/extra.json" > "$ESPT_EVIDENCE_DIR/generated.blood.txt"
cmp tests/spi_read_cases.blood "$ESPT_EVIDENCE_DIR/generated.blood.txt"
sha256sum "$ESPT_EVIDENCE_DIR/original.json" "$ESPT_EVIDENCE_DIR/extra.json" "$ESPT_EVIDENCE_DIR/generated.blood.txt"
cp -a src "$scratch/"
python3 tools/spi-read-effect-wasm-gen.py "$scratch"
cp "$scratch/cases.json" "$ESPT_EVIDENCE_DIR/cases.json"
(cd "$scratch" && sha256sum package.blood src/*_wasm.blood src/spi_effect_wasm_harness.blood) > "$ESPT_EVIDENCE_DIR/harness-source-sha256.txt"
(cd "$scratch" && blood build --target wasm32-unknown-unknown --emit cdylib -o spi-effect.wasm)
node tools/spi-read-effect-wasm-replay.mjs "$scratch/spi-effect.wasm" "$scratch/cases.json" "$ESPT_EVIDENCE_DIR/original.json" "$ESPT_EVIDENCE_DIR/extra.json"
