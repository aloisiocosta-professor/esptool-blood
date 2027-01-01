#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ local name="$1"; node "tools/$name-baseline.mjs" "$upstream" > "$ESPT_EVIDENCE_DIR/$name-original.json" || return $?; sha256sum "$ESPT_EVIDENCE_DIR/$name-original.json"; }
for name in rom security identity; do
 step "$name-record" record "$name"
 step "$name-diff" diff -u "evidence/port-003-$name/baseline.json" "$ESPT_EVIDENCE_DIR/$name-original.json"
done
step native blood test --engine native esp_proto.tests.rom_async_machine_test
step vm blood test --engine vm esp_proto.tests.rom_async_machine_test
step node node tests/rom-async.test.mjs
