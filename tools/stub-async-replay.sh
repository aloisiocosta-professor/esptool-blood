#!/usr/bin/env bash
# Actual pinned original + exact native/VM/UBSan continuation gates.
# Ephemeral native test source contains licensed inputs; never upload it,
# compiler caches or unsanitized source diagnostics. No actual device effects.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd);cd "$root"
upstream=$(realpath "${1:?pinned built upstream required}")
baseline=$(realpath "${2:-evidence/port-004-stub-orchestration/baseline.json}")
recorder=$(realpath "${3:-evidence/port-004-stub-orchestration/record.mjs}")
: "${ESPT_EVIDENCE_DIR:?set evidence directory}"
out=$(realpath "$ESPT_EVIDENCE_DIR")
file=tests/stub_runtime_local_generated.blood
if [[ -e "$file" ]]; then echo 'Refusing to overwrite existing generated vendor fixture' >&2;exit 1;fi
scratch=$(mktemp -d)
trap 'rm -f "$file"; rm -rf -- "$scratch"' EXIT
node "$recorder" "$upstream" > "$scratch/original.json";cmp "$baseline" "$scratch/original.json"
(cd "$scratch" && sha256sum original.json) > "$out/original-replay.log"
node tools/stub-runtime-generate-tests.mjs "$upstream" "$scratch/original.json" > "$out/generator.log"
python3 tools/stub-async-gen.py "$scratch/original.json" >> "$file"
export BLOOD_NO_VERDICT_CACHE=1
run(){ local label=$1 rc=0;shift;local log;log=$(mktemp);"$@" > "$log" 2>&1 || rc=$?;printf '%s\n' "$rc" > "$out/$label.exit"; grep -E '^(ok )?listed=[0-9]+ picked=[0-9]+ executed=[0-9]+ passed=[0-9]+ failed=[0-9]+ skipped=[0-9]+ refused=[0-9]+$|^ok: check$|^ok: 0 lint findings$' "$log" > "$out/$label.log" || true;cat "$out/$label.log";if [[ $rc != 0 ]];then printf 'Unreviewed raw diagnostics held locally: %s. Do not publish vendor source diagnostics.\n' "$log" >&2;return "$rc";fi;rm -f "$log"; }
run check blood check
run lint blood lint
run direct_native blood test --engine native -k 'stub continuation' -k 'stub async'
run direct_vm blood test --engine vm -k 'stub continuation' -k 'stub async'
run full_native blood test --engine native
run full_ubsan blood test --engine native --ubsan
if [[ ${STUB_ASYNC_REQUIRE_ASAN:-0} == 1 ]];then run direct_asan blood test --engine native --asan -k 'stub continuation' -k 'stub async';fi
