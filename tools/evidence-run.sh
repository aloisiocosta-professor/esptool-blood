#!/usr/bin/env bash
# Preserve the command's output/status and any child evidence even on failure.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
label="${1:?label required}"; shift
[[ "$label" =~ ^[a-zA-Z0-9_-]+$ && "$#" -gt 0 ]] || exit 64
base="${ESPT_EVIDENCE_ROOT:-$root/evidence/replay-current}"
mkdir -p "$base"
export ESPT_EVIDENCE_DIR="$(mktemp -d "$(realpath "$base")/$label.XXXXXXXX")"
checkout="$(git -C "$root" rev-parse HEAD)"
candidate="$checkout"
if [[ -n "${GITHUB_EVENT_PATH:-}" && -f "$GITHUB_EVENT_PATH" ]]; then
  candidate="$(python3 - "$GITHUB_EVENT_PATH" "$checkout" <<'PY'
import json,re,sys
with open(sys.argv[1]) as f: event=json.load(f)
sha=(event.get('pull_request') or {}).get('head',{}).get('sha',sys.argv[2]);print(sha if isinstance(sha,str) and re.fullmatch('[0-9a-f]{40}',sha) else sys.argv[2])
PY
)"
fi
{
  printf 'label=%s\ncheckout_sha=%s\ncandidate_sha=%s\nstarted_utc=%s\n' "$label" "$checkout" "$candidate" "$(date -u +%FT%TZ)"
  printf 'command='; printf '%q ' "$@"; printf '\n'
} > "$ESPT_EVIDENCE_DIR/run.txt"
finish(){
  local rc=$?; trap - EXIT
  printf '%s\n' "$rc" > "$ESPT_EVIDENCE_DIR/exit-code.txt" || exit 74
  printf 'finished_utc=%s\n' "$(date -u +%FT%TZ)" >> "$ESPT_EVIDENCE_DIR/run.txt" || exit 74
  exit "$rc"
}
trap finish EXIT
"$@" 2>&1 | tee "$ESPT_EVIDENCE_DIR/command.log"
