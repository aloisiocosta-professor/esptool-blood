"""Replay recorded upstream behavior through exact compiled native Blood FFI."""
import ctypes as c
import json
import struct
from pathlib import Path

root=Path(__file__).resolve().parents[1]
fn=c.CDLL(str(root/"libprotocol.so")).esp_intelhex_parse
ptr=c.POINTER(c.c_uint8)
fn.argtypes=[ptr,c.c_uint64,ptr,c.c_uint64]
fn.restype=c.c_int32
names=["","InputLimit","DataLimit","RegionLimit","RecordSyntax","RecordLength","Checksum","RecordType","RecordShape","MissingEof","AfterEof","AddressOverflow","SectorOverlap","ShortOutput"]

def parse(data, cap=None):
    if cap is None:
        cap=min(4227076,len(data)+4)
    src=(c.c_uint8*max(1,len(data))).from_buffer_copy(data or b"\0")
    dst=(c.c_uint8*max(1,cap))()
    c.memset(dst,0xa5,len(dst))
    rc=fn(src,len(data),dst,cap)
    if rc<0:
        assert all(x==0xa5 for x in dst)
        return {"error":names[-rc]}
    assert 4<=rc<=cap and all(x==0xa5 for x in dst[rc:])
    count=struct.unpack_from("<I",dst)[0]
    assert count<=4096
    cursor,regions=4,[]
    for _ in range(count):
        assert cursor+8<=rc
        addr,length=struct.unpack_from("<II",dst,cursor)
        cursor+=8
        assert 0<length and cursor+length<=rc
        regions.append(dict(address=addr,data=list(dst[cursor:cursor+length])))
        cursor+=length
    assert cursor==rc
    return dict(regions=regions)

cases=json.loads((root/"evidence/port-004-intelhex/baseline.json").read_text())["cases"]
for item in cases:
    expected=item.get("candidate",item["original"])
    expected={"error":expected["error"]} if "error" in expected else {"regions":expected["regions"]}
    assert parse(item["input"].encode())==expected,item["id"]

assert parse(b":021000001122BB\n:00000001FF\n",4)=={"error":"ShortOutput"}
assert parse(bytes(16777217),4)=={"error":"InputLimit"}
def record(typ,address,data):
    raw=bytes([len(data),address>>8,address&255,typ])+bytes(data)
    return b":"+raw.hex().encode()+bytes([(-sum(raw))&255]).hex().encode()+b"\n"
eof=record(1,0,[])
sparse=[]
for k in range(4097):
    if k%16==0:
        sparse.append(record(4,0,[k>>12,(k>>4)&255]))
    sparse.append(record(0,(k%16)*4096,[1]))
assert parse(b"".join(sparse)+eof,4)=={"error":"RegionLimit"}
assert parse(record(0,0,[0]*255)*(4194304//255+1)+eof,4)=={"error":"DataLimit"}
print(json.dumps(dict(runtime="native",cases=len(cases),parityMatches=sum("candidate" not in x for x in cases),documentedDifferences=sum("candidate" in x for x in cases),boundaryChecks=4,unexpected=0)))
