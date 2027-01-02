"""Strict qualification of the generic offline checksum package, not a release."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import zipfile

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"tools/offline_release_build"))
sys.path.insert(0,str(ROOT/"tools/offline_release_verify"))
from builder import build
from verifier import verify, MAX_ARCHIVE

def digest(data):
    return hashlib.sha256(data).hexdigest()

def check_identity(receipt,commit,tree,sha,size):
    if (not isinstance(receipt,dict) or set(receipt)!={"commit","tree","sha256","size"}
            or type(receipt["size"]) is not int or receipt["size"]<=0
            or not all(isinstance(v,str) and re.fullmatch(f"[0-9a-f]{{{n}}}",v)
                       for v,n in ((commit,40),(tree,40),(sha,64)))
            or receipt!={"commit":commit,"tree":tree,"sha256":sha,"size":size}):
        raise ValueError("independent receipt identity mismatch")

def make_package(directory,commit,tree):
    paths={"README.md":Path(__file__).with_name("PACKAGE.md"),
           "NOTICE":Path(__file__).with_name("NOTICE"),
           "LICENSE":ROOT/"LICENSE",
           "checksum.wasm":directory/"checksum.wasm",
           "libchecksum.so":directory/"libchecksum.so"}
    inputs={name:path.read_bytes() for name,path in paths.items()}
    return build(inputs,{name:digest(value) for name,value in inputs.items()},commit,tree)

MAX_RECEIPT=4096

def parse_receipt(raw):
    if type(raw) is not bytes or not 0<len(raw)<=MAX_RECEIPT:
        raise ValueError("receipt size outside bounds")
    def distinct(pairs):
        result={}
        for key,value in pairs:
            if key in result:
                raise ValueError("duplicate receipt field")
            result[key]=value
        return result
    data=json.loads(raw.decode("utf-8"),object_pairs_hook=distinct)
    if not isinstance(data,dict):
        raise ValueError("receipt is not an object")
    return data

def consume(directory,receipt_path,archive_path,commit,tree,output):
    # Independently built canonical package defines the expected digest.
    expected=make_package(directory,commit,tree)
    with receipt_path.open("rb") as stream:
        receipt=parse_receipt(stream.read(MAX_RECEIPT+1))
    check_identity(receipt,commit,tree,digest(expected),len(expected))
    with archive_path.open("rb") as stream:
        actual=stream.read(MAX_ARCHIVE+1)
    if actual!=expected:
        raise ValueError("independent rebuild differs")
    verify(io.BytesIO(actual),digest(expected),commit,tree)
    output.mkdir()
    with zipfile.ZipFile(io.BytesIO(actual)) as z:
        for name in ("checksum.wasm","libchecksum.so"):
            with (output/name).open("xb") as f:
                f.write(z.read(name))
    print("PASS independent producer receipt and locally rebuilt canonical envelope; admitted binaries only")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode",choices=("produce","consume"))
    for name in ("directory","archive","receipt","output"):
        p.add_argument("--"+name,type=Path,required=name!="output")
    p.add_argument("--commit",required=True);p.add_argument("--tree",required=True)
    a=p.parse_args()
    if a.mode=="produce":
        data=make_package(a.directory,a.commit,a.tree)
        info={"commit":a.commit,"tree":a.tree,"sha256":digest(data),"size":len(data)}
        with a.archive.open("xb") as f: f.write(data)
        with a.receipt.open("x") as f: json.dump(info,f,sort_keys=True)
        print(json.dumps(info,sort_keys=True))
    else:
        consume(a.directory,a.receipt,a.archive,a.commit,a.tree,a.output)

if __name__=="__main__":
    main()
