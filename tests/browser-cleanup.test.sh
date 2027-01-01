#!/usr/bin/env bash
# Simulate a browser profile removal race, after a successful or failing test.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"; trap 'rm -rf -- "$work"' EXIT
export REAL_RM="$(command -v rm)" MOCK_ROOT="$work" CHROME_BIN=/bin/true
mkdir "$work/bin"
cat > "$work/bin/timeout" <<'MOCK'
#!/usr/bin/env bash
echo 'synthetic browser completion'
exit "${MOCK_EXIT:-0}"
MOCK
cat > "$work/bin/rm" <<'MOCK'
#!/usr/bin/env bash
target="${@: -1}"
if [[ -f "$target/port" ]]; then
  printf '%s\n' "$target" > "$MOCK_ROOT/profile"
  if [[ "${MOCK_PERSIST:-0}" == 1 || ! -f "$MOCK_ROOT/attempted" ]]; then
    touch "$MOCK_ROOT/attempted"
    echo 'synthetic profile directory not empty' >&2
    exit 1
  fi
fi
exec "$REAL_RM" "$@"
MOCK
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH"
run_case(){
  local name="$1" status="$2" persistent="$3" expected="$4" actual=0 dir target
  export MOCK_EXIT="$status" MOCK_PERSIST="$persistent" ESPT_EVIDENCE_ROOT="$work/$name"
  "$REAL_RM" -f "$work/attempted" "$work/profile"
  bash "$root/tools/browser-test.sh" > "$work/$name.log" 2>&1 || actual=$?
  [[ "$actual" == "$expected" ]] || { echo "$name: expected $expected, got $actual"; cat "$work/$name.log"; exit 1; }
  dir="$(find "$ESPT_EVIDENCE_ROOT" -mindepth 1 -maxdepth 1 -type d)"
  grep -qx "$expected" "$dir/exit-code.txt"
  grep -q 'synthetic profile directory not empty' "$dir/command.log"
  target="$(cat "$work/profile")"
  if [[ "$persistent" == 1 ]]; then
    [[ -d "$target" ]]; "$REAL_RM" -rf -- "$target"
  else
    [[ ! -e "$target" ]]
  fi
}
run_case transient-success 0 0 0
run_case transient-test-failure 17 0 17
run_case persistent-cleanup-failure 0 1 74
run_case persistent-test-failure 17 1 17
echo 'PASS: transient profile cleanup retried, persistent cleanup fails and original failure preserved'
