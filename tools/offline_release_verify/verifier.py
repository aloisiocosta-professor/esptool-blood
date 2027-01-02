"""Read-only offline release ZIP identity and member-integrity verifier.

The trusted digest, commit and tree must be obtained independently. This does
not authenticate a publisher or establish binary semantics, license compliance,
source reproducibility or execution safety. Nothing is extracted or executed.
"""
import argparse
import hashlib
import io
import json
import re
import stat
import sys
import zipfile

MAX_ARCHIVE = 64 * 1024 * 1024
LIMITS = {"README.md": 1024**2, "LICENSE": 1024**2, "NOTICE": 1024**2,
          "checksum.wasm": 32*1024**2, "libchecksum.so": 32*1024**2,
          "manifest.json": 64*1024}

class VerificationError(ValueError):
    pass

def require(ok, message):
    if not ok:
        raise VerificationError(message)

def is_hex(value, length):
    return isinstance(value, str) and re.fullmatch(f"[0-9a-f]{{{length}}}", value) is not None

def strict_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key")
        result[key] = value
    return result

def digest(data):
    return hashlib.sha256(data).hexdigest()

def verify(stream, expected_sha256, expected_commit, expected_tree):
    """Verify already-open binary stream; return validated manifest metadata."""
    require(is_hex(expected_sha256,64), "invalid trusted SHA256")
    require(is_hex(expected_commit,40) and is_hex(expected_tree,40), "invalid trusted git identity")
    archive = stream.read(MAX_ARCHIVE + 1)
    require(0 < len(archive) <= MAX_ARCHIVE, "archive size outside bounds")
    require(digest(archive) == expected_sha256, "archive digest mismatch")
    try:
        with zipfile.ZipFile(io.BytesIO(archive)) as z:
            infos = z.infolist()
            names = [i.filename for i in infos]
            require(len(names) == len(LIMITS) and set(names) == set(LIMITS),
                    "archive member allowlist mismatch or duplicate")
            require(sum(i.file_size for i in infos) <= MAX_ARCHIVE, "expanded size outside bounds")
            observed = {}
            members = {}
            for entry in infos:
                name = entry.filename
                require(entry.orig_filename == name, "ambiguous member name")
                require(not entry.is_dir() and entry.create_system == 3 and
                        stat.S_ISREG(entry.external_attr >> 16), "member is not regular Unix file")
                require(not entry.flag_bits & 1, "encrypted member")
                require(entry.compress_type == zipfile.ZIP_STORED,
                        "unsupported compression")
                require(0 < entry.file_size <= LIMITS[name], "member size outside bounds")
                with z.open(entry) as part:
                    data = part.read(LIMITS[name]+1)
                    require(len(data) == entry.file_size, "member size mismatch")
                    require(not part.read(1), "unexpected additional member bytes")
                members[name] = data
                observed[name] = (len(data), digest(data))
                if name == "manifest.json":
                    manifest = json.loads(data.decode("utf-8"), object_pairs_hook=strict_object)
            # Reconstruct a single canonical envelope from the admitted bytes.
            # This also rejects hidden prefix/suffix, padding, extras/comments,
            # differing local headers, alternate attributes/flags and ZIP64.
            canonical = io.BytesIO()
            with zipfile.ZipFile(canonical,"w",compression=zipfile.ZIP_STORED,allowZip64=False) as output:
                for name in sorted(members):
                    info = zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0))
                    info.create_system = 3
                    info.external_attr = (stat.S_IFREG|0o644)<<16
                    output.writestr(info,members[name])
            require(canonical.getbuffer() == archive, "noncanonical ZIP envelope")
            require(isinstance(manifest,dict) and set(manifest)=={"schema","commit","tree","files"},
                    "manifest schema mismatch")
            require(type(manifest["schema"]) is int and manifest["schema"]==1, "unsupported schema")
            require(manifest["commit"]==expected_commit and manifest["tree"]==expected_tree,
                    "manifest Git identity mismatch")
            files = manifest["files"]
            require(isinstance(files,list) and len(files)==len(LIMITS)-1, "manifest file count mismatch")
            seen = set()
            for row in files:
                require(isinstance(row,dict) and set(row)=={"name","size","sha256"}, "invalid member record")
                name = row["name"]
                require(isinstance(name,str) and name in LIMITS and name!="manifest.json" and name not in seen,
                        "manifest member allowlist mismatch or duplicate")
                seen.add(name)
                require(type(row["size"]) is int and is_hex(row["sha256"],64) and
                        (row["size"],row["sha256"])==observed[name], "manifest member identity mismatch")
            require(seen==set(LIMITS)-{"manifest.json"}, "manifest member coverage mismatch")
        return manifest
    except (zipfile.BadZipFile, UnicodeError, json.JSONDecodeError, RuntimeError, OSError, EOFError) as exc:
        raise VerificationError("malformed archive or manifest") from exc

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip")
    parser.add_argument("--sha256",required=True)
    parser.add_argument("--commit",required=True)
    parser.add_argument("--tree",required=True)
    args=parser.parse_args()
    try:
        with open(args.zip,"rb") as stream:
            result=verify(stream,args.sha256,args.commit,args.tree)
    except (VerificationError,OSError) as exc:
        print(f"FAIL: {exc}",file=sys.stderr)
        return 1
    print(json.dumps({"status":"PASS","manifest":result},sort_keys=True))
    return 0

if __name__=="__main__":
    sys.exit(main())
