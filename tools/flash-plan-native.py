"""Native FFI replay of actual upstream payloads and independent zlib decompression."""
import ctypes as C
import json
from pathlib import Path
import random
import struct
import zlib
root=Path(__file__).resolve().parents[1]
lib=C.CDLL(str(root/"libprotocol.so"))
P=C.POINTER(C.c_uint8)
U=C.c_uint64
I=C.c_int32

def bind(name,args):
    f=getattr(lib,name)
    f.argtypes=args
    f.restype=I
    return f

begin=bind("esp_flash_plan_begin",[U,U,U,U,U,I,I,I,P,U])
block=bind("esp_flash_plan_block",[P,U,U,U,I,P,U])
finish=bind("esp_flash_plan_finish",[I,P,U])
compress=bind("esp_flash_plan_compress",[P,U,P,U])
def array(data):
    return (C.c_uint8*max(1,len(data)))(*data)
def output(n):
    return array([42]*n)
def enc(data,cap=None):
    cap=cap if cap is not None else 2*len(data)+1024
    o=output(cap)
    n=compress(array(data),len(data),o,cap)
    assert n>0
    return bytes(o[:n])
baseline=json.loads((root/"evidence/port-004-flash-plan/baseline.json").read_text())
for s in baseline["begins"]:
    out=output(33)
    n=begin(s["size"],s["compressed_size"],s["offset"],s["block"],s["erase"],s["stub"],s["compressed"],s["extended"],out,33)
    assert n==13+len(s["call"]["payload"])
    assert struct.unpack("<IQB",bytes(out[:13]))==(s["blocks"],s["call"]["timeout_us"],s["call"]["op"])
    assert list(out[13:n])==s["call"]["payload"]
blocks=0
matches=0
for s in baseline["writes"]:
    padded=bytes(s["input"])+b"\xff"*(-len(s["input"])%4)
    cases=[c for c in s["calls"] if c["op"] in (3,17)]
    source=b"".join(bytes(c["payload"][16:]) for c in cases) if s["compressed"] else padded
    if s["compressed"]:
        assert zlib.decompress(source)==padded
        ours=enc(padded)
        assert zlib.decompress(ours)==padded
        matches+=ours==source
    for i,c in enumerate(cases):
        inp=source[i*s["block"]:(i+1)*s["block"]]
        out=output(21+s["block"])
        n=block(array(inp),len(inp),i,s["block"],s["compressed"],out,len(out))
        assert n==5+len(c["payload"])
        assert struct.unpack("<IB",bytes(out[:5]))==(c["checksum"],c["op"])
        assert list(out[5:n])==c["payload"]
        blocks+=1
for c in baseline["finishes"]:
    o=output(4)
    assert finish(c["reboot"],o,4)==4 and list(o)==c["call"]["payload"]
rng=random.Random(6502)
for i in range(32):
    data=rng.randbytes(0 if i==0 else rng.randrange(4096))
    assert zlib.decompress(enc(data))==data
# Larger repetitive input at the documented bound.
data=bytes(range(256))*4096
assert zlib.decompress(enc(data))==data
short=output(1)
assert compress(array(b"ab"),2,short,1)==-4 and short[0]==42
print(json.dumps(dict(beginCases=len(baseline["begins"]),exactBlocks=blocks,finishCases=len(baseline["finishes"]),compressionCases=12,byteIdenticalCompression=matches,fuzzCompression=32,boundaryCompression=len(data),seed=6502)))
