# Full-port acceptance specification (esptool-js 0.8.3)

Normative baseline: `espressif/esptool-js@a7d2f6ff48eafa1a51b13986d9ea4a975e565912`, original public runtime and TypeScript API, all 15 chip families exposed by `CHIP_LIST`. The version is fixed until parity is assessed. This is an independent Apache-2.0 port, not an upstream-supported implementation.

## Scope and gates

- The protocol, image parsing, checksum/digest, compression, reset sequence decisions, device logic, command/session state and flash workflow must be Blood. JS may implement browser APIs/permissions, stream and timer calls, ABI marshalling, and compatibility exports; no JavaScript fallback may compute protocol results. Native backends and WASM are to be evidenced separately, not inferred from compilation.
- Declare `fails` for typed domain errors and `needs` for actual service dependencies (serial, clock, storage, logging) at the Blood boundary when implementation is ready. Do not impose fake effects on pure math. Host capabilities must be injectable in tests. No real transport, writes, erases, or eFuse changes in automated tests.
- For every upstream public export, class method, option/default, error type, observable output and chip-specific behavior, implement a testable contract, baseline an original operation and run the same test against the candidate. Original passing tests alone do not count as candidate tests. Document intentional divergences (including safety limits, permission requirements and unsupported environments); any functional divergence prevents a claim of unqualified parity.
- Preserve raw input/output fixtures, seed, version/hash, exit status, exact CI SHA, runtime logs and failure cases. Run the pinned native compiler, VM and native test suites, WASM, differential tests, security checks, and applicable browser/fake-device/physical-device tests. Compiler remains pre-alpha. Never present MD5 as a security guarantee.
- Reproduce original test suite, and adapt each of its 9 test files as candidate conformance tests. Add differential/property tests for edge cases. Test browser with fake port, then physical device separately and only after specific authorization. Hardware for all 15 families may not be available; untested hardware stays explicitly unknown.

## Work graph

| Gate | Depends on | Issue | Acceptance |
|---|---|---|---|
| P01 baseline | none | #1 | pinned upstream, checksum, encoder, replay evidence (initial scope accepted) |
| P02 SLIP & serial | P01 | #2 | streaming decoder, error categories and fragmentation; Web Serial lifecycle, drain, raw read, baud, trace/clipboard, port errors, reset, WebUSB controls and cancellation; fake-port parity, tested browser |
| P03 wire/session | P02 | #3 | LE request/response codec, status/length/op checks, retries, sync, packet parsing, register reads, security info, chip detection and read-only commands; deterministic ROM emulator and traces |
| P04 targets | P03 | #3/#4 | all 15 chip profiles, memory maps, addresses, features and flash parameters; data provenance and per-family simulated scenarios |
| P05 images & helpers | P01 | #4 | MD5 compatibility, base64/stubs (license checks), binary image formats and Intel HEX, disjoint ranges/sector overlaps, flash parameter transformations, compression; exact reference fixtures and boundary tests |
| P06 flashing | P03–P05 | #4 | ROM/stub flows, offsets, checksums, progress/retries, write/readback/erase/reset, compressed/uncompressed and unsupported commands; validate against fake device; explicit physical approval separately |
| P07 distribution | P02–P06 | #5 | runtime exports and typed API audited, native/WASM build artifacts, browser/device matrix, reproducible release; CI+review+owner approval for merge/publish |

`port-coverage.json` is a machine-readable **baseline inventory with slice-level progress** of tracked source/test files, 22 runtime exports and 15 chip families (the file does not claim all method-level behaviors are counted). Generated from Git blobs and upstream imports: `node tools/coverage-inventory.mjs ../upstream docs/port-coverage.json`. Method-level contracts must be added per issue. Never infer complete parity from percentages of source files or line count. No release until the gates required for that release scope pass.

## PORT-002 incremental candidate

Decoder state 0 expects END, 1 collects bytes, 2 expects escaped value. Native typed `SlipError` covers invalid state/head/escape or insufficient output; the WASM boundary reports status and 9-byte metadata (state, consumed and written). Upstream emits an empty packet for consecutive END bytes; a complete packet consumes only its prefix. Split escape is resumed using the returned state. Output is discarded on any error. Tests compare 8 recorded original cases (including partial/silent end-of-stream), 1,024 deterministic random frames at varied fragmentation and exact error categories, not full upstream exception messages. Existing checksum/encode regression tests remain mandatory.

