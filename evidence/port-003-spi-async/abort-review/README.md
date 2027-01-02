# Issue #24 — AbortSignal and immediate effect epoch boundary (isolated WIP)

Parent SHA: 836266769b3baa1d57413ecb6752f98ada7dc0cd.
Upstream: espressif/esptool-js a7d2f6ff48eafa1a51b13986d9ea4a975e565912.
Independent review observed the two abort boundary failures against actual
compiled Blood. These are mock provider effects, not physical register access.

## RED then minimal correction

Added both reviewer regressions BEFORE modifying the adapter. With the old
adapter and real compiled WASM, an already-aborted signal with an own
`aborted` getter returning false produced 13 fake register effects and seven
writes, returned success, and did not retire. An own getter which bumped epoch
at verification 5 emitted one stale fake write at 1610620968 after epoch 2,
before retiring. Both results and the nonzero exit are preserved in red.log.

The isolated Node harness now reads cancellation through the captured
AbortSignal.prototype.aborted intrinsic, under the invocation latch. Ordinary
own aborted getter is never invoked. Accept only an omitted signal or a direct
native-prototype receiver, rejecting proxy wrappers (Node util.types.isProxy)
and invalid receivers before effects. Node's native getter uses symbol-backed
state: refuse accessor replacement of those own data descriptors before the
intrinsic, including after an awaited read. Invalid receiver during an already
issued effect sequence retires the session. The verify step reads cancellation
before checking generation, and checks again immediately before invoking the
captured provider method, after property lookup and argument acquisition. The
existing post-await fence and exclusive invocation latch remain.

This is an isolated Node mock harness, not a browser production ABI, a proof of
signal issuer identity or a security boundary against arbitrary mutation of
Node implementation-internal symbol DATA or built-ins. The provider itself
must honor the authorized epoch atomically; a deliberately malicious provider
executing writes of its own is outside this contract. Production browser code
will need a WebIDL intrinsic/host-owned cancellation source and shared
transaction gate covering ROM/stub/flash operations.

## Executed evidence

Environment Debian x86_64, Node v24.24.0, Blood 0.0.30, LLVM/Clang/wasm-ld
19.1.7. Actual pinned original fixtures and the exact prior WASM retained.

* `bash tools/spi-async-ci.sh`: RED exit 1; corrected GREEN exit 0, same WASM
  SHA256 114fd5219a23b3c68e57c2878623b861b9dfcb1672bef6ffa9fb0ce568a5fcd4.
  Aborted shadow produces zero effects and zero writes, retires once. The
  epoch-switch getter is never invoked and valid operation follows all 13
  original fake register effects without stale effects. Five invalid signal
  cases refuse before I/O (including Node proxy and symbol accessor), one
  late invalid accessor retires after first mock read without invoking it.
  A provider method lookup changing epoch pre-write emits no write.
  Prior 70 traces, 1040 projected effects, 39 typed faults, 26 interruptions,
  256 size cases, argument snapshot and reentrancy controls all still pass.
* `bash tools/spi-read-verify.sh ../upstream`: exit 0. Original and extra
  fixture/output hashes byte-identical, 102 scoped native, 605 full native,
  605 UBSan, 18 pure VM and earlier pure WASM 70+256 seeded matches.
* `bash tools/evidence-run.sh spi-effect-wasm bash tools/spi-read-effect-wasm-ci.sh ../upstream`:
  exit 0, executable compiled Blood mock 103+103 repeated, two expected
  negative assertion traps; prior exact 9322883a... WASM hash unchanged.

Earlier manifests identify historical source and remain unchanged. No shared
production src/package/FFI/web/CI, protection, feature PR, merge, credentials,
physical hardware, or vendor binary changed. New candidate requires
independent exact review and coordinator-led integration before release.
