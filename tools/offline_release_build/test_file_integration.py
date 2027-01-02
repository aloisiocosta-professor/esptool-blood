"""Synthetic file integration tests; use controlled temporary directories only."""
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from builder import BuildError, LIMITS, OPTIONS, read_input

DATA={"README.md":b"offline", "LICENSE":b"license", "NOTICE":b"notice",
      "checksum.wasm":b"\0asm\1\0\0\0", "libchecksum.so":b"\x7fELF"}
COMMIT="a"*40
TREE="b"*40

class FileIntegration(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix="offline-checksum-ci-")
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.files={name:self.root/name for name in DATA}
        for name,path in self.files.items(): path.write_bytes(DATA[name])
    def cli(self,output):
        args=[sys.executable,"-B",str(Path(__file__).with_name("builder.py")),"--commit",COMMIT,"--tree",TREE,"--output",str(output)]
        for name,option in OPTIONS.items():
            args.extend([f"--{option}",str(self.files[name]),f"--{option}-sha256",hashlib.sha256(DATA[name]).hexdigest()])
        return subprocess.run(args,capture_output=True,text=True,check=False,timeout=15)
    def test_regular_file_and_exact_limit(self):
        self.assertEqual(read_input(self.files["README.md"],len(DATA["README.md"])),DATA["README.md"])
    def test_oversize(self):
        p=self.files["README.md"]
        p.write_bytes(b"x"*(LIMITS["README.md"]+1))
        with self.assertRaises(BuildError): read_input(p,LIMITS["README.md"])
    def test_empty(self):
        p=self.files["README.md"]
        p.write_bytes(b"")
        with self.assertRaises(BuildError): read_input(p,LIMITS["README.md"])
    def test_final_input_symlink(self):
        link=self.root/"link"
        link.symlink_to(self.files["README.md"])
        with self.assertRaises(OSError): read_input(link,LIMITS["README.md"])
    def test_input_directory(self):
        with self.assertRaises((BuildError,OSError)): read_input(self.root,LIMITS["README.md"])
    def test_cli_output(self):
        output=self.root/"candidate.zip"
        result=self.cli(output)
        self.assertEqual(result.returncode,0,result.stderr)
        receipt=json.loads(result.stdout)
        content=output.read_bytes()
        self.assertEqual(receipt["sha256"],hashlib.sha256(content).hexdigest())
        self.assertEqual(receipt["size"],len(content))
        self.assertEqual(receipt["commit"],COMMIT)
        self.assertEqual(receipt["tree"],TREE)
    def test_cli_existing_output_not_overwritten(self):
        output=self.root/"candidate.zip"
        output.write_bytes(b"existing")
        result=self.cli(output)
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertEqual(output.read_bytes(),b"existing")
    def test_cli_output_symlink_not_overwritten(self):
        target=self.root/"target"
        target.write_bytes(b"existing")
        link=self.root/"candidate.zip"
        link.symlink_to(target)
        result=self.cli(link)
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertTrue(link.is_symlink())
        self.assertEqual(target.read_bytes(),b"existing")
    def test_cli_incorrect_hash_no_output(self):
        self.files["README.md"].write_bytes(b"changed")
        output=self.root/"candidate.zip"
        result=self.cli(output)
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertFalse(output.exists())
    @unittest.skipUnless(os.environ.get("OFFLINE_RELEASE_VERIFIER"),"pinned verifier not supplied")
    def test_cli_package_against_exact_verifier(self):
        verifier=Path(os.environ["OFFLINE_RELEASE_VERIFIER"])
        spec=importlib.util.spec_from_file_location("pinned_verifier",verifier)
        module=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        output=self.root/"candidate.zip"
        result=self.cli(output)
        self.assertEqual(result.returncode,0,result.stderr)
        data=output.read_bytes()
        manifest=module.verify(io.BytesIO(data),hashlib.sha256(data).hexdigest(),COMMIT,TREE)
        self.assertEqual(manifest["schema"],1)
        self.assertEqual(len(manifest["files"]),5)
