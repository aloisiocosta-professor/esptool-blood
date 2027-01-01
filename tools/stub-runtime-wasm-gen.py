"""Compile the exact native replay bodies as a test-only WASM dispatcher.

The temporary native generator contains licensed pinned asset Base64. Strip
all six fixture functions before output; the WASM host supplies encoded inputs
at call time. No vendor bytes in compiled module/source/evidence. No production
logic changes, no JS fallback, same fake effect/checking layers and test bodies.
"""
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
scratch = Path(sys.argv[1])
src = scratch / 'src'
native = (scratch / 'tests/stub_runtime_local_generated.blood').read_text()
# Match the complete six literal fixture helpers as created by the pinned
# local generator; refuse unexpected structure rather than leak any assets.
helper = r'(?m)^fn (s3_(?:text|data)|p4_(?:text|data)|p4rev_(?:text|data))\(\)->Vec<u8> fails \{esp_proto\.base64\.DecodeError\} \{\n let encoded=[^\n]+\n let bytes=std\.text\.into_bytes\(move encoded\)\n esp_proto\.base64\.decode\(bytes\.view_of\(\)\)\?\n\}\n'
stripped, count = re.subn(helper, '', native)
assert count == 6 and 'let encoded=' not in stripped
assert native.count('let encoded=') == 6
assert stripped.startswith('namespace esp_proto.tests.stub_runtime_generated\n')
stripped = stripped.replace('// TEMPORARY local pinned test fixtures; never commit or upload this file.', '// Native replay bodies; encoded input supplied to compiled WASM at call time.')
# The source transformation substitutes only input providers and typed error
# adaptation; commands, state, guards, mock providers, data hashes and asserts
# remain the exact native implementation/replay.
argument_map = {'s3_text':'encoded_text','s3_data':'encoded_data','p4_text':'encoded_text','p4_data':'encoded_data','p4rev_text':'legacy_text','p4rev_data':'legacy_data'}
for name, argument in argument_map.items():
    stripped = stripped.replace(name+'()?', 'decode_fixture('+argument+')?')
    assert name+'()' not in stripped
# Only the two positive P4 profile admission calls propagate PlanError.
stripped, plan_count = re.subn(r'(?m)(^ let (?:modern|legacy)=esp_proto\.stub_runtime\.plan\([^\n]+\))\?$',r'\1 catch {_=>fail .Plan}',stripped)
assert plan_count == 2
stripped = stripped.replace('namespace esp_proto.tests.stub_runtime_generated\n', '''namespace esp_proto.tests.stub_runtime_generated

@derive(Copy)
pub enum ReplayFailure { Decode, Plan }
fn decode_fixture(encoded:[u8])->Vec<u8> fails {ReplayFailure} {
    esp_proto.base64.decode(encoded) catch {_=>fail .Decode}
}
''', 1)
cases = []
plain = (root/'tests/stub_runtime_test.blood').read_text()
signature = 'encoded_text:[u8],encoded_data:[u8],legacy_text:[u8],legacy_data:[u8]'

def rewrite_tests(text, scope, signature, error):
    def convert(m):
        n = len(cases)
        cases.append({'index':n,'scope':scope,'name':m.group(1)})
        return f'pub fn case_{n}({signature})->() fails {{{error}}} {{'
    return re.sub(r'(?m)^test "([^"]+)" \{', convert, text)

plain = rewrite_tests(plain, 'stub_runtime', '', 'esp_proto.stub_runtime.PlanError')
assert len(cases) == 5
body = rewrite_tests(stripped, 'stub_runtime_generated', signature, 'ReplayFailure')
assert len(cases) == 64
assert sum(c['name'].startswith('stub oracle ') for c in cases) == 16
assert sum(c['name'].startswith('stub adversarial ') for c in cases) == 43
assert 'let encoded=' not in plain and 'let encoded=' not in body
# Wrong expected command negative control: use the same actual first replay,
# change only the mock expected opcode from MEM_BEGIN to unrelated opcode.
first = next(c['index'] for c in cases if c['name']=='stub oracle s3-uart')
first_decl = f'pub fn case_{first}('
start = body.index(first_decl)
stop = body.index(f'pub fn case_{first+1}(', start)
negative = body[start:stop].replace(first_decl, 'pub fn wrong_expected_command(',1)
assert negative.count('let commands:Vec<u8>=[5u8,')==1
negative = negative.replace('let commands:Vec<u8>=[5u8,','let commands:Vec<u8>=[4u8,',1)
body += '\n'+negative
(src/'stub_runtime_native_tests_wasm.blood').write_text(plain)
(src/'stub_runtime_generated_tests_wasm.blood').write_text(body)
# Dynamic input slices use the standard Blood ABI (ptr,len pairs).
dispatch = f'''namespace esp_proto.stub_runtime_wasm_harness

@export("stub_runtime_test_case")
pub fn run(index:i32,{signature})->i32 {{
    match index {{
'''
for c in cases:
    args = '' if c['scope']=='stub_runtime' else 'encoded_text,encoded_data,legacy_text,legacy_data'
    dispatch += f"        {c['index']}=>esp_proto.tests.{c['scope']}.case_{c['index']}({args}) catch {{_=>return -1}},\n"
dispatch += '''        64=>esp_proto.tests.stub_runtime_generated.wrong_expected_command(encoded_text,encoded_data,legacy_text,legacy_data) catch {_=>return -1},
        65=>unconsumed_event(),
        _=>return -2,
    }
    0
}
fn unconsumed_event()->() {
    let commands:Vec<u8>=[5u8]
    let header:Vec<u32>=[0u32,0u32,0u32,0u32]
    let sizes:Vec<u64>=[16u64]
    let checksums:Vec<i32>=[0]
    let timeouts:Vec<u64>=[3000u64]
    let digests:Vec<u8>=[0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8,0u8]
    let raw:Vec<u8>=[79u8,72u8,65u8,73u8]
    provide {esp_proto.tests.stub_runtime.Records(move commands,move header,move sizes,move checksums,move timeouts,move digests,move raw,0u8,0u32,false,0u32)} {
        esp_proto.tests.stub_runtime.Trace.done(1u32,0u32)
    }
}
'''
(src/'stub_runtime_wasm_harness.blood').write_text(dispatch)
package = (root/'package.blood').read_text()
assert package.count('] }')==1
(scratch/'package.blood').write_text(package.replace('] }',', "stub_runtime_test_case"] }'))
(scratch/'wasm-cases.json').write_text(json.dumps(cases,indent=2)+'\n')
# Refuse any accidental literal fixture declaration in compiled source.
for path in src.glob('*_wasm.blood'):
    assert 'let encoded=' not in path.read_text()
