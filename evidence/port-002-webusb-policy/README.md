# PORT-002.2 / #21 — pure WebUSB host-policy WIP

**Historical initial WIP results.** See [current-alternate membership correction](correction-current/README.md) for review findings, revised scope and later evidence.
Base `f18cf6e41e27308874c3c2da6c21774d24cd52d5`; original esptool-js 0.8.3 `a7d2f6ff48eafa1a51b13986d9ea4a975e565912` (Apache-2.0). WIP, not integrated or released. No USB device opened, no hardware, driver, firmware, or real permission prompt.

## Contract
`src/webusb_policy.blood` is pure typed Blood, no fake effects. `request_vendor` selects 0x1a86; `admit_device` bounds IDs to u16, admits WCH except CH343 (0x55d3); this is the original permissive WCH policy, NOT a proof every WCH PID supports CH340. Rejects non-WCH despite a fake permission provider ignoring its filter. The host retains actual browser consent and APIs.

Normalized descriptor stream consists of 5-byte rows (interface, alternate, current alternate, class, endpoint count), followed by endpoint triples (0 bulk/1 other, 0 IN/1 OUT, endpoint 1..15). The host must validate original numeric types/ranges and descriptor structure before marshaling to u8, never coerce/truncate malformed JS values. Bounded 256 alternate rows, 30 endpoints/row, 24,320 bytes; validates entire snapshot before returning any choice, rejects duplicate endpoints/alternate keys, contradictory current-setting values, truncation and invalid normalized enums. Among well-formed rows reproduces first class 0xff alternate with both bulk directions, last distinct endpoint in each direction; includes selected/current alternate so the actual host can select it explicitly. Exact alternate choice extra metadata is not returned by original private method; separately asserted on deterministic fixtures.

`read_limit` =64 bytes. `read_step` classifies normalized status (0 ok,1 stall, others rejected): deliver and reset count for 1..64 bytes, retry for empty, clear IN halt then retry for stall. Shared consecutive budget of 100 stall/empty observations; 101st terminates without additional clear/retry. Stall ignores payload as original/candidate. Invalid state, malformed status or oversize is typed failure. Browser DataView validation, actual clearHalt/transferIn, Promise scheduling, permission, locks, ownership, cancellation, generation/disconnect stay host and must remain fail-closed (not duplicated in Blood).

The current base `web/webusb.mjs` is still unchanged. No shared package, production FFI, host, or workflow edits in WIP. A later integration PR must implement an audited ABI/marshalling boundary, call this real Blood policy from the actual host, preserve existing #42 and #49 behavior, add browser fake tests for malformed descriptors/transfer exhaustion and failure cleanup, and run exact CI/review. No claim of complete WebUSB, original public API, USB-JTAG, or hardware compatibility.

## Baseline, RED, GREEN
`tools/webusb-policy-baseline.mjs` runs actual original compiled private `claimBulkInterface` and `createStreams` methods using deterministic synthetic descriptors/fake USBDevice, plus requestPort with a fake navigator only. Its finite read sequences always end in data, so original unbounded retries do not hang. 138 descriptor cases incl 128 seeded 0x43483130, 4 ID cases, 9 read sequences, actual 151 total observations. Baseline SHA256 `9567836032394073da9f9273e90713a69216a37f5c93c6cc458decfe59b3e12b`; generated pure replay tests SHA256 `e8431f31ac3f5aa096ebc9662eaabe95dc118500f0add59ab6cc2618c2ee0bab`. Two exact reproduction diffs pass. 142 actual outcome matches and nine explicit deliberate divergences: zero/out-of-range/late malformed endpoints (3), non-WCH fake provider (1), >100 consecutive empty/stall/mixed (3), babble (1), oversized positive data (1). Additional bounds/duplicates/current metadata/error and reset tests beyond the original.

RED scaffold persisted remotely at `9e424d2a2a0248e38d664fdc96f68dec0772c047`: VM 61/151 pass, 90 fail; native additionally extended bounds 62/157 pass, 95 fail. GREEN local on WIP source: check/lint OK; 157/157 scoped native and VM, 660/660 full native and UBSan (existing 503 +157). Production WASM compiled with unchanged allowed FFI symbols/hash `bf58df54e90f13ae03cfc91da3ddbbeb1f74f1819d823cee2fb83e8ff4f592b1`. Actual isolated test-only Blood WASM artifact SHA256 `1cf4a70baf20bf7768e20ababdc6019d857fb1abb074350c004c41179d82aa5d` executes 142 matched/9 deliberate, 690 short-output canaries, 19 additional and 2048 deterministic structural fuzz + 2048 short-output checks (seed 0x21cafe5d), including maximum table 24,320 bytes. No JS fallback returning protocol decisions; isolated Node harness merely invokes compiled test exports and compares outcomes. No Chromium/actual host integration yet.

Compiler initially rejected a malformed temporary package declaration, then correctly refused the test ABI file when it was named .blood under tools and thus scanned against production FFI. Both failure logs retained (the long refused-suite logs gzip-compressed). Fix: test ABI kept as .blood.txt template, copied only in isolated temporary package. Production package unchanged. These are harness corrections, not claimed passing tests or product regressions.

## Reproduce (pinned original built, Blood 0.0.30 + LLVM/Clang 19.1.7 + Node 24)
```sh
node tools/webusb-policy-baseline.mjs ../upstream | diff -u evidence/port-002-webusb-policy/baseline.json -
node tools/webusb-policy-cases.mjs | diff -u tests/webusb_policy_replay.blood -
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test -k 'WUSB policy' --engine vm
BLOOD_NO_VERDICT_CACHE=1 blood test --engine native
BLOOD_NO_VERDICT_CACHE=1 blood test --ubsan --engine native
blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
bash tools/webusb-policy-wasm.sh
```

Logs contain actual commands' results and exit statuses. Environment line omits ephemeral hostname. Revalidate exact final candidate and preserve source/CI/provenance on later PR. ASan/browser physical and host integration not performed for this WIP; full release gates remain open.
