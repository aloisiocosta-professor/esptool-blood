"""Generate isolated executable WASM from the exact existing SPI native test bodies.

Production src, package, FFI and original fixture bodies remain unchanged.
The temporary package exports only one extra test dispatch.
"""
import json,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1])
src=out/"src"
cases=[]
for name in ("spi_read_cases","spi_read_replay"):
    source=(root/"tests"/(name+".blood")).read_text()
    def convert(m):
        i=len(cases)
        cases.append(m.group(1))
        return f"pub fn case_{i}()->() fails {{esp_proto.spi_read.SpiError}} {{"
    (src/(name+"_wasm.blood")).write_text(re.sub(r'^test "([^"]+)" \{',convert,source,flags=re.M))
assert len(cases)==102
cases.append("SPI actual pre-read disconnected mock, no writes and typed result")
dispatch='namespace esp_proto.spi_effect_wasm_harness\n\n'
# Small dispatch groups avoid excessive resolver nesting in one function.
for low in range(0,102,20):
    high=min(102,low+20)
    dispatch+=f"fn group_{low}(index:i32)->i32 {{\n    match index {{\n"
    for i in range(low,high):
        dispatch+=f"        {i}=>esp_proto.tests.spi_read_replay.case_{i}() catch {{_=>return -1}},\n"
    dispatch+='        _=>return -2,\n    }\n    0\n}\n'
dispatch+='''pub layer DisconnectedRegisters: esp_proto.spi_read.Registers {
    fn read(address:u32)->u32 fails {esp_proto.spi_read.RegisterError} {
        let _=address
        fail .Disconnected
    }
    fn write(address:u32,value:u32)->() fails {esp_proto.spi_read.RegisterError} {
        let _=address
        let _=value
        assert false
    }
}
fn pre_read_disconnected()->() {
    provide {DisconnectedRegisters} {
        let result=try esp_proto.spi_read.read_flash_id(4)
        assert result is .Err(e) && e is .PreRead(reason) && reason is .Disconnected
        // Controller recovery is unnecessary, but the host epoch is unusable.
        assert !esp_proto.spi_read.requires_recovery(esp_proto.spi_read.SpiError.PreRead(esp_proto.spi_read.RegisterError.Disconnected))
    }
}
fn wrong_register_value()->() {
    let kinds:Vec<u8>=[2u8]
    let addresses:Vec<u32>=[123u32]
    let values:Vec<u32>=[9u32]
    provide {esp_proto.tests.spi_read_replay.Records(move kinds,move addresses,move values,1u64,-1)} {
        let _=try esp_proto.tests.spi_read_replay.Trace.write(123u32,8u32)
    }
}
fn missing_event()->() {
    let kinds:Vec<u8>=[1u8]
    let addresses:Vec<u32>=[123u32]
    let values:Vec<u32>=[0u32]
    provide {esp_proto.tests.spi_read_replay.Records(move kinds,move addresses,move values,1u64,-1)} {
        esp_proto.tests.spi_read_replay.Trace.done()
    }
}
@export("spi_test_effect_case")
pub fn run(index:i32)->i32 {
    if index<0 {return -2}
'''
for low in range(0,102,20):
    high=min(102,low+20)
    dispatch+=f"    if index<{high} {{return group_{low}(index)}}\n"
dispatch+='''    if index==102 {pre_read_disconnected();return 0}
    if index==103 {wrong_register_value();return 0}
    if index==104 {missing_event();return 0}
    -2
}
'''
(src/"spi_effect_wasm_harness.blood").write_text(dispatch)
package=(root/"package.blood").read_text()
assert package.count("] }")==1 and "spi_test_effect_case" not in package
(out/"package.blood").write_text(package.replace("] }",', "spi_test_effect_case"] }'))
(out/"cases.json").write_text(json.dumps(cases)+"\n")
