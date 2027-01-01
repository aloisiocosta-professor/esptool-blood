#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
# Always use the failure-safe wrapper, even when launched outside Actions.
if [[ -z "${ESPT_EVIDENCE_DIR:-}" ]]; then
  exec bash "$root/tools/evidence-run.sh" browser bash "$root/tools/browser-test.sh" "$@"
fi
chrome="${CHROME_BIN:-$(command -v google-chrome || command -v chromium)}"
work="$(mktemp -d)"
portfile="$work/port"
python3 - "$root" "$portfile" <<'PY' > "$ESPT_EVIDENCE_DIR/server.log" 2>&1 &
import os,sys,http.server
os.chdir(sys.argv[1]); server=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
with open(sys.argv[2],'w') as f: f.write(str(server.server_port))
server.serve_forever()
PY
server=$!
cleanup() {
  local rc=$? attempt
  trap - EXIT
  kill "$server" 2>/dev/null || true
  wait "$server" 2>/dev/null || true
  # Chrome helper processes may still finish writing after the driver exits.
  for attempt in {1..10}; do
    if rm -rf -- "$work"; then exit "$rc"; fi
    sleep .2
  done
  echo "Browser profile cleanup failed after 10 attempts; workspace preserved: $work" >&2
  [[ "$rc" != 0 ]] || rc=74
  exit "$rc"
}
trap cleanup EXIT
for _ in {1..50}; do [[ -s "$portfile" ]] && break; sleep .1; done
[[ -s "$portfile" ]]
timeout 60s node "$root/tools/browser-drive.mjs" "$chrome" "$work/chrome" "http://127.0.0.1:$(cat "$portfile")/tests/${1:-serial-browser.html}" "${2:-PASS: 6 browser checks; fake port, Blood WASM, no hardware}"
