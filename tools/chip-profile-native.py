"""Native pure Blood FFI replay of recorded actual esptool-js ABI vectors."""
import ctypes as C
import json
from pathlib import Path
import sys

root=Path(__file__).resolve().parents[1]
cases=json.loads(Path(sys.argv[1]).read_text())
lib=C.CDLL(str(root/"libprotocol.so"))
query=lib.esp_chip_profile_query
query.argtypes=[C.c_int32,C.c_int32,C.c_uint32,C.c_uint32,C.POINTER(C.c_uint8),C.c_uint64]
query.restype=C.c_int32
count=short=0
def check(c,k,key,arg,expected,capacity):
    output=(C.c_uint8*64)(*([0xa5]*64))
    got=query(c,k,key,arg,output,capacity)
    want=-1 if expected is None else -2 if len(expected)>capacity else len(expected)
    assert got==want,(c,k,key,arg,capacity,got,want)
    if got>=0: assert bytes(output[:got])==expected,(c,k,key,arg,got)
    assert bytes(output[max(0,got):])==bytes([0xa5])*(64-max(0,got)),(c,k,key,arg,got)
for c,k,key,arg,expected in cases:
    expected=bytes.fromhex(expected) if expected is not None else None
    check(c,k,key,arg,expected,64); count+=1
    if expected is not None:
        check(c,k,key,arg,expected,len(expected)-1);short+=1
print(json.dumps(dict(runtime="native",cases=count,shortOutputChecks=short,unexpectedDivergences=0,noHardware=True)))
