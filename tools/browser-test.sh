#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
chrome="${CHROME_BIN:-$(command -v google-chrome || command -v chromium)}"
work="$(mktemp -d)"
portfile="$work/port"
python3 - "$root" "$portfile" <<'PY' > "$work/server.log" 2>&1 &
import os,sys,http.server
os.chdir(sys.argv[1]); server=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
with open(sys.argv[2],'w') as f: f.write(str(server.server_port))
server.serve_forever()
PY
server=$!
trap 'kill "$server" 2>/dev/null || true; rm -rf -- "$work"' EXIT
for _ in {1..50}; do [[ -s "$portfile" ]] && break; sleep .1; done
[[ -s "$portfile" ]]
"$chrome" --headless --disable-gpu --no-sandbox --disable-dev-shm-usage --user-data-dir="$work/chrome" --virtual-time-budget=5000 --dump-dom "http://127.0.0.1:$(cat "$portfile")/tests/serial-browser.html" > "$work/dom" 2> "$work/chrome.log" || { cat "$work/chrome.log"; exit 1; }
grep -F '<pre id="result">PASS: 6 browser checks; fake port, Blood WASM, no hardware</pre>' "$work/dom" || { cat "$work/dom"; exit 1; }
