#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"; trap 'rm -rf -- "$work"' EXIT
export ESPT_EVIDENCE_ROOT="$work/retained"
# Fake the three Node phases and force the differential replay to fail after recording.
mkdir "$work/bin"
cat > "$work/bin/node" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
case "$1" in
  tools/md5-baseline.mjs) cp evidence/port-004-md5/baseline.json "$3";;
  tools/md5-differential.mjs) echo 'synthetic WASM divergence' >&2; exit 23;;
  *) exit 99;;
esac
MOCK
chmod +x "$work/bin/node"
rc=0; PATH="$work/bin:$PATH" bash "$root/tools/evidence-run.sh" md5 bash "$root/tools/md5-ci.sh" /not-a-real-device > /dev/null 2>&1 || rc=$?
[[ "$rc" == 23 ]]
dir="$(find "$ESPT_EVIDENCE_ROOT" -mindepth 1 -maxdepth 1 -type d)"
grep -qx '23' "$dir/exit-code.txt"
grep -qx 'synthetic WASM divergence' "$dir/wasm.log"
grep -q $'^wasm\t23$' "$dir/steps.tsv"
[[ -f "$dir/md5-baseline.json" && ! -e "$dir/native.log" ]]
grep -Eq '^candidate_sha=[0-9a-f]{40}$' "$dir/run.txt"
echo 'PASS: MD5 replay failure retains exact exit, baseline, phase log and candidate SHA'
