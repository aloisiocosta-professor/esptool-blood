#!/usr/bin/env bash
# Compiler conformance only; temp test has no vendor assets, no actual effects.
set -euo pipefail
: "${ESPT_EVIDENCE_DIR:?set evidence output directory}"
out=$(realpath "$ESPT_EVIDENCE_DIR")
probe=tests/stub_async_external_ownership_probe.blood
if [[ -e "$probe" ]]; then echo 'refusing existing probe file' >&2; exit 1; fi
trap 'rm -f "$probe"' EXIT
probe_case(){
 local label=$1 expected=$2 body=$3 rc=0
 cat > "$probe" <<'BLOOD'
namespace esp_proto.tests.stub_async_external_ownership_probe

test "external ownership compiler probe" {
    let req=esp_proto.stub_runtime.Request {chip:.Esp32S3,revision:0u32,security:.Unsecured,port:.Other,verified_identity:true,verified_running_stub:true,epoch:7u64,operation:19u64}
    let empty=[0u8;1]
    let scratch=[0u8;1]
    let machine=esp_proto.stub_runtime.start(req,empty[..0u64],empty[..0u64],0u64)?
BLOOD
 printf '%s\n}\n' "$body" >> "$probe"
 blood check > "$out/$label.log" 2>&1 || rc=$?
 printf '%s\n' "$rc" > "$out/$label.exit"
 if [[ "$expected" == ok ]]; then [[ "$rc" == 0 ]]; else [[ "$rc" != 0 ]] && grep -q "$expected" "$out/$label.log"; fi
 printf '%s exit=%s expected=%s\n' "$label" "$rc" "$expected"
}
probe_case sealed-token sealed_field_write $'    defer {let _=esp_proto.stub_runtime.release(move machine)}\n    machine.token=900u32'
probe_case sealed-nested sealed_field_write $'    defer {let _=esp_proto.stub_runtime.release(move machine)}\n    machine.text.push(1u8)'
probe_case clone not_copyable $'    defer {let _=esp_proto.stub_runtime.release(move machine)}\n    let second=machine.clone()\n    let _=esp_proto.stub_runtime.release(move second)'
probe_case move use_after_move $'    let second=move machine\n    defer {let _=esp_proto.stub_runtime.release(move second)}\n    let step=esp_proto.stub_runtime.dispatch(mut machine,true,mut scratch)\n    assert step is .Ready(_)'
probe_case discard linear_not_consumed $'    let step=esp_proto.stub_runtime.dispatch(mut machine,true,mut scratch)\n    assert step is .Ready(_)'
# Same-package plain reads permitted by Blood language docs. Sealing writes and
# linear ownership is NOT confidentiality or a security boundary against same-package readers.
probe_case same-package-read ok $'    defer {let _=esp_proto.stub_runtime.release(move machine)}\n    assert machine.text.len()==0u64'
