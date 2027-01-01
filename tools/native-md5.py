import ctypes as C, hashlib, json, random
from pathlib import Path
root=Path(__file__).resolve().parents[1]
lib=C.CDLL(str(root/'libprotocol.so'));md5=lib.esp_md5
md5.argtypes=[C.POINTER(C.c_uint8),C.c_uint64,C.POINTER(C.c_uint8),C.c_uint64];md5.restype=C.c_int32
def digest(data):
    buf=(C.c_uint8*max(1,len(data)))()
    if data:C.memmove(buf,data,len(data))
    out=(C.c_uint8*16)();assert md5(buf,len(data),out,16)==0;return bytes(out).hex()
record=json.loads((root/'evidence/port-004-md5/baseline.json').read_text());pattern=bytes((i*29+17)&255 for i in range(256))
for f in record['fixtures']:
    n=f['length'];data=(pattern*(n//256+1))[:n];assert hashlib.sha256(data).hexdigest()==f['sha256'];assert digest(data)==f['md5']
rng=random.Random(6502)
for _ in range(256):
    data=rng.randbytes(rng.randrange(4097));assert digest(data)==hashlib.md5(data).hexdigest()
print(json.dumps({'recordedCases':len(record['fixtures']),'randomCases':256,'maxRecordedBytes':16777216,'divergences':0,'scope':'native exported digest'}))
