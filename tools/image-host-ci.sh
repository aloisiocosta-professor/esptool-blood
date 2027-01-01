#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run through evidence-run.sh}"
test "$(git -C "$upstream" rev-parse HEAD)" = a7d2f6ff48eafa1a51b13986d9ea4a975e565912
step(){ local label="$1" rc=0; shift; "$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/$label.log" || rc=$?; printf '%s\t%s\n' "$label" "$rc" >> "$ESPT_EVIDENCE_DIR/steps.tsv"; return "$rc"; }
record(){ node "tools/$1-baseline.mjs" "$upstream" > "$ESPT_EVIDENCE_DIR/$1.json" && sha256sum "$ESPT_EVIDENCE_DIR/$1.json"; }
for spec in intelhex binary-image image-rewrite; do
  step "record-$spec" record "$spec"
done
step hex-diff diff -u evidence/port-004-intelhex/baseline.json "$ESPT_EVIDENCE_DIR/intelhex.json"
step binary-diff diff -u evidence/port-004-binary/baseline.json "$ESPT_EVIDENCE_DIR/binary-image.json"
step rewrite-diff diff -u evidence/port-004-rewrite/baseline.json "$ESPT_EVIDENCE_DIR/image-rewrite.json"
step check blood check
step lint blood lint
step wasm-build blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
step hashes sha256sum protocol.wasm web/image.mjs
step node node tests/image-host.test.mjs "$upstream"
