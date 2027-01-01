"""Native FFI replay of actual esptool-js read-only observation snapshots."""
import ctypes as C
import json
from pathlib import Path
import sys

root=Path(__file__).resolve().parents[1]
cases=json.loads(Path(sys.argv[1]).read_text())
lib=C.CDLL(str(root/"libprotocol.so"))
query=lib.esp_chip_observation_query
ptr=C.POINTER(C.c_uint8)
query.argtypes=[C.c_int32,C.c_int32,C.c_uint32,ptr,C.c_uint64,ptr,C.c_uint64]
query.restype=C.c_int32
count=short=0
def check(chip,kind,baud,raw,expected,label,capacity):
    data=(C.c_uint8*max(1,len(raw)))(*raw)
    output=(C.c_uint8*512)(*([0xa5]*512))
    got=query(chip,kind,baud,data,len(raw),output,capacity)
    want=expected if isinstance(expected,int) else -2 if len(expected)>capacity else len(expected)
    assert got==want,(chip,kind,label,capacity,got,want)
    if got>=0: assert bytes(output[:got])==expected,(chip,kind,label,bytes(output[:got]),expected)
    assert bytes(output[max(0,got):])==bytes([0xa5])*(512-max(0,got)),(chip,kind,label,got)
for chip,kind,baud,raw,expected,label in cases:
    raw=bytes.fromhex(raw)
    expected=bytes.fromhex(expected) if isinstance(expected,str) else expected
    check(chip,kind,baud,raw,expected,label,512);count+=1
    if isinstance(expected,bytes):
        check(chip,kind,baud,raw,expected,label,len(expected)-1);short+=1
print(json.dumps(dict(runtime="native",cases=count,shortOutputChecks=short,unexpectedDivergences=0,noHardware=True)))
