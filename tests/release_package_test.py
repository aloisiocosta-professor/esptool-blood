"""Small synthetic fixtures, no real device, no execution of crafted archives."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import struct
from unittest.mock import patch
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("release_package", Path(__file__).resolve().parents[1] / "tools/release_package.py")
rp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rp)

COMMIT = "a" * 40
WASM = b"\0asm\x01\0\0\0"
# Valid ELF64 little-endian header prefix for ET_DYN / x86-64; fixture not executable.
ELF = b"\x7fELF\x02\x01\x01" + bytes(9) + b"\x03\0\x3e\0" + bytes(44)
SOURCES = {
    "LICENSE": (0o100644, b"Apache License\nVersion 2.0\n"),
    "NOTICE": (0o100644, b"esptool-js; BloodPort\n"),
    "README.md": (0o100644, b"# experimental\n"),
    "package.blood": (0o100644, b"Package {}\n"),
    "third-party/BloodPort-LICENSE": (0o100644, b"MIT License\n"),
    ".github/workflows/ci.yml": (0o100644, b"name: test\n"),
    "tools/example.sh": (0o100755, b"#!/bin/sh\nexit 0\n"),
}
BINARIES = {"protocol.wasm": WASM, "libprotocol.so": ELF}
TOOLS = {n: {"version": "fixture", "sha256": "b"*64} for n in ("blood","clang","wasm_ld","node","python3")}
TREE = rp.source_tree(SOURCES)

def build(sources=SOURCES, binaries=BINARIES, tree=TREE):
    return rp.assemble(sources, binaries, COMMIT, tree, TOOLS)

def mutate(data, path=None, replacement=None, *, extra=None, drop=None, duplicate=None):
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as inp, zipfile.ZipFile(out, "w") as dst:
        for item in inp.infolist():
            if item.filename == drop:
                continue
            payload = inp.read(item)
            if item.filename == path:
                payload = replacement
            dst.writestr(item, payload)
        if extra is not None:
            dst.writestr(*extra)
        if duplicate is not None:
            dst.writestr(duplicate, b"duplicate")
    return out.getvalue()

def verify(data, *, commit=COMMIT, tree=TREE, digest=None):
    return rp.verify_archive(data, expected_sha256=digest or hashlib.sha256(data).hexdigest(), expected_commit=commit, expected_tree=tree)

class PackageTests(unittest.TestCase):
    def test_reproducible_container_and_exact_source(self):
        a = build()
        b = build(dict(reversed(list(SOURCES.items()))))
        self.assertEqual(a, b)
        manifest, files = verify(a)
        self.assertEqual(manifest["commit"], COMMIT)
        self.assertEqual(manifest["tree"], TREE)
        self.assertEqual(files["source/tools/example.sh"], SOURCES["tools/example.sh"][1])
        self.assertEqual(files["artifacts/protocol.wasm"], WASM)
        self.assertFalse(manifest["signed"])

    def test_source_tree_matches_git_sort_and_modes(self):
        import subprocess
        with tempfile.TemporaryDirectory() as root:
            p = Path(root)
            subprocess.run(["git","init","-q",root], check=True)
            for name,(mode,data) in SOURCES.items():
                f = p/name
                f.parent.mkdir(parents=True,exist_ok=True)
                f.write_bytes(data)
                f.chmod(mode & 0o777)
            subprocess.run(["git","-C",root,"add","-f","."],check=True)
            expected = subprocess.check_output(["git","-C",root,"write-tree"],text=True).strip()
            self.assertEqual(TREE, expected)

    def test_wrong_trusted_hash_commit_tree(self):
        data=build()
        for kw in ({"digest":"0"*64},{"commit":"c"*40},{"tree":"d"*40}):
            with self.subTest(kw=kw), self.assertRaises(rp.PackageError):
                verify(data,**kw)

    def test_modified_member_even_with_new_outer_hash(self):
        with self.assertRaises(rp.PackageError):
            verify(mutate(build(), "source/README.md", b"modified"))

    def test_missing_or_extra_member(self):
        for dat in [mutate(build(),drop="source/NOTICE"),mutate(build(),extra=("extra",b"x"))]:
            with self.assertRaises(rp.PackageError):
                verify(dat)

    def test_path_traversal_and_duplicate(self):
        for dat in [mutate(build(),extra=("../outside",b"x")),
                    mutate(build(),extra=("source/../escape",b"x")),
                    mutate(build(),extra=("source\\escape",b"x")),
                    mutate(build(),duplicate="source/README.md")]:
            with self.assertRaises(rp.PackageError):
                verify(dat)

    def test_zip_symlink_and_compression_rejected(self):
        for mode, compression in [(0o120777,zipfile.ZIP_STORED),(0o100644,zipfile.ZIP_DEFLATED)]:
            item=zipfile.ZipInfo("extra")
            item.create_system=3
            item.external_attr=mode<<16
            item.compress_type=compression
            with self.assertRaises(rp.PackageError):
                verify(mutate(build(),extra=(item,b"a")))

    def test_license_absence_and_credential_detection(self):
        for src in [
            {k:v for k,v in SOURCES.items() if k!="NOTICE"},
            {**SOURCES, ".env": (0o100644,b"placeholder")},
            {**SOURCES,"docs/example.txt": (0o100644,("gh"+"p_"+"Z"*32).encode())},
            {**SOURCES,"README.MD": (0o100644,b"case collision")},
        ]:
            with self.subTest(paths=set(src)-set(SOURCES)), self.assertRaises(rp.PackageError):
                build(src,tree=rp.source_tree(src))

    def test_reject_false_artifact_format_and_tree(self):
        for kwargs in [
            {"binaries":{**BINARIES,"protocol.wasm":b"not wasm"}},
            {"binaries":{**BINARIES,"libprotocol.so":b"not elf"}},
            {"binaries":{**BINARIES,"private.bin":b"x"}},
            {"tree":"f"*40},
        ]:
            with self.subTest(kw=kwargs.keys()), self.assertRaises(rp.PackageError):
                build(**kwargs)

    def test_recomputed_hashes_cannot_change_pinned_source_tree(self):
        manifest, files=verify(build())
        files["source/README.md"]=b"forged"
        entry=next(e for e in manifest["entries"] if e["path"]=="source/README.md")
        entry.update(size=6,sha256=rp.sha(b"forged"),git_blob=rp.git_hash("blob",b"forged"))
        files["manifest.json"]=rp.manifest_bytes(manifest)
        modes={e["path"]:int(e["mode"],8) for e in manifest["entries"]}
        modes["manifest.json"]=0o100644
        with self.assertRaisesRegex(rp.PackageError,"reconstructed Git tree"):
            verify(rp.zip_bytes(files,modes))

    def test_zip_eocd_bounds_and_trailing_bytes(self):
        data=build()
        for bad in [data+b"trailing", data[:-12], data[:-14]+b"\xff\xff"+data[-12:]]:
            with self.assertRaises(rp.PackageError):
                verify(bad)

    def test_actual_central_records_bounded_before_zipfile_construction(self):
        data=build()
        _,_,_,_,central_size,offset,_=struct.unpack("<4H2IH",data[-18:])
        directory=data[offset:offset+central_size]
        name_len,extra_len,comment_len=struct.unpack_from("<3H",directory,28)
        first=directory[:46+name_len+extra_len+comment_len]
        # Matching externally supplied digest and small declared count; actual
        # central records exceed MAX_ENTRIES, so parsing cannot rely on EOCD.
        oversized=first*(rp.MAX_ENTRIES+1)
        bad=data[:offset]+oversized+b"PK\x05\x06"+struct.pack("<4H2IH",0,0,1,1,len(oversized),offset,0)
        with patch.object(rp.zipfile,"ZipFile",side_effect=AssertionError("unbounded parser invoked")) as parser:
            with self.assertRaises(rp.PackageError):
                verify(bad)
            parser.assert_not_called()

    def test_truncated_actual_central_record_rejected_before_zipfile(self):
        data=build()
        _,_,_,_,_,offset,_=struct.unpack("<4H2IH",data[-18:])
        header=bytearray(data[offset:offset+46])
        struct.pack_into("<H",header,28,100)  # no name bytes actually supplied
        bad=data[:offset]+bytes(header)+b"PK\x05\x06"+struct.pack("<4H2IH",0,0,1,1,46,offset,0)
        with patch.object(rp.zipfile,"ZipFile",side_effect=AssertionError("parser invoked")) as parser:
            with self.assertRaises(rp.PackageError):
                verify(bad)
            parser.assert_not_called()

    def test_duplicate_manifest_key_and_missing_manifest(self):
        for dat in [
            mutate(build(), "manifest.json", b'{"schema":1,"schema":1}'),
            mutate(build(), drop="manifest.json"),
        ]:
            with self.assertRaises(rp.PackageError):
                verify(dat)

    def test_smoke_runs_extracted_image_adapter(self):
        from types import SimpleNamespace
        with patch.object(rp,"extract_verified") as extract, patch.object(rp.ctypes,"CDLL") as lib, patch.object(rp.subprocess,"run") as run:
            lib.return_value.esp_checksum.return_value=0xf4
            run.return_value=SimpleNamespace(stdout="PASS\n")
            rp.smoke_consumer(b"fixture",expected_sha256="0"*64,expected_commit=COMMIT,expected_tree=TREE)
            extract.assert_called_once()
            calls=run.call_args_list
            self.assertEqual(len(calls),2)
            self.assertEqual(calls[1].args[0],["node","./source/tools/package-image-smoke.mjs"])
            self.assertEqual(calls[1].kwargs["cwd"],extract.call_args.args[1])
            self.assertTrue(calls[1].kwargs["check"])

    def test_consumer_rejects_existing_destination(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)
            with self.assertRaises(rp.PackageError):
                rp.extract_verified(build(), p, expected_sha256=hashlib.sha256(build()).hexdigest(),
                                    expected_commit=COMMIT, expected_tree=TREE)
            self.assertEqual(list(p.iterdir()),[])

    def test_consumer_extracts_only_verified_entries(self):
        with tempfile.TemporaryDirectory() as root:
            destination=Path(root)/"verified"
            data=build()
            rp.extract_verified(data,destination,expected_sha256=hashlib.sha256(data).hexdigest(),
                                expected_commit=COMMIT,expected_tree=TREE)
            self.assertEqual((destination/"source/NOTICE").read_bytes(),SOURCES["NOTICE"][1])
            self.assertEqual((destination/"source/tools/example.sh").stat().st_mode & 0o777,0o755)
            self.assertTrue((destination/"manifest.json").is_file())

if __name__=="__main__":
    unittest.main()
