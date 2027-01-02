#!/usr/bin/env bash
set -euo pipefail
test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"
printf 'candidate=%s tree=%s\n' "$EXPECTED_SHA" "$(git rev-parse HEAD^{tree})"
command -v strace >/dev/null
strace --version | head -n 1
export PATH="$RUNNER_TEMP/blood:$PATH" BLOOD_CC="$(command -v clang-19)" BLOOD_WASM_LD="$(command -v wasm-ld-19)" BLOOD_NO_VERDICT_CACHE=1
test "$(sha256sum "$(command -v blood)" | cut -d' ' -f1)" = 40aa10632fa7fbcbbbd40fef9c830db6f9e4e7b67546ec5d76a7f82db5a077d4
root="$RUNNER_TEMP/generic-link-observation"
mkdir -m 700 "$root"
trap 'rm -f -- "$root/native.trace" "$root/wasm.trace"' EXIT
repo="$PWD"
for kind in native wasm; do
  src="$root/$kind-src"
  mkdir -p "$src/src" "$src/tests"
  for pair in 'package.blood 39f44d537b59ed6573224bc2b874106cf1249fb1' 'src/checksum.blood 125753a4b5300e550d46f02aa49d11f04540385d' 'tests/checksum_test.blood 5b3e178e7faef704946f720b5a24c3764d788c3b'; do
    read -r path wanted <<< "$pair"
    test "$(git hash-object "$RUNNER_TEMP/generic-src/$path")" = "$wanted"
    cp -- "$RUNNER_TEMP/generic-src/$path" "$src/$path"
  done
  if [ "$kind" = native ]; then
    output=libchecksum.so
    target=()
  else
    output=checksum.wasm
    target=(--target wasm32-unknown-unknown)
  fi
  (
    cd "$src"
    # Filenames are printed fully by strace; other strings capped at one character.
    # No raw trace or arguments printed, exported, or uploaded. Local file removed by trap.
    ulimit -f 2048
    timeout 180s strace -qq -f -e trace=execve -s 1 -o "$root/$kind.trace" blood build "${target[@]}" --emit cdylib -o "$root/$output"
  )
  cmp -- "$RUNNER_TEMP/generic-bin/$output" "$root/$output" || { echo "BLOCKED: $kind traced output differs"; exit 1; }
  printf '%s ordinary/traced digest matches: %s\n' "$kind" "$(sha256sum "$root/$output" | cut -d' ' -f1)"
  python3 -B "$repo/tools/offline_link_provenance/parse_exec_trace.py" "$kind" "$root/$kind.trace"
done
echo 'OA08 BLOCKED: trace records only successful process identities, not final linkage contributions or license closure.'
