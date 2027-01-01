# #21 production WebUSB host policy integration (WIP)

Historical initial host implementation result. See [independent review correction](ci-path-correction/README.md) for default hosted-path and OUT boundary failures and corrected evidence.
Base still f18cf6e41e27308874c3c2da6c21774d24cd52d5; prior reviewed pure correction source c6f26219f6c40ec4a2a1bd23a88eae9a8632c88d, evidence-only WIP b4f41feea3d2b2398875fbfb69debd9cc9cc7dda. This is isolated wip/webusb-policy, not an integrated feature PR or release. No physical port or USB access.

## Scope
Actual production compiled Blood owns:
- request vendor filter, VID/PID admission and CH343 rejection;
- finite descriptor bounds and first vendor-class alternate with both bulk directions/last distinct direction endpoint selection; current alternate membership across all represented interfaces before exposing a target;
- 64-byte bulk IN request length, normalized status/length decision and shared 100 consecutive stall/empty retry budget.

Six additive production FFI symbols (esp_webusb_request_vendor, esp_webusb_admit_device, esp_webusb_descriptor_bound, esp_webusb_select_interface, esp_webusb_read_limit, esp_webusb_read_step). Original 34 FFI symbols including esp_ch340_control_plan preserved. Pure functions expose typed fails; numeric boundary semantic failures do not mutate caller output. No pretend effects in pure functions. Exact production WASM exports 40/40 package FFI declaration. No JS algorithm fallback if missing compiled policy.

JS host still handles explicit permission, object/array/brand validation and byte encoding, unsigned numeric narrowing only after validation, actual browser configuration/open/claim/selectAlternateInterface/close/data transfers, signals, async locks, epochs, timers, Promise/Streams, ABI allocation and typed error presentation. Normalizer uses bounded index-based contiguous interface groups and complete rows; rejects repeated interface groups, empty alternate list, missing current, unsupported shape/types or mutated row/group lengths. It never chooses interface class or endpoint. Range checks on result metadata are defensive ABI/host boundary only. Actual DataView and ordinary attached ArrayBuffer intrinsic access; reject spoofed/shared/detached views and normalized buffers, copy data. Before claim/clear/delivery after synchronous planner or metadata getters, recheck epoch/ownership; cancellation prevents stale result effects. Existing configuration=1 selection/open-init sequencing, bulk OUT length/short-write/status, and remaining control/lifecycle policies are pre-existing host behavior, not claimed fully migrated; #21/#27 remain open. No claim generic USB-JTAG or real CH340/CH341 compatibility.

## Actual original corpus and RED/GREEN
Original baseline byte-identical SHA256 9567836032394073da9f9273e90713a69216a37f5c93c6cc458decfe59b3e12b, upstream pinned a7d2f6ff48eafa1a51b13986d9ea4a975e565912. Original fake WebUSB 138 descriptor, 4 permission/device and 9 finite read observations. Existing pure correction intentionally declares 11 safety differences, 140 matches in these scoped original observations; not a public API equivalence statement. Existing #42 explicit alternate call/traces and old baseline retained; valid CDC fake adjusted to include actual WebUSB current alternate property rather than omitted attribute. Additional actual host guards for normalization, numeric/range/empty groups, no effects after malformed or stale data, actual descriptor bytes reaching Blood, bounded retries, intrinsic DataView and allocation guards, no missing-WASM fallback, one explicit permission. Prior independent pure review did not review this host integration.

RED 5741af2176b4b7e381040bd926969a32a53463e8: all three new Node tests fail against actual former production WASM, including real missing-current fake accepted before claim. Original stack paths redacted. Compilation first rejected calling exported helpers internally; separate plain helpers + export wrappers corrected. Local export inspection harness first malformed shell quoting, then included esp_proto package name; both failures recorded, actual compiled inventory rechecked exact 40, no product test masked.

GREEN pre-publication source-tree:
- Blood0.0.30/LLVM19.1.7/Node24; check/lint; 163/163 scoped native and VM including production ABI short-output canaries; 666/666 full native/UBSan.
- Actual production WASM SHA256 ac46718a913465d987c2bf6cae47b7ff6f6c16180ac4e9a398f0d3a57bedbf08, 40 exact FFI symbols.
- Dedicated isolated real Blood WASM replay 140 matches/11 deliberate, 690 short-output canaries, 23 extra and 2048 structural fuzz +2048 canaries. Isolated package is test-only; production host separate actual WASM.
- New real host Node: 140 original outcomes/11 hardenings/21 host guards, 3 tests pass. Old #42 exact original baseline/provenance 14, 23 host checks pass. Prior serial13, lifecycle26, session27, recovery15, recovery-host18, actual recovery-host WASM4, connect53, ROM44 pass.
- Existing WebUSB workflow retained; additive exact original policy/generator/VM/native/isolated actual WASM/new Node step and new browser lane. All 15 YAML parse on current WIP base. Browser executable unavailable locally (wrapper exit127 missing binary); hosted actual Chrome required, no browser success inferred, no hardware.

steps.txt retains every local exit including RED harness diagnostics and browser blocker. Logs are actual outputs, local checkout/workspace path prefixes redacted; long or trailing-whitespace logs gzip-compressed. Reproduction (pinned original built):
    blood check
    blood lint
    BLOOD_NO_VERDICT_CACHE=1 blood test --engine native
    BLOOD_NO_VERDICT_CACHE=1 blood test --engine native --ubsan
    blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
    bash tools/evidence-run.sh webusb-policy bash tools/webusb-policy-ci.sh ../upstream
    node tests/webusb.test.mjs
    bash tools/browser-test.sh webusb-policy-host-browser.html "PASS: 140 original WebUSB policy outcomes; 11 intentional hardenings; 21 host guards; actual Blood WASM, fake USB only"
Current-base refresh, independent review, exact CI and postmerge gates remain required.
