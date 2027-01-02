#!/usr/bin/env python3
"""Build/verify an experimental Linux x86-64 + WASM candidate ZIP; no release."""
import argparse
import ctypes
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile

UPSTREAM = "a7d2f6ff48eafa1a51b13986d9ea4a975e565912"
REPOSITORY = "aloisiocosta-professor/esptool-blood"
MAX_MEMBER = 8 * 1024 * 1024
MAX_MANIFEST = 2 * 1024 * 1024
MAX_TOTAL = 64 * 1024 * 1024
MAX_ZIP = MAX_TOTAL + 4 * 1024 * 1024
MAX_ENTRIES = 4096
REQUIRED_SOURCE = {"LICENSE", "NOTICE", "README.md", "package.blood", "third-party/BloodPort-LICENSE"}
ARTIFACTS = {"protocol.wasm", "libprotocol.so"}
TOOL_NAMES = {"blood","clang","wasm_ld","node","python3"}
SCOPE = "experimental-linux-x86_64-wasm-fake-only"
BUILD_COMMANDS = [
    ["blood", "build", "--emit", "cdylib", "-o", "../artifacts/libprotocol.so"],
    ["blood", "build", "--target", "wasm32-unknown-unknown", "--emit", "cdylib", "-o", "../artifacts/protocol.wasm"],
]
# Narrow heuristic only: not a guarantee of secret absence or license compatibility.
SECRET = re.compile(rb"(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|Authorization\s*:\s*Bearer\s+[A-Za-z0-9._~+/-]{20,})")
PATH = re.compile(r"[A-Za-z0-9_.\-/]+\Z")
HEX40 = re.compile(r"[a-f0-9]{40}\Z")
HEX64 = re.compile(r"[a-f0-9]{64}\Z")

class PackageError(ValueError):
    """A fail-closed package contract violation."""


