# Issue #24 — async SPI continuation (isolated WIP)

Base: independently reviewed SPI WIP 9e4ae8919c028adb9535bf44b71244a406d5e412.
Original: esptool-js 0.8.3 a7d2f6ff48eafa1a51b13986d9ea4a975e565912, Apache-2.0.
Candidate changes only the SPI implementation and isolated tools/evidence.
This is not a production FFI, browser WebSerial/WebUSB binding, or authorization
to operate a physical device. The predecessor evidence manifests are historical;
its src/spi_read.blood SHA identifies that predecessor, not this refactor.

## Contract, invariants and host boundary

The existing read-only planner admits 0x9f and 0x5a only. A shared Blood State
and transition now own register ordering, at most ten busy polls, backup of
USR/USR2, result read, restoration, typed errors and completion. The existing
native Registers service and the experimental awaited provider both consume
exactly these decisions. No JavaScript register plan, polling routine or
size mapping. Normalization uses the same Blood size_name; unknown remains null.
The existing explicit SFDP zero-address correction is retained.

The test-only WASM ABI serializes six u32 state fields, effect selector and
arguments, terminal result and normalized size. Invalid/preflight input is
rejected before an effect. Partial or arbitrary external state is NOT an
authentication token, trust boundary, persistence API, or permission grant.
Only the trusted caller's exact previous continuation can resume; the adapter
keeps state local, snapshots arguments, rejects overlap on its wrapper and
checks generation/abort before and after awaits. Integration must acquire the
same exclusive host transaction gate as all ROM/stub operations across
wrappers, and derive a trusted chip profile from the connection. Generation
change or cancellation retires the session. Provider throws/malformed replies
retire it as well. Controller recovery and host health are distinct:
PreRead(Io/Timeout) has no register modifications; PreRead(Disconnected)
still retires the host epoch. All late faults or ten busy polls are fail-stop;
no speculative recovery writes or retry, even on a restoration failure.
No physical or persistent SPI write/erase opcode is exposed.

## Reproduction

Blood 0.0.30, LLVM/Clang and wasm-ld 19.1.7, Node v24.24.0 on Debian x86-64.
Use a compiled checkout of the pinned original beside the candidate.
- bash tools/spi-read-verify.sh ../upstream
- bash tools/evidence-run.sh spi-effect-wasm bash tools/spi-read-effect-wasm-ci.sh ../upstream
- bash tools/spi-async-ci.sh

RED: initially the wrong old artifact filename gave ENOENT (operator error);
then actual previous compiled planner WASM yielded missing spi_async_step
assertion, exit 1 (red.log). Subsequent GREEN and hardened GREEN retain output.
No production exports or shared scripts modified.

Current results: 70 pinned original cases, 1040 projected events (16 explicit
zero-address writes over 1024 original events), 39 register faults (all 13
positions * 3 typed errors), 26 generation/abort interruptions, 256 normalized
size IDs composed through async WASM, stale epoch/overlap/argument mutation
and five invalid state checks. Previous exact original replay still matches
byte-for-byte. Native 605/605 and UBSan 605/605, scoped 102/102, pure VM 18/18;
old actual compiled effect harness 103/103 + repeat and two negative traps.
Pure planner 256 seeded cases and canary checks unchanged.

Remaining: independent review, actual host ROM register command integration
(including transaction gate and generation lifecycle), production ABI and CI
gate/release only after coordinator approval and reconciliation with latest
develop. Physical testing is not performed. No equivalence proof for all inputs
or complete original API parity is claimed.
