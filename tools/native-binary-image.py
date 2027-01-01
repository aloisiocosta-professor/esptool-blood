"""Replay binary image and Base64 against exact native Blood FFI."""
import ctypes as c
import hashlib
import json
import struct
import sys
from pathlib import Path

root=Path(__file__).resolve().parents[1]
upstream=Path(sys.argv[1] if len(sys.argv)>1 else "../upstream").resolve()
d=json.loads((root/"evidence/port-004-binary/baseline.json").read_text())
lib=c.CDLL(str(root/"libprotocol.so"))
ptr=c.POINTER(c.c_uint8)
lib.esp_image_parse.argtypes=[ptr,c.c_uint64,c.c_uint8,ptr,c.c_uint64]
lib.esp_base64_decode.argtypes=[ptr,c.c_uint64,ptr,c.c_uint64]
lib.esp_image_parse.restype=lib.esp_base64_decode.restype=c.c_int32
names=["","InputLimit","UnknownFamily","BadMagic","TruncatedHeader","TruncatedExtendedHeader","InvalidDigestFlag","SegmentCount","TruncatedSegmentHeader","TruncatedSegment","SegmentAlignment","AddressOverflow","TruncatedChecksum","Checksum","TruncatedDigest","ShortOutput"]

def invoke(data,capacity,fn,extra=()):
    src=(c.c_uint8*max(1,len(data))).from_buffer_copy(data or b"\0")
    dst=(c.c_uint8*max(1,capacity))()
    c.memset(dst,0xa5,len(dst))
    rc=fn(src,len(data),*extra,dst,capacity)
    if rc<0:
        assert all(x==0xa5 for x in dst)
        return rc
    assert rc<=capacity and all(x==0xa5 for x in dst[rc:])
    return bytes(dst[:rc])

def parse(data,family,capacity=298):
    b=invoke(data,capacity,lib.esp_image_parse,(family,))
    if isinstance(b,int):
        return {"error":names[-b]}
    count=b[24]
    assert len(b)==26+17*count and count<=16
    segments=[]
    for k in range(count):
        p=26+17*k
        addr,off,start,length=struct.unpack_from("<IIII",b,p)
        assert start==off+8 and start+length<=len(data)
        segments.append(dict(address=addr,fileOffset=off,dataOffset=start,length=length,includeChecksum=b[p+16]==1,data=list(data[start:start+length])))
    return dict(family=b[0],version=b[1],flashMode=b[2],flashSizeFreq=b[3],entrypoint=struct.unpack_from("<I",b,4)[0],wpPin=b[8],drives=list(b[9:12]),chipId=b[12],minRev=b[13],minRevFull=struct.unpack_from("<H",b,14)[0],maxRevFull=struct.unpack_from("<H",b,16)[0],digestState=b[18],checksum=b[19],checksumEnd=struct.unpack_from("<I",b,20)[0],flags=b[25],segments=segments)

def decode(data,capacity=None):
    return invoke(data,len(data) if capacity is None else capacity,lib.esp_base64_decode)

for case in d["images"]:
    expected=case.get("candidate",case["original"])
    assert parse(bytes(case["input"]),case["family"])==({"error":expected["error"]} if "error" in expected else expected),case["id"]
for case in d["base64"]:
    result=decode(case["input"].encode())
    expected=case["original"]
    assert ({"error":"InvalidBase64" if result==-2 else result} if isinstance(result,int) else {"data":list(result)})==({"error":expected["error"]} if "error" in expected else expected),case["id"]
for stub in d["stubs"]:
    raw=(upstream/"node_modules/esp-flasher-stub/stubs"/stub["file"]).read_bytes()
    assert hashlib.sha256(raw).hexdigest()==stub["fileSha256"]
    result=decode(json.loads(raw)[stub["field"]].encode())
    assert len(result)==stub["decodedLength"] and hashlib.sha256(result).hexdigest()==stub["decodedSha256"]
assert parse(bytes(33554433),1)=={"error":"InputLimit"}
assert parse(bytes(d["images"][0]["input"]),d["images"][0]["family"],1)=={"error":"ShortOutput"}
assert decode(bytes(16777217),1)==-1
assert decode(b"YWJj",2)==-3
print(json.dumps(dict(runtime="native",images=len(d["images"]),imageParity=sum("candidate" not in x for x in d["images"]),imageDifferences=sum("candidate" in x for x in d["images"]),base64BrowserEntry=len(d["base64"]),base64NodeDifferences=sum(x["nodeDifference"] for x in d["base64"]),stubHashes=len(d["stubs"]),boundaryChecks=4,unexpected=0)))