def require(condition, reason):
    if not condition:
        raise PackageError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git_hash(kind, data):
    return hashlib.sha1(kind.encode("ascii") + b" " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()


def exact_hex(value, pattern, what):
    require(isinstance(value,str) and pattern.fullmatch(value) is not None, "invalid " + what)


def safe_name(name):
    require(isinstance(name,str) and len(name)<=240 and PATH.fullmatch(name) is not None, "unsafe member path")
    parts=name.split("/")
    require(all(p not in ("",".","..") and p.casefold()!=".git" for p in parts), "unsafe member path")
    # Refuse common Windows reserved names and trailing dots so a later Windows
    # consumer cannot collapse aliases even though this package targets Linux.
    reserved={"con","prn","aux","nul",*[f"com{i}" for i in range(1,10)],*[f"lpt{i}" for i in range(1,10)]}
    require(all(not p.endswith(".") and p.split(".")[0].casefold() not in reserved for p in parts), "unsafe member path")
    return parts


def secret_guard(path, data):
    parts=safe_name(path)
    for part in parts:
        p=part.casefold()
        require(not (p==".env" or p.startswith(".env.") or p in {"credentials.json","id_rsa","id_ed25519"} or p.endswith((".pem",".pfx",".key",".p12"))), "credential-like source filename")
    require(SECRET.search(data) is None, "credential signature in member")


def source_tree(sources):
    """Reconstruct the exact SHA-1 Git tree for regular UTF-8/ASCII paths."""
    root={}
    for name,(mode,data) in sources.items():
        parts=safe_name(name)
        require(mode in (0o100644,0o100755), "unsupported Git source mode")
        cur=root
        for part in parts[:-1]:
            existing=cur.setdefault(part,{})
            require(isinstance(existing,dict),"file/directory conflict")
            cur=existing
        require(parts[-1] not in cur,"duplicate source path")
        cur[parts[-1]]=(mode,git_hash("blob",data))
    def tree(node):
        entries=[]
        for name,value in node.items():
            if isinstance(value,dict):
                mode=0o40000
                digest=tree(value)
                order=name.encode("ascii")+b"/"
            else:
                mode,digest=value
                order=name.encode("ascii")
            entries.append((order,format(mode,"o").encode("ascii")+b" "+name.encode("ascii")+b"\0"+bytes.fromhex(digest)))
        return git_hash("tree",b"".join(entry for _,entry in sorted(entries)))
    return tree(root)


def source_guard(sources):
    require(REQUIRED_SOURCE.issubset(sources), "missing source attribution or entrypoint")
    require(b"Apache License" in sources["LICENSE"][1] and b"Version 2.0" in sources["LICENSE"][1], "missing Apache 2.0 license text")
    require(b"esptool-js" in sources["NOTICE"][1], "missing upstream attribution")
    require(b"MIT License" in sources["third-party/BloodPort-LICENSE"][1], "missing BloodPort license text")
    for name,(mode,data) in sources.items():
        require(type(mode) is int and mode in (0o100644,0o100755), "unsupported source mode")
        require(isinstance(data,bytes) and len(data)<=MAX_MEMBER,"source member too large")
        secret_guard(name,data)


def artifact_guard(binaries):
    require(set(binaries)==ARTIFACTS, "artifact set mismatch")
    for data in binaries.values():
        require(isinstance(data,bytes) and len(data)<=MAX_MEMBER,"artifact too large")
    wasm=binaries["protocol.wasm"]
    require(wasm[:8]==b"\0asm\x01\0\0\0", "invalid WASM header")
    elf=binaries["libprotocol.so"]
    require(len(elf)>=64 and elf[:7]==b"\x7fELF\x02\x01\x01" and elf[16:20]==b"\x03\0\x3e\0", "expected little-endian ELF64 x86-64 shared object")
    for name,data in binaries.items():
        secret_guard(name,data)


def tools_guard(tools):
    require(isinstance(tools,dict) and set(tools)==TOOL_NAMES, "invalid tool manifest")
    for info in tools.values():
        require(isinstance(info,dict) and set(info)=={"version","sha256"}, "invalid tool entry")
        exact_hex(info["sha256"],HEX64,"tool hash")
        require(isinstance(info["version"],str) and 0<len(info["version"])<=300 and "\n" not in info["version"] and "\r" not in info["version"], "invalid tool version")
        require(SECRET.search(info["version"].encode("utf8")) is None,"credential signature in tool entry")


def checked_names(names):
    require(1<=len(names)<=MAX_ENTRIES,"invalid member count")
    lower=set()
    for n in names:
        safe_name(n)
        folded=n.casefold()
        require(folded not in lower,"duplicate/case-colliding member")
        lower.add(folded)
    for n in lower:
        parts=n.split("/")
        require(not any("/".join(parts[:i]) in lower for i in range(1,len(parts))), "file/directory conflict")


def manifest_bytes(manifest):
    return (json.dumps(manifest,sort_keys=True,separators=(",",":"),ensure_ascii=True)+"\n").encode("ascii")


def zip_bytes(files, modes):
    checked_names(list(files))
    require(sum(map(len,files.values()))<=MAX_TOTAL,"package exceeds size limit")
    buffer=io.BytesIO()
    with zipfile.ZipFile(buffer,"w",compression=zipfile.ZIP_STORED,allowZip64=False) as archive:
        for name in sorted(files):
            info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0))
            info.create_system=3
            info.external_attr=modes[name]<<16
            info.compress_type=zipfile.ZIP_STORED
            archive.writestr(info,files[name])
    result=buffer.getvalue()
    require(len(result)<=MAX_ZIP,"ZIP exceeds size limit")
    return result


def assemble(sources,binaries,commit,tree,tools):
    exact_hex(commit,HEX40,"commit")
    exact_hex(tree,HEX40,"tree")
    source_guard(sources)
    artifact_guard(binaries)
    tools_guard(tools)
    require(source_tree(sources)==tree,"source Git tree mismatch")
    files={f"source/{p}":data for p,(_,data) in sources.items()}
    files.update({f"artifacts/{p}":data for p,data in binaries.items()})
    modes={f"source/{p}":mode for p,(mode,_) in sources.items()}
    modes.update({f"artifacts/{p}":0o100644 for p in binaries})
    checked_names(["manifest.json",*files])
    entries=[]
    for name,data in sorted(files.items()):
        record={"path":name,"mode":format(modes[name],"o"),"size":len(data),"sha256":sha(data)}
        if name.startswith("source/"):
            record["git_blob"]=git_hash("blob",data)
        entries.append(record)
    manifest={"schema":1,"repository":REPOSITORY,"upstream":UPSTREAM,"commit":commit,"tree":tree,
              "scope":SCOPE,"signed":False,"build_commands":BUILD_COMMANDS,"tools":tools,"entries":entries}
    files["manifest.json"]=manifest_bytes(manifest)
    require(len(files["manifest.json"])<=MAX_MANIFEST,"manifest too large")
    modes["manifest.json"]=0o100644
    return zip_bytes(files,modes)


