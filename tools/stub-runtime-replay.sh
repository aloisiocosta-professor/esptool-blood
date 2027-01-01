#!/usr/bin/env bash
# Local/fake only. Requires prepared pinned upstream and compiler environment.
# Generated source contains upstream assets: never publish it, compiler caches,
# or unsanitized compiler errors. Source is removed on exit; logs local only.
set -euo pipefail
upstream=${1:-../upstream}
baseline=${2:-evidence/port-004-stub-orchestration/baseline.json}
file=tests/stub_runtime_local_generated.blood
if [[ -e $file ]]; then echo 'Refusing to overwrite existing generated fixture source' >&2; exit 1; fi
trap 'rm -f "$file"' EXIT
node tools/stub-runtime-generate-tests.mjs "$upstream" "$baseline"
export BLOOD_NO_VERDICT_CACHE=1
# Explicit marker so callers can distinguish pure and effectful test lanes.
# Never print compiler snippets of ephemeral vendor fixture source on failure.
run() { local label=$1; shift; local log rc=0; log=$(mktemp); "$@" >"$log" 2>&1 || rc=$?; printf '%s exit=%s\n' "$label" "$rc"; grep -E '^(ok )?listed=[0-9]+ picked=[0-9]+ executed=[0-9]+ passed=[0-9]+ failed=[0-9]+ skipped=[0-9]+ refused=[0-9]+$|^ok: check$|^ok: 0 lint findings$' "$log" || true; if [[ $rc != 0 ]]; then printf 'Failure log held locally at %s; do not upload raw compiler diagnostics without reviewing license/payload.\n' "$log" >&2; return "$rc"; fi; rm -f "$log"; }
run check blood check
run lint blood lint
run native blood test --engine native -k 'stub oracle' -k 'stub adversarial' -k 'stub pure' -k 'stub admission'
run ubsan blood test --engine native --ubsan -k 'stub oracle' -k 'stub adversarial' -k 'stub pure' -k 'stub admission'
run pure_vm blood test --engine vm -k 'stub pure' -k 'stub admission'
