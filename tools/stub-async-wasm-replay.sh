#!/usr/bin/env bash
# Actual isolated pure continuation; no production FFI or asset distribution.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd); cd "$root"
upstream=$(realpath "${1:?pinned built upstream required}")
baseline=$(realpath "${2:-evidence/port-004-stub-orchestration/baseline.json}")
recorder=$(realpath "${3:-evidence/port-004-stub-orchestration/record.mjs}")
: "${ESPT_EVIDENCE_DIR:?set evidence output directory}"
out=$(realpath "$ESPT_EVIDENCE_DIR")
scratch=$(mktemp -d);trap 'rm -rf -- "$scratch"' EXIT
mkdir "$scratch/tests"
node "$recorder" "$upstream" > "$scratch/original.json"; cmp "$baseline" "$scratch/original.json"
(cd "$scratch" && sha256sum original.json) > "$out/original-replay.log"
(cd "$scratch" && node "$root/tools/stub-runtime-generate-tests.mjs" "$upstream" "$scratch/original.json") > "$out/generator.log"
python3 tools/stub-async-gen.py "$scratch/original.json" >> "$scratch/tests/stub_runtime_local_generated.blood"
cp -a src "$scratch/"
python3 tools/stub-async-wasm-gen.py "$scratch"
rm -f "$scratch/tests/stub_runtime_local_generated.blood"; rmdir "$scratch/tests"
cp "$scratch/wasm-cases.json" "$out/wasm-cases.json"
(cd "$scratch" && sha256sum package.blood src/stub_async_*_wasm.blood src/stub_runtime.blood) > "$out/wasm-source-sha256.txt"
(cd "$scratch" && blood check && blood build --target wasm32-unknown-unknown --emit cdylib -o stub-async-test.wasm) > "$out/wasm-build.log" 2>&1
node tools/stub-async-wasm-replay.mjs "$scratch/stub-async-test.wasm" "$scratch/wasm-cases.json" "$upstream" "$scratch/original.json" > "$out/wasm-execute.log" 2>&1
cat "$out/wasm-build.log" "$out/wasm-execute.log"
