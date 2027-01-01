# Experimental package candidate (PORT-005.2)

This is an isolated Actions candidate artifact, **not a GitHub Release, tag, Pages deployment, full esptool-js public API package or hardware-certified product**. It targets Linux x86-64 native ELF and WebAssembly; no Windows/macOS native distribution, installer, physical USB or production flash operation is claimed. See #5/#27/#28/#29.

- The builder requires a clean Git checkout and loads regular committed blobs at its exact HEAD. It reconstructs the original Git tree (including executable mode and Git ordering); private/untracked/ignored files and git metadata are not collected. It builds native and Wasm from that copied source in a fresh temporary directory, not existing developer binary output.
- The package ZIP stores every tracked source blob under `source/` (including LICENSE, NOTICE, third-party/BloodPort-LICENSE and evidence), `artifacts/libprotocol.so`, `artifacts/protocol.wasm`, and `manifest.json`. The manifest records candidate commit/tree, upstream SHA, each member size/mode/hash and original Git blob hash, actual tool versions and SHA-256, build commands, explicitly unsigned scope. Existing public source is scanned for common credential patterns and credential-like names; this heuristic is **not proof of zero secrets**, does not replace review, and license-presence checks are not a legal determination of every dependency/asset right. Do not publish any new firmware or unreviewed assets on that basis.
- A fixed set of bytes and identical metadata produce a deterministic uncompressed ZIP: sorted paths, fixed timestamps/modes, canonical JSON, no extras. The builder assembles twice in reversed input order and checks byte equality. This does **not** prove that independent compilations on different machines produce identical binaries, nor that a self-contained unsigned manifest authenticates a publisher.
- Verification checks an independently trusted ZIP SHA-256, commit and tree, canonical archive, strictly bounded sizes/count, member set, modes, hashes, Git-tree reconstruction, formats, required attribution and narrow secret heuristic. No extracted file is written until the whole package verifies; destination must be absent. Verification itself never runs packaged content.
- The CI consumer simulates a download by copying only the finished archive to a different temporary directory, verifying against the independently observed exact Git commit/tree and recorded digest, then unpacking into a new directory. It calls the packaged native checksum ABI and packaged actual WASM via the archived ESM host bridge for checksum, SLIP and packet encode. This local copy is not an actual network download. The dedicated workflow also has a downstream, separate-runner `actions/download-artifact` job: when it passes, it proves transfer of the Actions artifact and consumer smoke against the producer job's recorded hash and the consumer's independently checked-out commit/tree. Neither case is a browser/physical ESP32 test or complete API conformance.

## Run from a clean committed checkout on Linux x86-64

Requires the pinned Blood 0.0.30 compiler and matching LLVM setup, Python 3 and Node 24. The workflow pins the compiler archive and installs LLVM19; actual tool binaries and versions are recorded. Set `BLOOD_CC` and `BLOOD_WASM_LD` to the selected executables.

```bash
bash tools/package-ci.sh ../package-candidate
```

The output directory must not exist and must be outside the checkout. The produced `esptool-blood-experimental.zip` and `.sha256` are local candidates, and the external `package-manifest.json` is a convenient copy of the embedded manifest. Run a read-only verification with **trusted out-of-band** values, not blindly trusting a downloaded sidecar:

```bash
python3 -B tools/release_package.py verify ./esptool-blood-experimental.zip --sha256 EXPECTED_ZIP_SHA256 --commit EXPECTED_COMMIT_SHA --tree EXPECTED_TREE_SHA
```

Only execute `smoke` for an artifact whose source and digest are independently trusted; it actually loads native code and executes Wasm and JS. A checksum alone does not establish authenticity. CI artifacts are experimental scoped results tied to exact candidate SHA, never automatic Releases/Pages. Full distribution remains open: #27 API conformance, #28 package signing/reproducibility/release scope, #29 physical evidence and authorization. No merge bypass and no hardware access.
