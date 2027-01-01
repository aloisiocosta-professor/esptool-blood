# PORT-004.4b — Blood-owned continuation (candidate only)

The experimental state machine replaces the old synchronous phase loop; `run` drives the same `start`/`dispatch`/`advance` decisions via host effects. Exact baseline: esptool-js 0.8.3 at `a7d2f6ff48eafa1a51b13986d9ea4a975e565912`, 18 original cases, SHA256 `302db98624fcb294abc13e6b51cd5e4bb274fad595affeab3ccb5f5ef5d69b2b`. Accepted native/WASM WIP `ccbaf52084478632f667d5f944b3717b35b208f0` is unchanged. See SPEC.md for exact scope and future adapter obligations.

## Experimental gates

- RED: initial tests failed due to absent API; regression `red-actual-scratch.log` failed 0/1 before requiring actual scratch capacity before first action; GREEN 1/1. Compiler harness syntax/type diagnostics are not product regressions.
- During review of ownership, default fields allowed token write and an affine struct could clone. Both compiler observations led to explicit `priv` and `pub linear struct Machine`. Final negative probes: field writes (including nested field), clone, use-after-move and silent discard rejected; package-local reads allowed. This does not guarantee confidentiality.
- Native check/lint passed; 597/597 native and 597/597 UBSan; direct cases 30/30 native and 30/30 VM, including immutable snapshot, admission, scratch, wrong/stale ACK, duplicate/unsolicited actions, bounded terminal and recovery handling. All previous 64 fake-host checks retained. Reproduced full run with helper. ASan was attempted and failed because LeakSanitizer cannot run under ptrace; no ASan approval.
- Existing actual test-only WASM gate: 64/64 plus 64 reverse repeat, all original 18 cases (86 projected events, 78 commands, 8 reads), 43 extra fault tests, 3 pure admission tests, expected traps and typed negatives; artifact SHA256 `4dad9a0e0ffb2a155db194d24e77bab5afb59793bb3c1b7612368825aad6a868`.
- Direct actual test-only WASM: 30/30 plus reverse 30/30, 4 static +26 generated; four pinned direct success traces, 30 commands and 4 reads; wrong expected trace trap, tampered hash negative, 2 index negatives, no full fixture asset embedding. Two build executions share artifact hash `2ba3c04220fd82389090bdfbe3d3a647d930315cc9c8bff960bf233aa63f0a9b`. Neither test-only artifact is a production WASM build; production module unchanged.
- No vendor payload committed. Hashes and projected traces only; local native generated source is removed after execution. Test-only WASM input delivered in memory from pinned package. Logs retain summaries, not raw fixture source. Tools: Blood 0.0.30, LLVM/Clang/LLD19.1.7, Node24.24.0; dependency lock integrity recorded in inputs.json.

## Reproduction (from checkout, installed pinned toolchain and built pinned upstream)

Each command requires an existing empty evidence directory and pinned baseline/recorder files. Use paths from the already recorded #50 baseline if not yet integrated into candidate checkout.

```sh
ESPT_EVIDENCE_DIR=/tmp/stub-async-native bash tools/stub-async-replay.sh ../upstream evidence/port-004-stub-orchestration/baseline.json evidence/port-004-stub-orchestration/record.mjs
ESPT_EVIDENCE_DIR=/tmp/stub-async-probes bash tools/stub-async-ownership-probes.sh
ESPT_EVIDENCE_DIR=/tmp/stub-async-wasm bash tools/stub-async-wasm-replay.sh ../upstream evidence/port-004-stub-orchestration/baseline.json evidence/port-004-stub-orchestration/record.mjs
```

`start` authenticates both segments and retains bounded owned copies. One linear state emits one mapped effect at a time, then accepts only context-bound typed event. `release` requires recovery on abandonment after any emission or acknowledged prior effect; it is a disposition, not actual host retirement. Pure instances alone cannot enforce global request/epoch uniqueness. Future production opaque WASM handle, awaited JS effects, exclusive host transaction/epoch ownership and actual cleanup must be independently designed and tested. No production shared FFI/package/workflow changes, actual browser async cross-call, hardware, physical flashing, release or full parity claim. Independent review and hosted CI remain required.
