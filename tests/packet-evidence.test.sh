#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"; trap 'rm -rf -- "$work"' EXIT
export ESPT_EVIDENCE_ROOT="$work/retained"
mkdir "$work/bin" "$work/upstream"
cat > "$work/bin/node" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
case "$1" in
  tools/packet-baseline.mjs) cat evidence/port-003-packets/baseline.json; [[ "${MOCK_RECORD_FAIL:-0}" != 1 ]] || exit 19;;
  tools/packet-differential.mjs) echo 'synthetic packet divergence' >&2; exit 23;;
  *) exit 99;;
esac
MOCK
chmod +x "$work/bin/node"
for expected in 19 23; do
  export ESPT_EVIDENCE_ROOT="$work/retained-$expected" MOCK_RECORD_FAIL=0
  [[ "$expected" != 19 ]] || export MOCK_RECORD_FAIL=1
  rc=0; PATH="$work/bin:$PATH" bash "$root/tools/evidence-run.sh" packet bash "$root/tools/packet-ci.sh" "$work/upstream" > /dev/null 2>&1 || rc=$?
  [[ "$rc" == "$expected" ]]
  dir="$(find "$ESPT_EVIDENCE_ROOT" -mindepth 1 -maxdepth 1 -type d)"
  [[ -n "$dir" && -f "$dir/packet-baseline.json" && ! -e "$dir/native.log" ]]
  grep -Eq '^candidate_sha=[0-9a-f]{40}$' "$dir/run.txt"
  if [[ "$expected" == 19 ]]; then
    grep -q $'^record\t19$' "$dir/steps.tsv"
    [[ ! -e "$dir/wasm.log" ]]
  else
    grep -qx 'synthetic packet divergence' "$dir/wasm.log"
    grep -q $'^wasm\t23$' "$dir/steps.tsv"
  fi
done
echo 'PASS: packet baseline and divergence failures retain evidence and skip dependent phases'
