#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf -- "$temp"' EXIT
mkdir -p "$temp/upstream" "$temp/evidence"
cat > "$temp/bloodport-fake" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$1" in
  bridge) mkdir -p blood/esp_proto/src blood/esp_proto/cases; printf 'Package {\n    entry: "main"\n}\n' > blood/esp_proto/package.blood ;;
  record) printf '{"id":"synthetic","input":"abc"}\n' > blood/esp_proto/cases/cases.jsonl ;;
  build) echo "synthetic build"; if [ "${FAIL_STEP:-}" = build ]; then exit 17; fi ;;
  gate) if [ "${3:-}" = --strict ] && [ "${FAIL_STEP:-}" = strict ]; then echo "synthetic strict failure" >&2; exit 23; fi ;;
esac
MOCK
chmod +x "$temp/bloodport-fake"
run_case() {
  local fail="$1" expected="$2" actual=0
  FAIL_STEP="$fail" BLOODPORT_EVIDENCE_DIR="$temp/evidence" bash "$root/tools/bloodport-replay.sh" "$temp/upstream" "$temp/bloodport-fake" > "$temp/result.log" 2>&1 || actual=$?
  [ "$actual" = "$expected" ] || { echo "wrong result expected=$expected actual=$actual"; return 1; }
  local dir
  dir="$(find "$temp/evidence" -mindepth 1 -maxdepth 1 -type d | sort | comm -23 - "$temp/previous")"
  [ -n "$dir" ] && [ -d "$dir" ] || { echo "missing unique retained evidence for $fail"; return 1; }
  grep -q '"id":"synthetic"' "$dir/cases/cases.jsonl"
  grep -qx "$expected" "$dir/exit-code.txt"
  if [ "$fail" = build ]; then grep -q 'synthetic build' "$dir/build.log"; fi
  if [ "$fail" = strict ]; then grep -q 'synthetic strict failure' "$dir/strict-gate.log"; fi
  if [ "$fail" = none ]; then grep -q 'strict-gate' "$dir/steps.tsv"; fi
  find "$temp/evidence" -mindepth 1 -maxdepth 1 -type d | sort > "$temp/previous"
}
: > "$temp/previous"
run_case build 17
run_case strict 23
run_case none 0
echo "PASS: failure at build, failure at strict gate, and success preserve separate current-run cases and status"
