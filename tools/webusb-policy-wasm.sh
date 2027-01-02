#!/usr/bin/env bash
# Isolated temporary test package; this script does not edit repository FFI.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
mkdir -p "$temp/src"
cp "$root/src/webusb_policy.blood" "$temp/src/webusb_policy.blood"
cp "$root/tools/webusb-policy-wasm-abi.blood.txt" "$temp/src/abi.blood"
cat > "$temp/package.blood" <<'PKG'
Package { name: "wp_harness", ffi: Ffi { symbols: ["wp_vendor", "wp_read_limit", "wp_admit", "wp_select", "wp_read", "esp_webusb_request_vendor", "esp_webusb_admit_device", "esp_webusb_descriptor_bound", "esp_webusb_select_interface", "esp_webusb_read_limit", "esp_webusb_read_step"] } }
PKG
(cd "$temp" && blood check && blood build --target wasm32-unknown-unknown --emit cdylib -o policy.wasm)
sha256sum "$temp/policy.wasm"
node "$root/tools/webusb-policy-wasm.mjs" "$temp/policy.wasm" "$root/evidence/port-002-webusb-policy/baseline.json"
