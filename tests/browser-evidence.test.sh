#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"; trap 'rm -rf -- "$work"' EXIT
export ESPT_EVIDENCE_ROOT="$work/retained" CHROME_BIN="$work/chrome-fake"
cat > "$CHROME_BIN" <<'MOCK'
#!/usr/bin/env bash
echo 'synthetic Chrome failure' >&2
exit 17
MOCK
chmod +x "$CHROME_BIN"
rc=0; bash "$root/tools/browser-test.sh" > /dev/null 2>&1 || rc=$?
[[ "$rc" != 0 ]]
dir="$(find "$ESPT_EVIDENCE_ROOT" -mindepth 1 -maxdepth 1 -type d)"
[[ -f "$dir/server.log" ]]
grep -q 'synthetic Chrome failure' "$dir/command.log"
grep -qx "$rc" "$dir/exit-code.txt"
grep -Eq '^candidate_sha=[0-9a-f]{40}$' "$dir/run.txt"
echo 'PASS: failed Chrome output, server log, SHA and exit code persist'
