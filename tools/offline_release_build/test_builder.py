import hashlib, io, json, stat, unittest, zipfile
import unittest.mock
from builder import build, BuildError
NAMES={"README.md": b"readme", "LICENSE": b"license", "NOTICE": b"notice", "checksum.wasm": b"\0asm\1\0\0\0", "libchecksum.so": b"\x7fELF"}
HASHES={k:hashlib.sha256(v).hexdigest() for k,v in NAMES.items()}
COMMIT="a"*40
TREE="b"*40

class Cases(unittest.TestCase):
    def test_canonical(self):
        data=build(NAMES,HASHES,COMMIT,TREE)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertEqual(z.namelist(),sorted([*NAMES,"manifest.json"]))
            self.assertEqual(z.comment,b"")
            for info in z.infolist():
                self.assertEqual(info.compress_type,zipfile.ZIP_STORED)
                self.assertEqual(info.date_time,(1980,1,1,0,0,0))
                self.assertEqual(info.create_system,3)
                self.assertEqual(info.external_attr>>16,stat.S_IFREG|0o644)
                self.assertEqual(info.extra,b"")
                self.assertEqual(info.comment,b"")
                self.assertEqual(info.flag_bits,0)
            manifest=json.loads(z.read("manifest.json"))
            self.assertEqual(manifest,{"schema":1,"commit":COMMIT,"tree":TREE,"files":[{"name":k,"size":len(NAMES[k]),"sha256":HASHES[k]} for k in sorted(NAMES)]})
            for k,v in NAMES.items(): self.assertEqual(z.read(k),v)
    def test_deterministic(self):
        self.assertEqual(build(NAMES,HASHES,COMMIT,TREE),build(dict(reversed(list(NAMES.items()))),dict(reversed(list(HASHES.items()))),COMMIT,TREE))
    def test_missing_source(self):
        with self.assertRaises(BuildError): build({k:v for k,v in NAMES.items() if k!="NOTICE"},HASHES,COMMIT,TREE)
    def test_extra_source(self):
        with self.assertRaises(BuildError): build({**NAMES,"secret":b"x"},HASHES,COMMIT,TREE)
    def test_traversal(self):
        with self.assertRaises(BuildError): build({**NAMES,"../README.md":b"x"},HASHES,COMMIT,TREE)
    def test_hash_mismatch(self):
        with self.assertRaises(BuildError): build(NAMES,{**HASHES,"README.md":"0"*64},COMMIT,TREE)
    def test_hash_missing(self):
        with self.assertRaises(BuildError): build(NAMES,{},COMMIT,TREE)
    def test_hash_extra(self):
        with self.assertRaises(BuildError): build(NAMES,{**HASHES,"other":"0"*64},COMMIT,TREE)
    def test_bad_commit(self):
        with self.assertRaises(BuildError): build(NAMES,HASHES,"bad",TREE)
    def test_bad_tree(self):
        with self.assertRaises(BuildError): build(NAMES,HASHES,COMMIT,"bad")
    def test_empty(self):
        with self.assertRaises(BuildError): build({**NAMES,"LICENSE":b""},{**HASHES,"LICENSE":hashlib.sha256(b"").hexdigest()},COMMIT,TREE)
    def test_oversize(self):
        data=b"x"*(1024**2+1)
        with self.assertRaises(BuildError): build({**NAMES,"README.md":data},{**HASHES,"README.md":hashlib.sha256(data).hexdigest()},COMMIT,TREE)
    def test_input_not_bytes(self):
        with self.assertRaises(BuildError): build({**NAMES,"README.md":"not bytes"},HASHES,COMMIT,TREE)

    def test_cli_in_memory(self):
        from unittest.mock import patch
        import contextlib, sys
        from builder import main, OPTIONS
        args=["builder","--commit",COMMIT,"--tree",TREE,"--output","out.zip"]
        for k,option in OPTIONS.items():
            args.extend([f"--{option}",k,f"--{option}-sha256",HASHES[k]])
        output=io.StringIO()
        captured=io.BytesIO()
        # Keep bytes accessible after mocked context closes.
        captured.close=lambda:None
        with patch.object(sys,"argv",args), patch("builder.read_input",side_effect=lambda path,limit:NAMES[path]), patch("builtins.open",return_value=captured) as writer, contextlib.redirect_stdout(output):
            self.assertEqual(main(),0)
            writer.assert_called_once_with("out.zip","xb")
        archive=captured.getvalue()
        self.assertEqual(json.loads(output.getvalue())["sha256"],hashlib.sha256(archive).hexdigest())
        self.assertEqual(archive,build(NAMES,HASHES,COMMIT,TREE))
    def test_cli_refuses_existing_output(self):
        from unittest.mock import patch
        import contextlib, sys
        from builder import main, OPTIONS
        args=["builder","--commit",COMMIT,"--tree",TREE,"--output","out.zip"]
        for k,option in OPTIONS.items():
            args.extend([f"--{option}",k,f"--{option}-sha256",HASHES[k]])
        with patch.object(sys,"argv",args), patch("builder.read_input",side_effect=lambda path,limit:NAMES[path]), patch("builtins.open",side_effect=FileExistsError) as writer, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(main(),1)
            writer.assert_called_once_with("out.zip","xb")
