# PORT-002.2 — host integration (#22)

Base develop `ca1afe604b5210477d65f09e19bdd362df4b98cd`; pinned upstream
`a7d2f6ff48eafa1a51b13986d9ea4a975e565912`. The 10 exact original fake-stream
traces in [isolated helper evidence](../port-002-serial-recovery/README.md)
replayed byte-for-byte (SHA-256
`260bf4f39e292cae8c63f92050b3c00f91d6efa5eb51d27f2df4626525193854`).
Original Transport recovered across four known error names and joined partial
SLIP replies. This port deliberately rejects cross-stream fragments.

## Integration contract

- Host delegates read ownership, bounded retry, cancellation, and lock release
  to the proven helper. Only already-selected port, no implicit permission,
  requestPort, reset, resend, or reconnect. Recover only a distinct replacement.
- Stream gap clears queued bytes; invalidates local epoch and outer connection
  generation; wakes waiting framed/raw reads and flush/drain, which reject
  `SerialDiscontinuityError` rather than accepting replacement bytes. Fatal end
  also discards queued bytes and increments generation, preserving terminal error.
- A gap rejects an in-flight write immediately. The actual browser writer
  retains its lock until its write settles; no second write or lifecycle signal
  operation may start while that original writer remains busy. Already transmitted
  bytes cannot be undone. Disconnect still waits for driver cleanup, which
  may remain externally blocked if a nonconforming driver never settles.
- An observed stream gap during a reset signal or wait aborts the remaining
  reset plan and any RTS-to-DTR workaround. Lifecycle generation is compared
  before and after asynchronous effects, preserving explicit disconnect/abort.
  An observed gap during an optional in-place baud change likewise rejects the
  result and retires the port, including when cleanup fails; explicit reconnect
  is required.
- Raw command session checks generation around each async effect and before
  next Blood step, preserving caller-supplied connection guards. A multi-command
  transaction also retains its initial epoch; catching a stale command does not
  permit reuse within that transaction. Any gap fails
  command, does not resend. ROM cache is invalidated by generation; a connected
  facade becomes stale and must be explicitly closed/reconnected.
- A low-level caller may explicitly issue a fresh command after recovery.
  It must reestablish protocol coherence; queue flush cannot distinguish late
  bytes at the device/OS boundary from new responses. No hardware timing or
  driver recovery promise is claimed.

## Evidence

Initial host RED reproduced 7 failures against the base. Real WASM RED separately
rejected the expected discontinuity assertion against the base (see logs).
Pending writer lifecycle RED reproduced against initial implementation; corrected
with explicit busy guard. Transaction catch-and-continue RED reproduced and corrected. Reset-plan/RTS gap RED also reproduced and corrected. Direct baud gap and cleanup RED reproduced and corrected. Green: 18 host unit/integration tests plus four real
Blood WASM ROM cases, actual pinned identity/connect fixture packets. The
real WASM test rejects split stale frame; verifies no automatic replay or
fallback, cache invalidation after idle EOF, and connected facade retirement
without more wire writes. No physical device used.

Reproduction:
- `node --test tests/serial-recovery-host.test.mjs`
- `blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm`
- `node tests/serial-recovery-host-wasm.test.mjs`
- `bash tools/browser-test.sh serial-recovery-host-browser.html "PASS: 4 recovery host ROM checks; actual pinned fixtures, Blood WASM, fake port, no hardware"`

The dedicated CI additionally verifies actual upstream traces and prior serial,
WebUSB, lifecycle, session, ROM and connect checks. Hosted Chrome result remains
separate from local Node results. All fixtures synthetic.
