#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
upstream="$(realpath "${1:?upstream clone required}")"
bp="$(realpath "${2:?compiled BloodPort required}")"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
cd "$work"
"$bp" bridge esp_proto --effects Pure --file upstream/src/util.ts
cp "$root/src/protocol.blood" blood/esp_proto/src/protocol.blood
cp "$root/tools/bloodport-stdio.blood.in" blood/esp_proto/src/port.blood
mkdir -p blood/esp_proto/tests
cp "$root/tests/protocol_test.blood" blood/esp_proto/tests/
sed -i '/entry:/a\    ffi: Ffi { symbols: ["esp_checksum", "esp_slip_encode"] }' blood/esp_proto/package.blood
printf -v oracle 'node %q %q' "$root/tools/checksum-oracle.mjs" "$upstream"
"$bp" record esp_proto --cmd "$oracle"
"$bp" build esp_proto
"$bp" diff esp_proto --all
"$bp" fuzz esp_proto --cmd "$oracle" --iterations 50 --seed 1
"$bp" gate esp_proto
"$bp" gate esp_proto --strict
