# Project governance and evidence map — 2027-01-01

Snapshot of the **integrated** commit [c7b4dcda1129](https://github.com/aloisiocosta-professor/esptool-blood/commit/c7b4dcda1129aed2ab17e4eed09093d7d548665d). This is not a live report, a percentage of parity or a claim that any new sub-issue is complete. Normative scope remains [PARITY.md](PARITY.md) and upstream [a7d2f6ff48ea](https://github.com/espressif/esptool-js/tree/a7d2f6ff48eafa1a51b13986d9ea4a975e565912) (0.8.3).

## Authority and control

Standing merge approval for this repository only was recorded in [issue #3 decision](https://github.com/aloisiocosta-professor/esptool-blood/issues/3#issuecomment-8287698511). AGENTS.md documents the conditional procedure. Six workstreams (five engineering workers and one governance worker) operate on isolated scopes; the integration coordinator serializes merges, updates base, checks exact SHA, resolves findings, preserves protections and verifies post-merge CI. No concurrent direct merges, no bypass, no physical access.

The [ruleset 31039979](https://github.com/aloisiocosta-professor/esptool-blood/rules/31039979) was observed active for main (default) and develop: no force push/deletion; pull request and resolved review threads; strict required `protocol` status check; both branches reported protected. Required approving review count is **0** in the ruleset, so proof of independent review must still be enforced by the coordinator under AGENTS.md; an approval count is not a code-review receipt.

[Project #14](https://github.com/users/aloisiocosta-professor/projects/14/views/1) observed after native sub-issue linking: 19 items (13 Backlog, 5 In progress, 1 Done, 0 Ready and 0 In review). All 14 new issues #16–29 were auto-added and linked to their parent epics (3 + 3 + 5 + 3). The five active engineering issues #16–20 reflect the actual parallel work requested by the owner; **5/3** exceeds the former configured WIP target of 3, preserved unchanged. Backlog epics #2–5 remain open; #1 is the only completed baseline issue. No new issue is closed by this snapshot.

## Exact evidence checkpoint

The [post-merge protocol run 53179008477](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53179008477) succeeded at the above SHA. Its job logs report original suite 42 tests, candidate native 129/129, VM pure 76/76, serial fake 13, async WASM 27 both Node and Chrome, ASan and UBSan 129/129 each. Prior source/corrected candidate provenance verified; artifacts remain within the CI run. Evidence is of simulated/compiled code, not a physical ESP32 or release.

The original inventory is 47 tracked source/test files, 22 runtime exports, 15 chip families and 9 original test files (42 tests confirmed in upstream CI). Native/WASM tested slices include checksum/SLIP, MD5, packet codec, typed native ROM session, SYNC/readReg, security info/cache and identity, and shared async command transitions/serial flush/drain with fake ports. Full API, browser orchestration, chip profiles, image parser, compression/stubs, complete read/write/erase and physical compatibility remain pending. Tests on one slice do not certify all methods of an export. Main remained on the initial commit `cecf213aa8223a2788ce4aef642cd0a35740494a`; no release is inferred.

## Planned work and dependency graph

| Sub-issue | Parent | Initial state | Dependencies before full acceptance | Scope |
|---|---:|---|---|---|
| [#16](https://github.com/aloisiocosta-professor/esptool-blood/issues/16) | #2 | In progress | #15 | Web Serial lifecycle/reset |
| [#17](https://github.com/aloisiocosta-professor/esptool-blood/issues/17) | #3 | In progress | #15 | Async ROM SYNC/readReg/security/identity |
| [#18](https://github.com/aloisiocosta-professor/esptool-blood/issues/18) | #4 | In progress | independent | 15 chip profiles/pure methods |
| [#19](https://github.com/aloisiocosta-professor/esptool-blood/issues/19) | #4 | In progress | #18 | Image formats/Intel HEX |
| [#20](https://github.com/aloisiocosta-professor/esptool-blood/issues/20) | #4 | In progress | #18 | Flash preparation/compression |
| [#21](https://github.com/aloisiocosta-professor/esptool-blood/issues/21) | #2 | Backlog | #16 | WebUSB host |
| [#22](https://github.com/aloisiocosta-professor/esptool-blood/issues/22) | #2 | Backlog | #16 | Observability/transport API |
| [#23](https://github.com/aloisiocosta-professor/esptool-blood/issues/23) | #3 | Backlog | #16, #17, #18 | Connect/session lifecycle |
| [#24](https://github.com/aloisiocosta-professor/esptool-blood/issues/24) | #3 | Backlog | #17, #18, #23, #25 | ReadFlash/ID/MD5 |
| [#25](https://github.com/aloisiocosta-professor/esptool-blood/issues/25) | #4 | Backlog | #17, #18, #20 | Stub selection/RAM transfers |
| [#26](https://github.com/aloisiocosta-professor/esptool-blood/issues/26) | #4 | Backlog | #17, #18, #19, #20, #23, #24, #25 | Simulated full flash workflows |
| [#27](https://github.com/aloisiocosta-professor/esptool-blood/issues/27) | #5 | Backlog | #16, #17, #18, #19, #20, #21, #22, #23, #24, #25, #26 | Public API and corpus conformance |
| [#28](https://github.com/aloisiocosta-professor/esptool-blood/issues/28) | #5 | Backlog | #27 | Packaging/release, scoped gates |
| [#29](https://github.com/aloisiocosta-professor/esptool-blood/issues/29) | #5 | Backlog | #23, #24 | Physical interoperability |

#18–20 can start independently; #19/#20 integration with chip-specific behavior requires verified #18 contracts. #21 WebUSB can start in isolated mocks but relies on #16 transport contract. Physical execution #29 is BLOCKED until specifically authorized and hardware is accessible; preparation of procedure and fake validation remain permissible. Do not claim hardware validation or schedule hardware writes under merge approval.

## Original public API mapping (scope, not completion)

| Runtime export | Work issue | Evidence/limitation at checkpoint |
|---|---:|---|
| `ClassicReset` | #16 | pending |
| `CustomReset` | #16 | pending |
| `ESPError` | #27 | typed Blood errors exist; original class/API not exposed |
| `ESPLoader` | #17 | partial: native SYNC/readReg/security/identity, async command/checkCommand; full loader pending #23/#24/#26 |
| `ESPRESSIF_VID` | #21 | pending public export |
| `HardReset` | #16 | pending |
| `MissingChipIdError` | #27 | typed identity error behavior partially recorded, public API pending |
| `ROM` | #18 | lookup data only, full profile API pending |
| `SECURITY_INFO_FLAG_MAP` | #17 | flags covered in native/WASM, original public API pending #27 |
| `TimeoutError` | #27 | typed/session host failures, original public class/API pending |
| `Transport` | #16 | partial: fake serial streams framing/flush/drain, lifecycle and complete API pending |
| `USB_JTAG_SERIAL_PID` | #21 | pending public export |
| `UnexpectedChipIdError` | #27 | native typed identity error; original class/API pending |
| `UnexpectedChipMagicError` | #27 | native typed identity error; original class/API pending |
| `UnsupportedCommandError` | #27 | native/WASM unsupported handling; original class/API pending |
| `UsbJtagSerialReset` | #16 | pending |
| `WebUSBSerialPort` | #21 | pending |
| `bstrToUi8` | #27 | pending |
| `decodeBase64Data` | #25 | pending |
| `getStubJsonByChipName` | #25 | pending |
| `parseIntelHex` | #19 | pending |
| `validateCustomResetStringSequence` | #16 | pending |

The 22 symbols above were reproduced from pinned `src/index.ts` and the generated upstream inventory. Candidate provides experimental Blood/FFI/JS host functions, not yet the upstream public ESPLoader package or complete TypeScript API. None of the 22 complete original export contracts have been marked accepted here; #27 requires method/options/default/error/output and TypeScript contract reviews rather than counting file names.

## Original conformance corpus

| Test file | Original tests | Candidate mapping | State |
|---|---:|---|---|
| `test/change-baud.test.js` | 6 | #16, #23 | baseline-only |
| `test/esm-load.test.js` | 4 | #27, #28 | baseline-only |
| `test/hard-reset.test.js` | 4 | #16 | baseline-only |
| `test/intel-hex.test.js` | 6 | #19 | baseline-only |
| `test/md5.test.js` | 2 | #24, #27 | related candidate MD5 differential replay exists; original test adaptation not formally accepted |
| `test/reopen-baud.test.js` | 4 | #16, #23 | baseline-only |
| `test/update-image-flash-params.test.js` | 7 | #19, #26 | baseline-only |
| `test/webserial-read.test.js` | 6 | #16 | partial behavior overlap (fake serial read/timeout/disconnect/drain); original file adaptation not formally accepted |
| `test/write-flash-progress.test.js` | 3 | #26 | baseline-only |

All 15 families remain pending full profile and physical support: esp32, esp32c2, esp32c3, esp32c5, esp32c6, esp32c61, esp32e22, esp32h2, esp32h21, esp32h4, esp32p4, esp32s2, esp32s3, esp32s31, esp8266. Lookup ID/magic records do not establish support for those hardware families. #18 tracks the per-family matrix; #29 is the physical evidence gate.

## Release acceptance and metrics

Use #5, #27 and #28 to track exact native/WASM artifacts, pinned tools and upstream, LICENSE/NOTICE, source/asset licenses, SHA-256, SemVer and changelog, clean reproducible builds, package ESM/import/use, browser fake tests, sanitizers and current review. Publish only within authorization and scoped verified acceptance; experimental delivery is not full parity. Do not publish secrets or private firmware. Before declaring broad parity, verify **each** required API/method, original conformance case, target profile, dependency, declared divergence, test runtime and evidence link. Unavailable hardware remains unknown, not passed.

The adjacent [port-work-graph.json](port-work-graph.json) is an agent/human-readable snapshot; it counts observed tests and issues, not a performance/quality score. Progress updates should use independently evidenced pass/fail/blocked gates. Re-run the baseline source inventory and check the actual GitHub state when refreshing, rather than treating this file as permanent truth.

## Historical continuation — 18:53 UTC

This additional observation is append-only: the original c7b4dcda checkpoint above and all initial issue/board fields remain historical, not live. The current base **at this observation** was [f82bfa36](https://github.com/aloisiocosta-professor/esptool-blood/commit/f82bfa362b5d2dc1059c3e8c4f44917dcf0c85ff). See `port-work-graph.json` for exact PR/commit/run links (run IDs resolve under Actions). #31, #30, #33 and #32 postmerge checks all succeeded; #33 first protocol attempt reported browser readiness failure before application result, artifact 18417754566 retained; rerun 53182240230 succeeded, artifact 18419196799. #34 integrated after five exact refreshed candidate checks and independent review, but five fresh postmerge runs were still in progress at observation. Declarative profile coverage across 15 chip families does not establish all chip methods or physical compatibility. None of these scopes imply acceptance of their broader issue.

Project #14 shows ongoing parallel work #16/#18/#19/#21/#23/#26, review #17/#20/#28. #46 is a newly created native sub-issue of #26 in Backlog for audited incremental/one-pass zlib inflater; existing bounded repeated-prefix behavior must not be called streaming. The board WIP target of 3 remains unchanged; 6 active issues exceed it under owner-requested parallelism. Consult live board, issues and CI for any later status. #35 is awaiting exact updated head gates; #39 experimental package consumer has review-ready prior candidate but must reconcile latest base before integration. No release/tag/Pages/hardware asserted.

Independent CI consolidation design and honest blocked local prototype are recorded in [#5](https://github.com/aloisiocosta-professor/esptool-blood/issues/5#issuecomment-8288335165); legacy gates remain authoritative. No replacement or protection change.
