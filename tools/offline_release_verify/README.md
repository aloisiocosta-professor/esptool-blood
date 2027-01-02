# Offline release ZIP verifier

Read-only standard-library Python verifier, scope limited to six flat regular Unix file members: README.md, LICENSE, NOTICE, manifest.json, checksum.wasm, libchecksum.so. Strict manifest schema 1 requires independently trusted archive SHA-256, exact commit and tree, and each nonmanifest member's size and SHA-256. The archive limit is 64 MiB for compressed and summed expanded bytes; checksum artifacts at most 32 MiB each, docs 1 MiB each, manifest 64 KiB. Empty files, symlinks, other nonregular entries, directories, duplicate or nonallowlisted names and mismatched identities are rejected. No extraction or execution.

Manifest shape: {"schema":1,"commit":"<40 lowercase hex>","tree":"<40 lowercase hex>","files":[{"name":"README.md","size":123,"sha256":"<64 lowercase hex>"}, ...]}; records for all five nonmanifest members exactly once. ZIP entries must encode a Unix regular file mode. Use store or deflate. Run tests with `python3 -B -m unittest discover -s tools/offline_release_verify -v`. Verify a trusted candidate with `python3 -B tools/offline_release_verify/verifier.py candidate.zip --sha256 EXPECTED --commit EXPECTED --tree EXPECTED`.

Limits: hashes do not certify publisher authenticity, artifact contents/exports, actual checksum behavior, legal rights, signatures or reproducible compilation. Only run tests with synthetic artifacts; actual package composition and separately trusted provenance require independent verification. The tests mock file open for the CLI entry point. No device, hardware, firmware, USB, SPI, ROM, flash or stub use. No full API compatibility claim.

## Test receipt

Python 3.12.16. Read-only workspace; test modules executed from strings in memory using standard unittest loader. RED: first 15 tests raised NotImplementedError against deliberately unimplemented verifier (exit 1), before implementation. GREEN: all 17 tests pass (exit 0), including CLI argument/JSON output using in-memory archive. No file extraction or write. Real signed/release assets not available and not tested. CI and independent exact-commit review still required.

```text
test_cli (tests.Cases.test_cli) ... ok
test_duplicate (tests.Cases.test_duplicate) ... ok
test_extra (tests.Cases.test_extra) ... ok
test_good (tests.Cases.test_good) ... ok
test_invalid_hash (tests.Cases.test_invalid_hash) ... ok
test_invalid_input_identity (tests.Cases.test_invalid_input_identity) ... ok
test_invalid_zip (tests.Cases.test_invalid_zip) ... ok
test_manifest_duplicate (tests.Cases.test_manifest_duplicate) ... ok
test_manifest_extra (tests.Cases.test_manifest_extra) ... ok
test_member_hash (tests.Cases.test_member_hash) ... ok
test_member_size (tests.Cases.test_member_size) ... ok
test_missing_license (tests.Cases.test_missing_license) ... ok
test_missing_manifest (tests.Cases.test_missing_manifest) ... ok
test_symlink (tests.Cases.test_symlink) ... ok
test_traversal (tests.Cases.test_traversal) ... ok
test_wrong_commit (tests.Cases.test_wrong_commit) ... ok
test_wrong_tree (tests.Cases.test_wrong_tree) ... ok

----------------------------------------------------------------------
Ran 17 tests in 0.058s

OK
```
