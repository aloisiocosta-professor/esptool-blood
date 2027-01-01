#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
upstream="$(realpath "${1:?upstream checkout required}")"
: "${ESPT_EVIDENCE_DIR:?run via evidence-run.sh}"
node tools/webusb-policy-baseline.mjs "$upstream" > "$ESPT_EVIDENCE_DIR/original-policy.json"
diff -u evidence/port-002-webusb-policy/baseline.json "$ESPT_EVIDENCE_DIR/original-policy.json"
# Evidence is under the repository on GitHub Actions; .blood would be
# recursively scanned by the compiler and duplicate the tracked definitions.
node tools/webusb-policy-cases.mjs > "$ESPT_EVIDENCE_DIR/generated-policy.blood.txt"
diff -u tests/webusb_policy_replay.blood "$ESPT_EVIDENCE_DIR/generated-policy.blood.txt"
sha256sum "$ESPT_EVIDENCE_DIR/original-policy.json" protocol.wasm
blood test -k 'WUSB policy' --engine vm
blood test -k 'WUSB policy' --engine native
bash tools/webusb-policy-wasm.sh
node --test tests/webusb-policy-host.test.mjs
