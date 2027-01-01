"""Compiled native ABI replay and observational runtime metrics."""
import ctypes as C
import hashlib
import json
from pathlib import Path
import resource
import statistics
import struct
import sys
import time
root=Path(__file__).resolve().parents[1]
lib=C.CDLL(str(root/"libprotocol.so"))
P=C.POINTER(C.c_uint8);U=C.c_uint64
fn=lib.esp_flash_progress_plan
fn.argtypes=[P,U,P,U,U,P,U]
fn.restype=C.c_int32

def input_bytes(c):
    state=c["seed"]
    data=bytearray()
    for i in range(c["n"]):
        pattern=c["pattern"]
        if pattern=="zero": data.append(0)
        elif pattern=="repeat": data.append(i&255)
        else:
            state=(state*1664525+1013904223)&0xffffffff
            data.append(42 if pattern=="mixed" and i%128<100 else state>>24)
    return bytes(data)+b"\xff"*(c["preparedSize"]-len(data))
def hash(data):return hashlib.sha256(data).hexdigest()
def arr(data):return (C.c_uint8*max(1,len(data)))(*data)
def invoke(prepared,stream,block,capacity):
    p,s,o=arr(prepared),arr(stream),arr([42]*capacity)
    before=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    start=time.perf_counter_ns()
    rc=fn(p,len(prepared),s,len(stream),block,o,capacity)
    elapsed=(time.perf_counter_ns()-start)/1_000_000
    after=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return rc,bytes(o),elapsed,before,after
baseline=json.loads((root/"evidence/port-004-compressed-progress/transport-baseline.json").read_text())
measurements=[]
blocks=0
for c in baseline["cases"]:
    p=input_bytes(c);s=bytes.fromhex(c["compressedHex"]);b=c["block"];expected=[e["written"] for e in c["progress"][1:]]
    assert hash(p)==c["preparedSha256"] and hash(s)==c["compressedSha256"]
    work=sum(min((i+1)*b,len(s))+len(p)+1 for i in range(len(expected)))
    samples=[];before_min=10**12;after_max=0
    for _ in range(3):
        rc,out,ms,before,after=invoke(p,s,b,8+4*len(expected))
        assert rc==len(expected)
        assert struct.unpack("<Q"+"I"*len(expected),out)==tuple([work]+expected)
        samples.append(ms);before_min=min(before_min,before);after_max=max(after_max,after)
    blocks+=len(expected)
    measurements.append(dict(id=c["id"],prepared=len(p),compressed=len(s),blocks=len(expected),workBound=work,minMs=min(samples),medianMs=statistics.median(samples),maxMs=max(samples),processMaxRssBeforeMinKiB=before_min,processMaxRssAfterMaxKiB=after_max))
first=baseline["cases"][0];p=input_bytes(first);s=bytes.fromhex(first["compressedHex"])
for prepared,stream,block,capacity,code in [(p,s,0,100,-1),(p,s,4,19,-10),(p,s[:-1],4,100,-4),(p,b"\0"+s[1:],4,100,-5),(p,s+b"\0",4,100,-6),(p[:1],s,4,100,-7),(b"\x09"+p[1:],s,4,100,-9),(p,bytes(4097),1,100,-3)]:
    rc,out,*_=invoke(prepared,stream,block,capacity)
    assert rc==code and out==bytes([42])*capacity
print(json.dumps(dict(runtime="Python ctypes compiled Blood native",version=sys.version.split()[0],cases=len(measurements),blocks=blocks,guards=8,repetitions=3,timingScope="ABI invocation only; observations not performance guarantee",rssScope="cumulative process maximum RSS before/after on Linux, not per-call allocator peak",measurements=measurements)))
