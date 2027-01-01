# SPI read-only mock milestone: GREEN evidence

This is a WIP implementation against develop f18cf6e41e27308874c3c2da6c21774d24cd52d5, not integrated or a hardware-capable release. RED remote commit d71a637f41863cf6404ac730c15ab0149e8adf64 tree bbaeb8afb07d19b252f6972baf2ac9265ad653c6 was preserved before production implementation. See SPEC.md.

## Reproduce

Use the pinned compiler Blood 0.0.30, Clang/LLD 19.1.7, Node 24.24.0, and built upstream esptool-js 0.8.3 exact a7d2f6ff48eafa1a51b13986d9ea4a975e565912. Set BLOOD_CC/BLOOD_WASM_LD as needed. From repository root, one command:

`bash tools/spi-read-verify.sh /path/to/exact/upstream`

That script checks both original files and generated test bytes exactly, then runs native, UBSan, VM, and test-only WASM. It creates a fresh temporary package with the **existing** production FFI and two extra test exports; the repository package.blood and production FFI are unchanged. The harness file is named .blood.fixture because the Blood compiler discovers .blood files anywhere in a package, even tools/. Initial fixture/compiler refusals retained, including the attempt to capture output on VM; successful VM command omits --show-output.

## Final candidate observations (2027-01-01 19:30 BRT)

- Final verification exit 0 (final-verify.log); check/lint clean; 102/102 scoped native tests; 605/605 full native and 605/605 full UBSan; 18/18 interpreted pure VM.
- Actual original 25 existing SPI + 45 additional all-family SFDP traces reproduced; exact ordered mock register calls including old USR/USR2 restoration on success, ten-poll failure, bounds and 13 fail-at-event cases. All observed register values compared as u32 bit patterns. 16 deliberate zero-address write additions (original omitted write when address=0), no other unexpected differences.
- Exact size mapping compared against all 256 actual original ID codes, now composed as native Blood detect_flash_size over mocked read_flash_id. Unknown size is None, not inferred from family.
- Actual compiled harness WASM: 70 original cases, 256 additional seeded SFDP comparisons against live pinned JS (seed 0x65022401), 256 size cases; 324 short plan, 23 short size and 6 malformed input unchanged-output canaries. Matched plan digest c28f54fbcedc5011bf62e4324d852dc1277c5b4b055a30810b58bf800a465d69; harness SHA256 a2ca3fc751edf757ade1bc17c5ed5beb6217f8409be00edb94820c0b191010ac.
- ASan local attempted after GREEN, all 102 refused by fatal LeakSanitizer under ptrace (process exit1; framework reports failed; retained asan-scoped.log). This is environment limitation, not sanitizer PASS; hosted ASan required on integration. No physical hardware, flash/register device access, FFI export change, CI workflow or release performed.

## Remaining constraints

The supplied effect is a mocked register interface only; an eventual native/browser host must own the exclusive current epoch, retire on BusyTimeout or RecoveryRequired, avoid retry and prohibit unapproved operations. Successful restoration covers USR/USR2 only per upstream, not complete peripheral state. Public API compatibility, manufacturer/device logging, arbitrary SPI commands, transport register-write implementation, host recovery, SPI flash bulk reads/status/ACK and MD5 orchestration are not implemented by this milestone. Never treat size-code mapping as proof of a chip's physical flash capacity. Issue #24 remains open.

See manifest.json for exact input and output SHA-256 hashes, observed compiler binaries/versions and stage outcomes. The source is saved in an isolated WIP branch, no PR or hosted gate has been run on this branch.
