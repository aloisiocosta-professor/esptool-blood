"""Generate a temporary WASM harness from the existing exact native replay bodies.

No production code rewriting, duplicated domain implementation, or JS fallback.
The original tests' assert, try and explicit fake-effect providers remain intact.
"""
import json,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1])
src=out/"src"
cases=[]
for name in ("flash_multi_cases","flash_multi_test"):
    text=(root/"tests"/(name+".blood")).read_text()
    def convert(match):
        n=len(cases)
        cases.append((name,n,match.group(1)))
        return f"pub fn case_{n}()->() fails {{esp_proto.flash_multi.MultiError}} {{"
    generated=re.sub(r'^test "([^"]+)" \{',convert,text,flags=re.M)
    (src/(name+"_wasm.blood")).write_text(generated)
# The shared native fake trace provider has one unrelated native test at EOF.
# Copy service and layer definitions unchanged; do not compile test declarations.
trace=(root/"tests/flash_transfer_replay.blood").read_text().split('\ntest "',1)[0]
(src/"flash_transfer_replay_wasm.blood").write_text(trace+"\n")
(src/"flash_multi_replay_wasm.blood").write_text((root/"tests/flash_multi_replay.blood").read_text())
assert len(cases)==19
assert sum(name=="flash_multi_cases" for name,_,_ in cases)==14
dispatch='namespace esp_proto.flash_multi_wasm_harness\n\n'
dispatch+='@export("flash_multi_test_case")\npub fn run(index:i32)->i32 {\n    match index {\n'
for name,n,_ in cases:
    dispatch+=f"        {n}=>esp_proto.tests.{name}.case_{n}() catch {{_=>return -1}},\n"
dispatch+='        19=>wrong_trace_value(),\n        20=>missing_trace_event(),\n        _=>return -2,\n    }\n    0\n}\n'
# Deliberately malformed trace controls: these must trap in the compiled
# runtime, proving the shared test assertions are not erased or ignored.
dispatch += '''fn wrong_trace_value()->() {
    let kinds:Vec<u8>=[2u8]
    let args1:Vec<u64>=[0u64]
    let args2:Vec<u64>=[0u64]
    let lengths:Vec<u64>=[1u64]
    let wire:Vec<u8>=[9u8]
    let actual=[8u8]
    provide {esp_proto.tests.flash_transfer_replay.Records(move kinds,move args1,move args2,move lengths,move wire,1u64)} {
        esp_proto.tests.flash_transfer_replay.Trace.event(2u8,0u64,0u64,actual)
    }
}
fn missing_trace_event()->() {
    let kinds:Vec<u8>=[1u8]
    let args1:Vec<u64>=[0u64]
    let args2:Vec<u64>=[0u64]
    let lengths:Vec<u64>=[0u64]
    let wire:Vec<u8>=[0u8]
    provide {esp_proto.tests.flash_transfer_replay.Records(move kinds,move args1,move args2,move lengths,move wire,1u64)} {
        esp_proto.tests.flash_transfer_replay.Trace.done()
    }
}
'''
(src/"flash_multi_wasm_harness.blood").write_text(dispatch)
package=(root/"package.blood").read_text()
assert package.count("] }")==1
(out/"package.blood").write_text(package.replace("] }",', "flash_multi_test_case"] }'))
(out/"cases.json").write_text(json.dumps([name for _,_,name in cases])+ "\n")
