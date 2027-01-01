# PORT-002.2 — read-stream recovery (issue #22)

**Scope:** isolated browser read-pump helper; not integrated into serial host until
the concurrent connection/detection changes are integrated. No physical tests,
no attached hardware, no device permission prompt, no claim of complete #22.

## Baseline

Upstream esptool-js commit `a7d2f6ff48eafa1a51b13986d9ea4a975e565912`.
Run `node tools/serial-recovery-baseline.mjs ../upstream`, with installed
upstream dependencies and compiled lib. Compare output to `upstream.json`:
SHA-256 `260bf4f39e292cae8c63f92050b3c00f91d6efa5eb51d27f2df4626525193854`.
Ten actual Transport cases against synthetic Web Streams. Observed:
four named recoverable errors release and reacquire; in these fixtures upstream
joins partial SLIP bytes across stream boundaries. NetworkError/SecurityError
are fatal in the background loop; rawRead emits a device-lost callback on
the matching NetworkError. A replacement after EOF recovers; timeout leaves
the pump alive; explicit disconnect cancels and releases before closing.

## Contract

- Only an already-selected port's readable stream is touched. No USB/Web
  Serial request, re-open, write, reset, or implicit protocol retry.
- Four explicitly recognized read-error names, or EOF, allow recovery only
  when a distinct stream replaces the original. Release the old lock first.
- Signal discontinuity synchronously before acquiring replacement. Intended
  integration must discard queued bytes, invalidate connection generation and
  reject an active read/command; never stitch a frame across a discontinuity.
  This is a deliberate safety divergence from the actual upstream fixture.
- Back off one millisecond and stop after 100 consecutive no-data epochs
  (upstream's recoverable error branch skips its empty-stream counter), or
  100 empty chunks. This limits CPU churn; it is not a hardware retry guarantee.
- Other read errors, invalid chunks and host callback failures are terminal.
- Stop is idempotent, cancels an active read, releases lock, and prevents further
  read-loop acquisition. It does not wait on a driver's cancel promise. A
  nonconforming reader that never settles its pending read remains an external
  limitation. The caller owns timeout policy and stream/device loss messaging.

## TDD and reproduction

Initial RED: missing helper module (see red.log). Green: 15 synthetic tests,
`node --test tests/serial-recovery.test.mjs`. No integration tests here;
pending another PR/branch integration after #44. Node.js 24.24.0.
