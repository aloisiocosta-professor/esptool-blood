#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
cp -a src "$scratch/"
cp tools/spi-async-harness.blood.fixture "$scratch/src/spi_async_harness.blood"
sed 's/] }/, "spi_async_step"] }/' package.blood > "$scratch/package.blood"
(cd "$scratch" && blood build --target wasm32-unknown-unknown --emit cdylib -o spi-async.wasm)
node tools/spi-async-replay.mjs "$scratch/spi-async.wasm"
