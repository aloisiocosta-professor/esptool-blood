#!/usr/bin/env bash
# Experimental Actions artifact only; no tag/release/deploy or hardware.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
output="${1:?output directory outside checkout required}"
export PYTHONDONTWRITEBYTECODE=1 BLOOD_NO_VERDICT_CACHE=1
python3 -B tests/release_package_test.py
python3 -B tools/release_package.py build --repo . --output "$output"
archive="$output/esptool-blood-experimental.zip"
digest="$(sha256sum "$archive" | cut -d' ' -f1)"
test "$(cut -d' ' -f1 "$archive.sha256")" = "$digest"
commit="$(git rev-parse HEAD)"
tree="$(git rev-parse HEAD^{tree})"
download="$(mktemp -d)"
trap 'rm -rf -- "$download"' EXIT
# Simulated local download of exact bytes: consumer does not access original build output.
cp "$archive" "$download/download.zip"
test "$(sha256sum "$download/download.zip" | cut -d' ' -f1)" = "$digest"
python3 -B tools/release_package.py verify "$download/download.zip" --sha256 "$digest" --commit "$commit" --tree "$tree"
python3 -B tools/release_package.py smoke "$download/download.zip" --sha256 "$digest" --commit "$commit" --tree "$tree"
printf 'PASS: local download simulation, trusted candidate identity and executable consumer smoke; no release or hardware\n'