def no_duplicates(pairs):
    result={}
    for key,val in pairs:
        require(key not in result,"duplicate JSON key")
        result[key]=val
    return result


def preflight_zip_directory(data):
    """Bound actual central directory records before zipfile allocates ZipInfo."""
    require(len(data)>=22 and data[-22:-18]==b"PK\x05\x06","invalid ZIP end record")
    disk,central_disk,disk_count,total_count,central_size,central_offset,comment_size=struct.unpack("<4H2IH",data[-18:])
    require(disk==central_disk==comment_size==0 and disk_count==total_count and
            1<=total_count<=MAX_ENTRIES and central_offset+central_size==len(data)-22,
            "invalid ZIP central directory")
    # EOCD count alone is not a resource bound: Python's ZipFile walks the
    # entire advertised central_size. Validate each fixed header + variable
    # record length without constructing any ZipInfo or allocating payload.
    pos,end=central_offset,central_offset+central_size
    names=[]
    total=0
    while pos<end:
        require(len(names)<total_count and len(names)<MAX_ENTRIES,"too many actual central directory records")
        require(pos+46<=end,"truncated central directory header")
        signature,made,needed,flags,method,mtime,mdate,crc,compressed,size,nlen,xlen,clen,disk_number,internal,external,local_offset=struct.unpack_from("<4s6H3I5H2I",data,pos)
        require(signature==b"PK\x01\x02" and disk_number==0 and flags==0 and method==zipfile.ZIP_STORED and
                xlen==clen==0 and compressed==size and 1<=nlen<=240 and local_offset<central_offset,
                "unsupported central directory record")
        next_pos=pos+46+nlen+xlen+clen
        require(next_pos<=end,"truncated central directory name")
        try:
            name=data[pos+46:pos+46+nlen].decode("ascii")
        except UnicodeError as exc:
            raise PackageError("unsafe member path") from exc
        safe_name(name)
        limit=MAX_MANIFEST if name=="manifest.json" else MAX_MEMBER
        total+=size
        require(size<=limit and total<=MAX_TOTAL,"central directory exceeds size limit")
        names.append(name)
        pos=next_pos
    require(pos==end and len(names)==total_count,"central directory record count mismatch")
    checked_names(names)
    return total_count


