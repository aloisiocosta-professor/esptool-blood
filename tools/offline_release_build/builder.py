"""Build a strictly scoped offline checksum ZIP from five explicit inputs.

Never discovers files, extracts archives, or executes binaries. The caller must
supply trusted input hashes and exact Git identity independently.
"""
import argparse
import hashlib
import io
import json
import os
import re
import stat
import sys
import zipfile

MAX_ARCHIVE=64*1024**2
LIMITS={"README.md":1024**2,"LICENSE":1024**2,"NOTICE":1024**2,
        "checksum.wasm":32*1024**2,"libchecksum.so":32*1024**2}
OPTIONS={"README.md":"readme","LICENSE":"license","NOTICE":"notice",
         "checksum.wasm":"wasm","libchecksum.so":"native"}

class BuildError(ValueError):
    pass

def require(ok,msg):
    if not ok: raise BuildError(msg)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def is_hex(value,length):
    return isinstance(value,str) and re.fullmatch(f"[0-9a-f]{{{length}}}",value) is not None

def build(inputs, expected_hashes, commit, tree):
    """Build bytes only; inputs are the five explicitly selected immutable bytes."""
    require(is_hex(commit,40) and is_hex(tree,40),"invalid Git identity")
    require(set(inputs)==set(expected_hashes)==set(LIMITS),"input or hash allowlist mismatch")
    members={}
    manifest={"schema":1,"commit":commit,"tree":tree,"files":[]}
    for name in sorted(LIMITS):
        data=inputs[name]
        wanted=expected_hashes[name]
        require(type(data) is bytes and 0<len(data)<=LIMITS[name],"invalid input size or type")
        require(is_hex(wanted,64) and digest(data)==wanted,"trusted input digest mismatch")
        members[name]=data
        manifest["files"].append({"name":name,"size":len(data),"sha256":wanted})
    members["manifest.json"]=json.dumps(manifest,sort_keys=True,separators=(",",":"),ensure_ascii=True).encode("ascii")
    require(len(members["manifest.json"])<=64*1024,"manifest too large")
    require(sum(map(len,members.values()))<=MAX_ARCHIVE,"aggregate size outside bounds")
    archive=io.BytesIO()
    with zipfile.ZipFile(archive,"w",compression=zipfile.ZIP_STORED,allowZip64=False) as output:
        for name in sorted(members):
            info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0))
            info.create_system=3
            info.external_attr=(stat.S_IFREG|0o644)<<16
            output.writestr(info,members[name])
    result=archive.getvalue()
    require(len(result)<=MAX_ARCHIVE,"archive size outside bounds")
    return result

def read_input(path,limit):
    # Linux: no final-component symlink and avoid blocking on FIFO/device paths.
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as stream:
        require(stat.S_ISREG(os.fstat(stream.fileno()).st_mode),"input is not a regular file")
        data=stream.read(limit+1)
    require(0<len(data)<=limit,"input size outside bounds")
    return data

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit",required=True)
    parser.add_argument("--tree",required=True)
    parser.add_argument("--output",required=True)
    for option in OPTIONS.values():
        parser.add_argument(f"--{option}",required=True)
        parser.add_argument(f"--{option}-sha256",required=True)
    args=parser.parse_args()
    try:
        paths={name:getattr(args,option) for name,option in OPTIONS.items()}
        hashes={name:getattr(args,option+"_sha256") for name,option in OPTIONS.items()}
        require(is_hex(args.commit,40) and is_hex(args.tree,40) and all(is_hex(v,64) for v in hashes.values()),"invalid expected identity")
        package=build({k:read_input(paths[k],LIMITS[k]) for k in LIMITS},hashes,args.commit,args.tree)
        # Never overwrite an existing path.
        with open(args.output,"xb") as stream:
            require(stream.write(package)==len(package),"short archive write")
    except (BuildError,OSError) as exc:
        print(f"FAIL: {exc}",file=sys.stderr)
        return 1
    print(json.dumps({"status":"PASS","size":len(package),"sha256":digest(package),"commit":args.commit,"tree":args.tree},sort_keys=True))
    return 0

if __name__=="__main__":
    sys.exit(main())
