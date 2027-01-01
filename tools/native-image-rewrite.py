"""Replay the exact original image rewrite traces through native Blood FFI."""
import ctypes as c
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
fixtures=json.loads((root/"evidence/port-004-binary/baseline.json").read_text())["images"]
cases=json.loads((root/"evidence/port-004-rewrite/baseline.json").read_text())["cases"]
fn=c.CDLL(str(root/"libprotocol.so")).esp_image_rewrite
ptr=c.POINTER(c.c_uint8)
fn.argtypes=[ptr,c.c_uint64,c.c_uint8,c.c_uint32,c.c_uint32,c.c_int32,c.c_int32,c.c_int32,ptr,c.c_uint64]
fn.restype=c.c_int32
def invoke(data,case,capacity=None):
    if capacity is None: capacity=len(data)
    src=(c.c_uint8*max(1,len(data))).from_buffer_copy(data or b"\0")
    dst=(c.c_uint8*max(1,capacity))()
    c.memset(dst,0xa5,len(dst))
    r=case["resolved"]
    status=fn(src,len(data),case["family"],case["address"],case["bootOffset"],r["mode"],r["frequency"],r["size"],dst,capacity)
    assert bytes(src[:len(data)])==data
    if status!=1:
        assert all(x==0xa5 for x in dst)
        return dict(status=status)
    assert capacity>=len(data) and all(x==0xa5 for x in dst[len(data):])
    return dict(status=status,output=list(dst[:len(data)]))
for case in cases:
    fixture=next(x for x in fixtures if x["id"]==case["image"])
    exp=case.get("candidate",case["original"])
    assert invoke(bytes(fixture["input"]),case)==(exp if exp["status"]==1 else {"status":exp["status"]}),case["id"]
good=next(x for x in cases if x["id"]=="digest")
data=bytes(next(x for x in fixtures if x["id"]==good["image"])["input"])
assert invoke(data,good,1)==dict(status=-6)
assert invoke(bytes(33554433),good,1)==dict(status=-1)
assert invoke(data,dict(good,family=2))==dict(status=-2)
for mode,freq,size in [(5,0,32),(1,0,33),(1,16,32)]:
    assert invoke(data,dict(good,resolved=dict(mode=mode,frequency=freq,size=size)))==dict(status=-5)
print(json.dumps(dict(runtime="native",cases=len(cases),parityMatches=sum("candidate" not in x for x in cases),documentedDifferences=sum("candidate" in x for x in cases),boundaryChecks=6,unexpected=0)))
