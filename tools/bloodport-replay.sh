#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
upstream="$(realpath "${1:?upstream clone required}")"
bp="$(realpath "${2:?compiled BloodPort required}")"
evidence_root="${BLOODPORT_EVIDENCE_DIR:-$root/evidence/replay-current}"
mkdir -p "$evidence_root"
evidence="$(mktemp -d "$(realpath "$evidence_root")/run.XXXXXXXX")"
work="$(mktemp -d)"
printf 'Evidence: %s\n' "$evidence"

# Retain evidence even when a later step fails, without masking its exit code.
# If persistence itself fails, leave the isolated workspace intact for inspection.
cleanup() {
  local rc=$? retained=0
  trap - EXIT
  set +e
  if [ -d "$work/blood/esp_proto/cases" ]; then
    cp -R -- "$work/blood/esp_proto/cases" "$evidence/cases" || retained=1
  fi
  if [ -f "$work/blood/audit.jsonl" ]; then
    cp -- "$work/blood/audit.jsonl" "$evidence/audit.jsonl" || retained=1
  fi
  printf '%s\n' "$rc" > "$evidence/exit-code.txt" || retained=1
  if [ "$retained" = 0 ]; then
    rm -rf -- "$work" || { [ "$rc" != 0 ] || rc=1; }
  else
    echo "Evidence retention failed; workspace preserved at $work" >&2
    [ "$rc" != 0 ] || rc=1
  fi
  exit "$rc"
}
trap cleanup EXIT

run_step() {
  local step="$1" rc=0
  shift
  "$@" 2>&1 | tee "$evidence/$step.log" || rc=$?
  printf '%s\t%s\n' "$step" "$rc" >> "$evidence/steps.tsv"
  return "$rc"
}

cd "$work"
run_step bridge "$bp" bridge esp_proto --effects Pure --file upstream/src/util.ts
cp "$root/src/protocol.blood" blood/esp_proto/src/protocol.blood
cp "$root/src/digest.blood" blood/esp_proto/src/digest.blood
cp "$root/src/packet.blood" blood/esp_proto/src/packet.blood
cp "$root/tools/bloodport-stdio.blood.in" blood/esp_proto/src/port.blood
mkdir -p blood/esp_proto/tests
# Preserve the checksum executable harness scope from PORT-003 codec.
# Native effectful session replay and full-package lint/sanitizers run separately in CI.
for test in protocol_test slip_decode_test digest_test packet_test; do
  cp "$root/tests/$test.blood" blood/esp_proto/tests/
done
sed -i '/entry:/a\    ffi: Ffi { symbols: ["esp_checksum", "esp_slip_encode", "esp_slip_decode_chunk", "esp_md5", "esp_packet_encode", "esp_packet_response", "esp_packet_status"] }' blood/esp_proto/package.blood
printf -v oracle 'node %q %q' "$root/tools/checksum-oracle.mjs" "$upstream"
run_step record "$bp" record esp_proto --cmd "$oracle"
run_step build "$bp" build esp_proto
run_step diff "$bp" diff esp_proto --all
run_step fuzz "$bp" fuzz esp_proto --cmd "$oracle" --iterations 50 --seed 1
run_step gate "$bp" gate esp_proto
run_step strict-gate "$bp" gate esp_proto --strict