`web/serial.mjs` is an **experimental host adapter**, not a drop-in `Transport` class. It requests explicit permission, opens the port, pumps chunks, calls Blood for framing, exposes single pending read, timeout/abort and disconnect; no real device used in tests. Explicit 65,535-byte frame and 262,144-byte queue limits, no auto-recovery of stream, panic detector, raw read, drain, baud change, signals, clipboard, or WebUSB yet. Browser test injects fake `SerialPort`. The actual user gesture and USB device remain unvalidated. Timeouts/abort discard any partially assembled frame. Full lifecycle parity and the policy/services in Blood remain open under #2.

## PORT-004 MD5 slice

MD5 is implemented in Blood and tested for compatibility (not authentication). See [MD5 evidence](MD5.md). Flash readback integration and incremental digest remain pending.

## PORT-003 wire codec slice

Pure typed packet request/header, response classification and status checks, native/WASM ABI. See [recorded baseline and declared divergences](../evidence/port-003-packets/README.md). Test-only response orchestration is not a Blood session, no actual hardware. See the next slice for the native Transport service.

## PORT-003 native session slice

The synchronous Blood session declares needs { Transport } and fails { SessionError }; the provider is explicit, no default hardware layer. Eleven upstream readPacket sequences replay as generated native tests with exact reads/drains and payload/value. Seven status cases remain covered by previous pure codec, with additional session tests. Web browser asynchronous bridge and physical ROM identify/read remain pending; no claim of effectful WASM execution. VM cannot execute service effects in Blood 0.0.30; the CI VM lane retains all 15 pure tests, while native and sanitizers run all 33.

## PORT-003 ROM commands slice

Native effectful SYNC and read-register operations use the same Transport service. Twelve actual original method traces drive generated production-path replay tests. The incomplete SYNC error never returns a stub flag; original may retain intermediate true internally, documented intentional behavior difference. Real chip detection, security information, reset, browser async transport and hardware remain open. Full native/sanitizer lane covers 45 tests, VM pure lane remains 15.

## PORT-003 security/lookup slice

GET_SECURITY_INFO 20/12-byte fallback via native Transport, pure parse/flags/name lookup with native/WASM ABI. Recorded 15 registered families, 16 IDs including unknown/legacy and 26 magic cases including unknown; 14 flag words and 8 command traces. Mapping data is not complete chip support. Cache and orchestrated identify/connect fallback, async bridge, chip-specific methods and physical validation pending. Full native and sanitizer suites run all 111 tests, VM lane 73 pure tests. Checksum BloodPort executable remains scoped to previous 15 pure tests; full package CI independently gates all newly added code.

## PORT-003 identity and cache slice

Already-synchronized native transport identification: secure info ID first, legacy magic fallback when unsupported/missing, S2 inference explicitly labeled, unknown identifiers as typed errors. Linear explicit cache must be cleared on reset/disconnect (no live backend yet). Twelve actual upstream identity traces and three cache traces; no physical device. Legacy magic without flags reports unknown, S2 known flag preserved rather than default false. Full 126 native/sanitizer tests and previous 73 pure VM tests. Async transport, connect/reset retry, chip-specific feature/profile methods and flashing remain pending.

## PORT-003 async command slice

Shared pure Blood transition, native effect driver and async WASM host. Fake transport and fake Web Serial Streams only; browser CI lane executes 27 checks. Native 129, pure VM 76, serial host 11. Browser request payload max 65527; no reset/connect/SYNC/identity browser orchestration or physical compatibility. See evidence/port-003-async/README.md.

## Checkpoint subsequent to first integrated queue (2027-01-01)

Historical slices above are retained as evidence, not live status. Exact develop `ca1afe604b5210477d65f09e19bdd362df4b98cd` is described in [PORT-STATUS](PORT-STATUS.md) and append-only [work graph](port-work-graph.json). Keep the generated [original inventory](port-coverage.json) exact; the [observed mapping](port-stage2-coverage.json) is a separate snapshot. 34 compiled FFI exports are not the original 22 runtime exports. 15 declarative profiles, eight stable-register snapshot families, no physical proof. Pending: seven families, web image adapter, serial recovery wiring, baud/probe/after composition, authenticated stub fake orchestration, SPI/status/readback, full multi-file flash/erase, audited one-pass inflater, public API and distribution. [Stub next-stage spec](../evidence/port-004-stub-orchestration/SPEC.md) is baseline-only. No parity percentage or release claim.

Subsequent integration #49 at `f18cf6e41e27308874c3c2da6c21774d24cd52d5`: serial read recovery is now wired into the host, with generation invalidation and command/transaction/reset/direct-baud guard in synthetic streams. No physical interoperability or complete public Transport parity. See PORT-STATUS and append-only graph; #22 remains open.
