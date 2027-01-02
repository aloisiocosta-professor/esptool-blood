#!/usr/bin/env bash
set -euo pipefail
test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"
tree="$(git rev-parse HEAD^{tree})"
printf 'commit=%s\ntree=%s\n' "$EXPECTED_SHA" "$tree"
src="$RUNNER_TEMP/generic-src"
mkdir -p "$src/src" "$src/tests" "$RUNNER_TEMP/generic-bin"
test "$(git ls-tree -r --name-only HEAD alpha/checksum | LC_ALL=C sort)" = "$(printf '%s\n' alpha/checksum/package.blood alpha/checksum/src/checksum.blood alpha/checksum/tests/checksum_test.blood)"
for pair in 'package.blood 39f44d537b59ed6573224bc2b874106cf1249fb1' 'src/checksum.blood 125753a4b5300e550d46f02aa49d11f04540385d' 'tests/checksum_test.blood 5b3e178e7faef704946f720b5a24c3764d788c3b'; do
  read -r path wanted <<< "$pair"
  test "$(git rev-parse "HEAD:alpha/checksum/$path")" = "$wanted"
  git show "HEAD:alpha/checksum/$path" > "$src/$path"
  test "$(git hash-object "$src/$path")" = "$wanted"
done
test "$(git hash-object tools/offline_release_verify/verifier.py)" = ca7104bcb62acfd3f4a835b3aeb4cb70e1e03251
test "$(git hash-object tools/offline_release_build/builder.py)" = 88f61741583dcef00271990f88825f224a9f3007
test "$(git hash-object LICENSE)" = 261eeb9e9f8b2b4b0d119366dda99c6fd7d35c64
sudo apt-get update
sudo apt-get install -y clang-19 lld-19 libclang-rt-19-dev
mkdir "$RUNNER_TEMP/blood"
curl --fail --location --retry 3 --proto '=https' -o "$RUNNER_TEMP/blood.tar.gz" https://github.com/anomalyco/blood/releases/download/v0.0.30/blood-0.0.30-linux-x86_64.tar.gz
echo "634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab  $RUNNER_TEMP/blood.tar.gz" | sha256sum -c
tar -xzf "$RUNNER_TEMP/blood.tar.gz" -C "$RUNNER_TEMP/blood"
export PATH="$RUNNER_TEMP/blood:$PATH" BLOOD_CC="$(command -v clang-19)" BLOOD_WASM_LD="$(command -v wasm-ld-19)" BLOOD_NO_VERDICT_CACHE=1
blood --version
clang-19 --version
wasm-ld-19 --version
python3 --version
node --version
sha256sum "$(command -v blood)" "$(realpath "$BLOOD_CC")" "$(realpath "$BLOOD_WASM_LD")"
cd "$src"
blood test --engine native
blood test --engine vm
blood build --emit cdylib -o "$RUNNER_TEMP/generic-bin/libchecksum.so"
blood build --target wasm32-unknown-unknown --emit cdylib -o "$RUNNER_TEMP/generic-bin/checksum.wasm"
sha256sum "$RUNNER_TEMP/generic-bin/"*
