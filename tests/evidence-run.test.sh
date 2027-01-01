#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"; trap 'rm -rf -- "$work"' EXIT
export ESPT_EVIDENCE_ROOT="$work/retained"
for expected in 17 0 23; do
  actual=0
  bash "$root/tools/evidence-run.sh" synthetic bash -c 'printf "stdout-%s\n" "$1"; printf "stderr-%s\n" "$1" >&2; echo "child evidence" > "$ESPT_EVIDENCE_DIR/child.log"; exit "$1"' _ "$expected" >/dev/null 2>&1 || actual=$?
  [[ "$actual" == "$expected" ]]
done
mapfile -t dirs < <(find "$ESPT_EVIDENCE_ROOT" -maxdepth 1 -type d -name 'synthetic.*' | sort)
[[ "${#dirs[@]}" == 3 ]]
for expected in 17 0 23; do
  dir='' ; for d in "${dirs[@]}"; do if grep -qx "$expected" "$d/exit-code.txt"; then dir="$d"; fi; done
  [[ -n "$dir" ]]
  grep -qx "stdout-$expected" "$dir/command.log"
  grep -qx "stderr-$expected" "$dir/command.log"
  grep -qx 'child evidence' "$dir/child.log"
  grep -Eq '^checkout_sha=[0-9a-f]{40}$' "$dir/run.txt"
  grep -Eq '^candidate_sha=[0-9a-f]{40}$' "$dir/run.txt"
  grep -q '^finished_utc=' "$dir/run.txt"
done
echo 'PASS: unique run evidence retained for success and two failing exit codes'
