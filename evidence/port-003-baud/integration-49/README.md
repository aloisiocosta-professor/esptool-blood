# PR #54 current-base integration replay
Prior candidate e1ccdb3aecdc6d2da036b6a99f133c963de50f38; exact develop 1f5fc71efd282759cacb956157d656d6211f4a39 (includes #49–53). Non-force two-parent merge; no conflicts. Blood/JS production baud files (src/baud.blood, web/baud.mjs, web/connect.mjs, package.blood) byte-identical to prior candidate; base serial/session and all intervening work retained. Added one independent composed fake Streams test gap.mjs and one additive step to own dedicated tools/baud-ci.sh; does not alter other workflows, previous 39 tests, or production APIs. Prior independent receipt 8290220460 applies to earlier candidate only; refreshed review/hosted CI required.

Pinned actual original esptool-js SHA a7d2f6ff48eafa1a51b13986d9ea4a975e565912, original trace SHA256 c491eca578f8d09fd244de3ade8fbc1c78bf63acb9875410cf69c20151ca127e exact reproduction. Prior recorded evidence verifier 2/2 succeeds; local previous ASan blocked by ptrace preserved, hosted sanitizers required.

Local source-tree (pre-publication) execution with Blood 0.0.30 + LLVM/Clang/LLD 19.1.7 and Node24 on Linux x86_64, verdict cache disabled:
- check/lint, full native 530/530 and UBSan 530/530, baud pure VM4/4.
- actual compiled production WASM SHA256 1981f7f6f2a42d91ea10538da8bf915af94dd3f469af6ea94d89e3fc17db49bc.
- Baud Node39/39, connect53, ROM44, commands27, serial13, lifecycle26, recovery-helper15, recovery-host18, recovery-host actual WASM4, WebUSB23.
- New composed #49 + #54 actual fake-stream trace: direct in-place baud capability switches stream, old stream delivers synthetic ParityError, waits for replacement lock; facade reports recovery-required, reason host-switch, cause SerialDiscontinuityError, null effectiveBaud, retired true; exactly one open/close/permission, commands [8,20,15], no probe/replay/fallback. No physical port.
- 18 workflow YAML parsed. No browser result claimed on this checkout: /usr/bin/chromium wrapper lacks binary (availability exit127); actual packaged Chromium hosted lane must pass. Prior browser evidence stays historical and is not substitute. No release or hardware action.

steps.txt preserves all local statuses. Initial broad whitespace diagnostic exit2 reflects existing trailing whitespace in retained previous browser/DBus logs, kept byte-identical (diagnostic compressed); scoped production diff passes separately. Local logs and script are review evidence, not a claim of hosted gate. Reproduce after pinned build:

    blood check
    blood lint
    BLOOD_NO_VERDICT_CACHE=1 blood test --engine native
    BLOOD_NO_VERDICT_CACHE=1 blood test --engine native --ubsan
    BLOOD_NO_VERDICT_CACHE=1 blood test --engine vm esp_proto.tests.baud_test
    blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
    node tests/baud.test.mjs
    node evidence/port-003-baud/integration-49/gap.mjs
    node --test tests/serial-recovery-host.test.mjs
    node tests/serial-recovery-host-wasm.test.mjs
