import hashlib, io, json, stat, unittest, zipfile
from verifier import verify, VerificationError

FILES={"README.md":b"offline", "LICENSE":b"license", "NOTICE":b"notice", "checksum.wasm":b"\0asm\1\0\0\0", "libchecksum.so":b"\x7fELF"}
COMMIT="a"*40
TREE="b"*40

def package(change=None, extra=(), omit=(), mode=None, extra_field=b"", compression=zipfile.ZIP_STORED, zip_comment=b"", file_comment=b"", reverse=False):
    manifest={"schema":1,"commit":COMMIT,"tree":TREE,"files":[{"name":k,"size":len(v),"sha256":hashlib.sha256(v).hexdigest()} for k,v in FILES.items()]}
    if change: change(manifest)
    data=io.BytesIO()
    with zipfile.ZipFile(data,"w") as z:
        z.comment=zip_comment
        for name,value in sorted({**FILES,"manifest.json":json.dumps(manifest).encode()}.items(),reverse=reverse):
            if name in omit: continue
            info=zipfile.ZipInfo(name)
            info.create_system=3
            info.external_attr=((mode if mode and name=="checksum.wasm" else stat.S_IFREG|0o644)<<16)
            info.compress_type=compression
            if name=="README.md":
                info.extra=extra_field
                info.comment=file_comment
            z.writestr(info,value)
        for name,value in extra: z.writestr(name,value)
    return data.getvalue()

def check(data, digest=None, commit=COMMIT, tree=TREE):
    return verify(io.BytesIO(data), digest or hashlib.sha256(data).hexdigest(),commit,tree)

class Cases(unittest.TestCase):
    def test_good(self): self.assertEqual(check(package())["schema"],1)
    def test_invalid_hash(self):
        with self.assertRaises(VerificationError): check(package(),"0"*64)
    def test_wrong_commit(self):
        with self.assertRaises(VerificationError): check(package(),commit="0"*40)
    def test_wrong_tree(self):
        with self.assertRaises(VerificationError): check(package(),tree="0"*40)
    def test_extra(self):
        with self.assertRaises(VerificationError): check(package(extra=[("unused",b"x")]))
    def test_traversal(self):
        with self.assertRaises(VerificationError): check(package(extra=[("../README.md",b"x")]))
    def test_duplicate(self):
        with self.assertWarns(UserWarning):
            data=package(extra=[("README.md",b"x")])
        with self.assertRaises(VerificationError): check(data)
    def test_missing_license(self):
        with self.assertRaises(VerificationError): check(package(omit=("LICENSE",)))
    def test_missing_manifest(self):
        with self.assertRaises(VerificationError): check(package(omit=("manifest.json",)))
    def test_symlink(self):
        with self.assertRaises(VerificationError): check(package(mode=stat.S_IFLNK|0o777))
    def test_member_hash(self):
        with self.assertRaises(VerificationError): check(package(lambda m:m["files"][0].update(sha256="0"*64)))
    def test_member_size(self):
        with self.assertRaises(VerificationError): check(package(lambda m:m["files"][0].update(size=200)))
    def test_manifest_duplicate(self):
        with self.assertRaises(VerificationError): check(package(lambda m:m["files"].append(m["files"][0])))
    def test_manifest_extra(self):
        with self.assertRaises(VerificationError): check(package(lambda m:m.update(other=True)))
    def test_invalid_zip(self):
        with self.assertRaises(VerificationError): check(b"no zip")

    def test_invalid_input_identity(self):
        with self.assertRaises(VerificationError): check(package(),"bad")
    def test_cli(self):
        from unittest.mock import patch
        import contextlib, sys
        from verifier import main
        data=package()
        args=["verifier","unused.zip","--sha256",hashlib.sha256(data).hexdigest(),"--commit",COMMIT,"--tree",TREE]
        output=io.StringIO()
        with patch.object(sys,"argv",args), patch("builtins.open",return_value=io.BytesIO(data)), contextlib.redirect_stdout(output):
            self.assertEqual(main(),0)
        self.assertEqual(json.loads(output.getvalue())["status"],"PASS")

    def test_prefix(self):
        with self.assertRaises(VerificationError): check(b"hidden prefix"+package())
    def test_suffix(self):
        with self.assertRaises(VerificationError): check(package()+b"hidden suffix")
    def test_extra_field(self):
        with self.assertRaises(VerificationError): check(package(extra_field=b"\xaa\xbb\x01\x00x"))
    def test_zip_comment(self):
        with self.assertRaises(VerificationError): check(package(zip_comment=b"hidden"))
    def test_file_comment(self):
        with self.assertRaises(VerificationError): check(package(file_comment=b"hidden"))
    def test_local_header_mismatch(self):
        data=bytearray(package())
        data[10]=1  # local DOS time, not central directory
        with self.assertRaises(VerificationError): check(bytes(data))
    def test_deflate_rejected(self):
        with self.assertRaises(VerificationError): check(package(compression=zipfile.ZIP_DEFLATED))
    def test_malformed_deflate_normalized(self):
        data=bytearray(package(compression=zipfile.ZIP_DEFLATED))
        # Flip first compressed payload byte to reserved deflate block type.
        n=int.from_bytes(data[26:28],"little")
        x=int.from_bytes(data[28:30],"little")
        data[30+n+x]=0xff
        with self.assertRaises(VerificationError): check(bytes(data))

    def test_wrong_order(self):
        with self.assertRaises(VerificationError): check(package(reverse=True))
    def test_padding(self):
        data=package()
        end=data.rfind(b"PK\x05\x06")
        with self.assertRaises(VerificationError): check(data[:end]+b"padding"+data[end:])
    def test_noncanonical_mode(self):
        with self.assertRaises(VerificationError): check(package(mode=stat.S_IFREG|0o755))
