"""Build a payload-free test-only dispatcher from direct pure state test bodies.
Native local fixture source is ephemeral; use only appended descriptor tests,
replace two S3 literal helper calls with real Blood decode on memory inputs,
retain test assertions and the same production linear continuation. No FFI
change to production package, no browser/hardware access.
"""
import json,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
scratch=Path(sys.argv[1]); src=scratch/'src'
raw=(scratch/'tests/stub_runtime_local_generated.blood').read_text(); marker='// STUB_ASYNC_GENERATED_START'
assert raw.count(marker)==1
body=raw[raw.index(marker):]
assert 'let encoded=' not in body and 's3_text()?' in body and 's3_data()?' in body
body=body.replace('s3_text()?','decode_fixture(encoded_text)?').replace('s3_data()?','decode_fixture(encoded_data)?')
body,nstart=re.subn(r'(?m)(^ let machine=esp_proto\.stub_runtime\.start\([^\n]+\))\?$',r'\1 catch {_=>fail .Start}',body)
assert nstart==26
body='''namespace esp_proto.tests.stub_runtime_generated

@derive(Copy)
pub enum ReplayFailure { Decode, Start }
fn decode_fixture(encoded:[u8])->Vec<u8> fails {ReplayFailure} {
    esp_proto.base64.decode(encoded) catch {_=>fail .Decode}
}
'''+body
cases=[]
def convert(text,namespace,sig,error):
 def rewrite(m):
  n=len(cases);cases.append({'index':n,'scope':namespace,'name':m.group(1)});return f'pub fn case_{n}({sig})->() fails {{{error}}} {{'
 return re.sub(r'(?m)^test "([^"]+)" \{',rewrite,text)
plain=convert((root/'tests/stub_async_test.blood').read_text(),'stub_async','','esp_proto.stub_runtime.UploadError')
assert len(cases)==4
sig='encoded_text:[u8],encoded_data:[u8]'
body=convert(body,'stub_runtime_generated',sig,'ReplayFailure')
assert len(cases)==30
first=next(c['index'] for c in cases if c['name']=='stub continuation actual s3-uart immutable snapshot trace')
begin=f'pub fn case_{first}(';start=body.index(begin);stop=body.index(f'pub fn case_{first+1}(',start)
negative=body[start:stop].replace(begin,'pub fn wrong_trace(',1)
assert negative.count('let commands=[5u8,')==1
negative=negative.replace('let commands=[5u8,','let commands=[4u8,',1)
body+='\n'+negative
(src/'stub_async_plain_wasm.blood').write_text(plain)
(src/'stub_async_direct_wasm.blood').write_text(body)
assert 'let encoded=' not in body
h='namespace esp_proto.stub_async_wasm_harness\n\n@export("stub_async_test_case")\npub fn run(index:i32,'+sig+')->i32 {\n    match index {\n'
for c in cases:
 args='' if c['scope']=='stub_async' else 'encoded_text,encoded_data'
 h+=f'        {c["index"]}=>esp_proto.tests.{c["scope"]}.case_{c["index"]}({args}) catch {{_=>return -1}},\n'
h+='''        30=>esp_proto.tests.stub_runtime_generated.wrong_trace(encoded_text,encoded_data) catch {_=>return -1},
        _=>return -2,
    }
    0
}
'''
(src/'stub_async_harness_wasm.blood').write_text(h)
pkg=(root/'package.blood').read_text();assert pkg.count('] }')==1
(scratch/'package.blood').write_text(pkg.replace('] }',', "stub_async_test_case"] }'))
(scratch/'wasm-cases.json').write_text(json.dumps(cases,indent=2)+'\n')