def verify_archive(data, *, expected_sha256, expected_commit, expected_tree):
    """Read-only verification; trusted digest/commit/tree must be supplied externally."""
    exact_hex(expected_sha256,HEX64,"trusted ZIP hash")
    exact_hex(expected_commit,HEX40,"trusted commit")
    exact_hex(expected_tree,HEX40,"trusted tree")
    require(isinstance(data,bytes) and len(data)<=MAX_ZIP,"ZIP exceeds size limit")
    require(sha(data)==expected_sha256,"trusted ZIP hash mismatch")
    total_count=preflight_zip_directory(data)
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            infos=archive.infolist()
            require(len(infos)==total_count,"ZIP central member count mismatch")
            names=[i.filename for i in infos]
            checked_names(names)
            require("manifest.json" in names,"missing manifest")
            require(sum(i.file_size for i in infos)<=MAX_TOTAL,"package exceeds size limit")
            files={}
            modes={}
            for i in infos:
                mode=i.external_attr>>16
                require(not i.is_dir() and i.create_system==3 and mode in (0o100644,0o100755),"unsupported zip member/mode")
                require(i.compress_type==zipfile.ZIP_STORED and i.file_size==i.compress_size and not i.flag_bits&1,"unsupported ZIP encoding")
                limit=MAX_MANIFEST if i.filename=="manifest.json" else MAX_MEMBER
                require(0<=i.file_size<=limit,"ZIP member exceeds size limit")
                payload=archive.read(i)
                require(len(payload)==i.file_size,"ZIP member size mismatch")
                files[i.filename]=payload
                modes[i.filename]=mode
    except (zipfile.BadZipFile,RuntimeError,NotImplementedError,OSError,UnicodeError) as exc:
        raise PackageError("invalid ZIP") from exc
    try:
        manifest=json.loads(files["manifest.json"],object_pairs_hook=no_duplicates)
    except (ValueError,UnicodeError) as exc:
        raise PackageError("invalid manifest JSON") from exc
    expected_fields={"schema","repository","upstream","commit","tree","scope","signed","build_commands","tools","entries"}
    require(isinstance(manifest,dict) and set(manifest)==expected_fields,"manifest fields mismatch")
    require(type(manifest["schema"]) is int and manifest["schema"]==1 and manifest["signed"] is False,"invalid package schema/signature claim")
    require(manifest["repository"]==REPOSITORY and manifest["upstream"]==UPSTREAM and manifest["scope"]==SCOPE,"unexpected package scope")
    require(manifest["commit"]==expected_commit and manifest["tree"]==expected_tree,"trusted source identity mismatch")
    require(manifest["build_commands"]==BUILD_COMMANDS,"unexpected build commands")
    tools_guard(manifest["tools"])
    require(isinstance(manifest["entries"],list),"invalid manifest entries")
    names=[]
    sources={}
    binaries={}
    for e in manifest["entries"]:
        require(isinstance(e,dict) and isinstance(e.get("path"),str),"invalid entry")
        name=e["path"]
        names.append(name)
        require(name!="manifest.json" and name in files,"unknown manifest member")
        source=name.startswith("source/")
        artifact=name.startswith("artifacts/")
        require(source or artifact,"unexpected member prefix")
        require(set(e)==({"path","mode","size","sha256","git_blob"} if source else {"path","mode","size","sha256"}),"invalid entry fields")
        payload=files[name]
        require(type(e["size"]) is int and e["size"]==len(payload) and e["mode"]==format(modes[name],"o"),"member size/mode mismatch")
        exact_hex(e["sha256"],HEX64,"member hash")
        require(e["sha256"]==sha(payload),"member hash mismatch")
        if source:
            require(e["git_blob"]==git_hash("blob",payload),"source blob mismatch")
            sources[name[len("source/"):]]=(modes[name],payload)
        else:
            require(modes[name]==0o100644,"unexpected artifact mode")
            binaries[name[len("artifacts/"):]]=payload
    checked_names(["manifest.json",*names])
    require(names==sorted(names) and set(names)==set(files)-{"manifest.json"},"manifest member set/order mismatch")
    source_guard(sources)
    artifact_guard(binaries)
    require(source_tree(sources)==expected_tree,"reconstructed Git tree mismatch")
    require(modes["manifest.json"]==0o100644 and files["manifest.json"]==manifest_bytes(manifest),"noncanonical manifest")
    require(zip_bytes(files,modes)==data,"noncanonical ZIP")
    return manifest,files


def extract_verified(data,dest,**expected):
    dest=Path(dest)
    require(not dest.exists() and not dest.is_symlink(),"destination must not exist")
    manifest,files=verify_archive(data,**expected)
    parent=dest.parent.resolve(strict=True)
    dest=parent/dest.name
    require(not dest.exists() and not dest.is_symlink(),"destination must not exist")
    # New directory only, fully validated before writing anything.
    dest.mkdir(mode=0o700)
    try:
        modes={e["path"]:int(e["mode"],8) for e in manifest["entries"]}
        modes["manifest.json"]=0o100644
        for name,payload in files.items():
            path=dest/name
            path.parent.mkdir(parents=True,exist_ok=True)
            with path.open("xb") as f:
                f.write(payload)
            path.chmod(modes[name]&0o777)
    except Exception:
        # Only undo files in the newly created candidate directory; never alter an existing destination.
        shutil.rmtree(dest)
        raise
    return manifest


