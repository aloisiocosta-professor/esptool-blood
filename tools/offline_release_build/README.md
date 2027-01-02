# Offline release ZIP producer (experimental)
 
This Python 3 Linux component constructs a canonical ZIP from **five named regular-file inputs only** and six output members: README.md, LICENSE, NOTICE, checksum.wasm, libchecksum.so, manifest.json. The caller must supply separately trusted lowercase SHA-256 for each input, expected 40-hex git commit/tree. Producer neither discovers files nor executes/loads binaries. Refuses overwriting existing output. To avoid ambiguous interpretation, package path must be absent; a failed/interrupted write may leave a partial file and must never be treated as a PASS artifact.
 
Run synthetic tests: `python3 -B -m unittest discover -s tools/offline_release_build -v`.
 
Explicit interface (one line; placeholders must be supplied from independently trusted inputs):
 
```bash
python3 -B tools/offline_release_build/builder.py --commit COMMIT --tree TREE --output NEW_PATH.zip --readme README_PATH --readme-sha256 README_HASH --license LICENSE_PATH --license-sha256 LICENSE_HASH --notice NOTICE_PATH --notice-sha256 NOTICE_HASH --wasm WASM_PATH --wasm-sha256 WASM_HASH --native NATIVE_PATH --native-sha256 NATIVE_HASH
```
 
Output is canonical ZIP_STORED with lexicographic paths, Unix regular 0644, fixed 1980-01-01 timestamp and no ZIP64/comment/extra. Limits align scope verifier: 64 MiB archive and aggregate, 32 MiB per artifact, 1 MiB per document and 64 KiB manifest. Manifest schema 1 excludes its own digest, records exact input hashes and lengths. Source files are not included beyond three supplied document inputs; no source tree sweep. Producer hash output authenticates neither the caller nor the publisher, and is not independent provenance. Separately verify archived content/exports, licensing, source identity and publisher trust with independent evidence; real release assets require independent approval/verification.
 
## TDD receipt
 
Python 3.12.16, read-only environment, in-memory synthetic fixtures only. RED: 13/13 errors NotImplementedError, exit 1. GREEN: 15/15, including CLI output mocked, exclusive overwrite refusal mocked, exact canonical six-member ZIP content and deterministic reversed mappings. Cross-contract test ran exact reviewed verifier [5eaed27](https://github.com/aloisiocosta-professor/esptool-blood/blob/5eaed27e3c4827a0b1f06dcabb055a72cafe4110/tools/offline_release_verify/verifier.py) on synthetic package (not real binary). No filesystem writes, repository scans, artifact execution, device use, merge or release. Actual file-input/permissions integration and real producer asset CI remain pending.
 
```text
test_bad_commit (tests.Cases.test_bad_commit) ... ok
test_bad_tree (tests.Cases.test_bad_tree) ... ok
test_canonical (tests.Cases.test_canonical) ... ok
test_cli_in_memory (tests.Cases.test_cli_in_memory) ... ok
test_cli_refuses_existing_output (tests.Cases.test_cli_refuses_existing_output) ... ok
test_deterministic (tests.Cases.test_deterministic) ... ok
test_empty (tests.Cases.test_empty) ... ok
test_extra_source (tests.Cases.test_extra_source) ... ok
test_hash_extra (tests.Cases.test_hash_extra) ... ok
test_hash_mismatch (tests.Cases.test_hash_mismatch) ... ok
test_hash_missing (tests.Cases.test_hash_missing) ... ok
test_input_not_bytes (tests.Cases.test_input_not_bytes) ... ok
test_missing_source (tests.Cases.test_missing_source) ... ok
test_oversize (tests.Cases.test_oversize) ... ok
test_traversal (tests.Cases.test_traversal) ... ok

----------------------------------------------------------------------
Ran 15 tests in 0.005s

OK
Cross-contract verifier exact 5eaed27 synthetic PASS, bytes 1291 sha256 86d68a6b298f7e5759900c49d645d0e482875c6c9117cd57c591c5b4f8b92fc4

```

## Controlled-directory prerequisite

Use exclusively caller-selected trusted CI workspace/temporary directories for all regular inputs and the exclusive output. Linux O_NOFOLLOW rejects a final-component input symlink, while regular-file checks and nonblocking open guard against accidental nonregular inputs. This is not a confinement mechanism, does not validate symlinked parent directories, and must not be used to access arbitrary/untrusted paths. The caller owns directory trust, explicit path selection and input rights. Hosted CI tests use only newly created synthetic regular files and a final-component link within a controlled temporary directory, no arbitrary/system paths or real binaries.

Actual file integration: `python3 -B -m unittest discover -s tools/offline_release_build -v`. The dedicated workflow supplies the exact previously reviewed verifier from public immutable ref, checks its blob identity, and requires its integration test to run. Local environment was read-only, so these new filesystem tests were syntax checked but only hosted CI results establish execution evidence.
