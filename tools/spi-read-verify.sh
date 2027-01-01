#!/usr/bin/env bash
# Local-only read-side replay. Requires pinned Blood/LLVM and built upstream path.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
upstream="$(realpath "${1:?provide compiled pinned esptool-js checkout}")"
cd "$root"
export BLOOD_NO_VERDICT_CACHE=1
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
node tools/flash-read-baseline.mjs "$upstream" > "$scratch/original.json"
cmp evidence/port-003-flash-read/baseline.json "$scratch/original.json"
node tools/spi-read-extra-baseline.mjs "$upstream" > "$scratch/extra.json"
cmp evidence/port-003-spi-read/extra-baseline.json "$scratch/extra.json"
node tools/spi-read-gen.mjs "$scratch/original.json" "$scratch/extra.json" > "$scratch/generated.blood"
cmp tests/spi_read_cases.blood "$scratch/generated.blood"
sha256sum "$scratch/original.json" "$scratch/extra.json" "$scratch/generated.blood"
blood --version
blood check
blood lint
blood test --engine native -k 'SPI' --show-output
blood test --engine native --show-output
blood test --engine native --ubsan --show-output
blood test --engine vm -k 'SPI pure'
mkdir "$scratch/build"
cp -a src "$scratch/build/"
cp tools/spi-read-harness.blood.fixture "$scratch/build/src/spi-read-harness.blood"
python3 - "$scratch/build/package.blood" <<'PY'
from pathlib import Path
import sys
p=Path("package.blood").read_text()
assert p.count("] }")==1 and "spi_test_plan" not in p
Path(sys.argv[1]).write_text(p.replace("] }",', "spi_test_plan", "spi_test_size"] }'))
PY
(cd "$scratch/build" && blood build --target wasm32-unknown-unknown --emit cdylib -o spi-harness.wasm)
node tools/spi-read-wasm-replay.mjs "$scratch/build/spi-harness.wasm" "$upstream"