def git(repo,*args,binary=False):
    return subprocess.check_output(["git","-C",str(repo),*args],text=not binary)


def read_sources(repo):
    require(not git(repo,"status","--porcelain","--untracked-files=all").strip(),"candidate checkout not clean")
    commit=git(repo,"rev-parse","HEAD").strip()
    tree=git(repo,"rev-parse","HEAD^{tree}").strip()
    sources={}
    total=0
    entries=git(repo,"ls-tree","-r","-z","--full-tree",commit,binary=True).split(b"\0")
    for entry in entries:
        if not entry:
            continue
        meta,path=entry.split(b"\t",1)
        mode,kind,digest=meta.decode("ascii").split()
        require(kind=="blob" and mode in ("100644","100755"),"unsupported Git tree entry")
        name=path.decode("ascii")
        safe_name(name)
        size=int(git(repo,"cat-file","-s",digest).strip())
        total+=size
        require(size<=MAX_MEMBER and total<=MAX_TOTAL and len(sources)<MAX_ENTRIES,"committed source exceeds package limits")
        blob=git(repo,"cat-file","blob",digest,binary=True)
        require(len(blob)==size,"Git blob size mismatch")
        require(git_hash("blob",blob)==digest,"Git blob mismatch")
        sources[name]=(int(mode,8),blob)
    source_guard(sources)
    require(source_tree(sources)==tree,"Git tree reconstruction mismatch")
    return commit,tree,sources


def identify_tool(command,args):
    path=shutil.which(command)
    require(path is not None,"required build tool not found")
    version=subprocess.check_output([path,*args],text=True,stderr=subprocess.STDOUT,timeout=20).splitlines()[0]
    return {"version":version,"sha256":hashlib.file_digest(Path(path).resolve().open("rb"),"sha256").hexdigest()}


def build_package(repo,output):
    repo=Path(repo).resolve(strict=True)
    output=Path(output).resolve()
    require(not output.is_relative_to(repo),"output must be outside the source checkout")
    require(not output.exists(),"output directory must not exist")
    require(platform.system()=="Linux" and platform.machine()=="x86_64","candidate native target is Linux x86-64 only")
    commit,tree,sources=read_sources(repo)
    tools={
        "blood":identify_tool("blood",["--version"]),
        "clang":identify_tool(os.environ.get("BLOOD_CC","clang"),["--version"]),
        "wasm_ld":identify_tool(os.environ.get("BLOOD_WASM_LD","wasm-ld"),["--version"]),
        "node":identify_tool("node",["--version"]),
        "python3":identify_tool("python3",["--version"]),
    }
    require("0.0.30" in tools["blood"]["version"],"expected Blood 0.0.30")
    tools_guard(tools)
    with tempfile.TemporaryDirectory(prefix="esp-package-build-") as temp:
        root=Path(temp)
        source=root/"source"
        source.mkdir()
        (root/"artifacts").mkdir()
        for name,(mode,data) in sources.items():
            dest=source/name
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(data)
            dest.chmod(mode&0o777)
        # Build from Git blobs in a clean temporary source view, never reuse stale binaries.
        for argv in BUILD_COMMANDS:
            print("BUILD", " ".join(argv), flush=True)
            subprocess.run(argv,cwd=source,check=True,timeout=180)
        binaries={n:(root/"artifacts"/n).read_bytes() for n in ARTIFACTS}
    data=assemble(sources,binaries,commit,tree,tools)
    second=assemble(dict(reversed(list(sources.items()))),binaries,commit,tree,tools)
    require(data==second,"nonreproducible ZIP for fixed input bytes")
    expected={"expected_sha256":sha(data),"expected_commit":commit,"expected_tree":tree}
    manifest,_=verify_archive(data,**expected)
    require(not git(repo,"status","--porcelain","--untracked-files=all").strip() and git(repo,"rev-parse","HEAD").strip()==commit,"candidate changed during package build")
    output.mkdir(mode=0o700)
    archive=output/"esptool-blood-experimental.zip"
    archive.write_bytes(data)
    (output/"esptool-blood-experimental.zip.sha256").write_text(f"{sha(data)}  {archive.name}\n",encoding="ascii")
    (output/"package-manifest.json").write_bytes(manifest_bytes(manifest))
    # Sidecar is not a signature or independently trusted provenance.
    print(json.dumps({"commit":commit,"tree":tree,"zip_sha256":sha(data),"zip_bytes":len(data),"source_files":len(sources),
                      "artifacts":{n:sha(binaries[n]) for n in sorted(binaries)},"fixed_input_zip_reproducible":True,"signed":False},sort_keys=True))
    return expected


def read_archive(path):
    path=Path(path)
    require(path.is_file() and path.stat().st_size<=MAX_ZIP,"archive missing or too large")
    return path.read_bytes()


def smoke_consumer(data,**expected):
    """Run only artifacts built from an independently trusted source/ZIP identity."""
    require(platform.system()=="Linux" and platform.machine()=="x86_64","native smoke test requires Linux x86-64")
    with tempfile.TemporaryDirectory(prefix="esp-package-consumer-") as temp:
        dest=Path(temp)/"verified"
        extract_verified(data,dest,**expected)
        lib=ctypes.CDLL(str(dest/"artifacts/libprotocol.so"))
        checksum=lib.esp_checksum
        checksum.argtypes=[ctypes.POINTER(ctypes.c_uint8),ctypes.c_uint64,ctypes.c_int32]
        checksum.restype=ctypes.c_int32
        inp=(ctypes.c_uint8*2)(0xc0,0xdb)
        require(checksum(inp,2,0xef)==0xf4,"native checksum smoke mismatch")
        # Use the packaged JS host bridge, not the developer checkout; no device APIs.
        js="""
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadProtocol} from './source/web/protocol.mjs';
const core=await loadProtocol(await readFile('./artifacts/protocol.wasm'));
assert.equal(core.checksum(Uint8Array.of(192,219)),244);
assert.deepEqual([...core.slipEncode(Uint8Array.of(192,219))],[192,219,220,219,221,192]);
assert.deepEqual([...core.packetEncode(8,Uint8Array.of(1,2))],[0,8,2,0,0,0,0,0,1,2]);
console.log('PASS: packaged WASM/ESM consumer checksum, SLIP and packet smoke; no hardware');
"""
        result=subprocess.run(["node","--input-type=module","-e",js],cwd=dest,timeout=30,check=True,text=True,capture_output=True)
        print(result.stdout.rstrip())
        # Run the synthetic image test from the verified extracted source tree.
        # Both producer and Actions download-consumer invoke this same smoke action.
        image_result=subprocess.run(["node","./source/tools/package-image-smoke.mjs"],cwd=dest,timeout=30,check=True,text=True,capture_output=True)
        print(image_result.stdout.rstrip())
        print("PASS: packaged native ELF consumer checksum smoke; no hardware")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    subs=parser.add_subparsers(dest="command",required=True)
    build=subs.add_parser("build")
    build.add_argument("--repo",default=".")
    build.add_argument("--output",required=True)
    for action in ("verify","smoke"):
        sub=subs.add_parser(action)
        sub.add_argument("archive")
        sub.add_argument("--sha256",required=True)
        sub.add_argument("--commit",required=True)
        sub.add_argument("--tree",required=True)
    args=parser.parse_args()
    try:
        if args.command=="build":
            build_package(args.repo,args.output)
        else:
            data=read_archive(args.archive)
            expected={"expected_sha256":args.sha256,"expected_commit":args.commit,"expected_tree":args.tree}
            if args.command=="verify":
                manifest,files=verify_archive(data,**expected)
                print(f"PASS: ZIP integrity and reconstructed source Git tree; {len(files)} members, commit={manifest['commit']}; unsigned")
            else:
                smoke_consumer(data,**expected)
        return 0
    except (PackageError,OSError,subprocess.SubprocessError,UnicodeError) as exc:
        print(f"PACKAGE ERROR: {exc}",file=sys.stderr)
        return 1

if __name__=="__main__":
    sys.exit(main())
