# PORT-003.1 — asynchronous ROM orchestration

Scope: already-synchronized/connected ROM transport operations in browser/Node (fake transport only). Requirements #17/#3. No physical device, reset/connect orchestration, flash write/erase/eFuse, or full port claim.

Pinned upstream esptool-js 0.8.3 commit a7d2f6ff48eafa1a51b13986d9ea4a975e565912. Re-record actual original with existing tools and compare exact JSON hashes/contents:
- 5 register and 7 SYNC cases (rom baseline 99896366573cf21a75d2b66920432688cafa6649a8d572d1cae2d90d9f4f27cd).
- 8 security cases (security 9eb7690fc1ba05c12f777427e4f8c324d7a3e27d606f95171c24096a69d8283f).
- 12 identity and 3 cache cases (identity 02c2c16153e6adbc5141b7ef806aa6c6637bc8394c7a28236a4c1225409f61cb).

Architecture: pure Blood continuation drives operation selection, opcode, request data, 100ms SYNC timeout, eight matched replies, stub detection, 20/12-byte security fallback, cache selection, ID/magic/S2 routing, raw errors and secure-download tri-state. Browser JS supplies one command/reply at a time via the existing Blood session machine; read-only ABI action 6 starts the same matching state without flush/write. JS holds a per-transport exclusive transaction spanning all commands, marshals ABI metadata and awaits host effects. Security flag bits use the Blood export. No protocol fallback in JS.

A successful security result updates cache even if later identification fails. Failed refresh retains earlier cache as in native behavior. Cache belongs to one ROM wrapper/connection, explicitly clear on reset/reconnect/disconnect when generation is unavailable. If transport exposes a changing generation, cache invalidates before the operation, and an in-flight generation change aborts and invalidates. The wrapper rejects cache clear during an operation, direct transport use outside the session can still interfere. Cancellation suppresses fallback, cannot undo an already issued write.

Documented native-port differences preserved: no stub result from an incomplete SYNC, legacy magic without flags gives unknown (null), S2 observed security flag remains observed; inference method reported explicitly; unknown ID/magic carry raw unsigned value; error messages/types need not exactly match upstream JS but categories and I/O traces are replayed. This port has an object API, not upstream's concrete per-chip class instances. Browser frame bound remains 65535 bytes. Security and identity decisions do not authorize writes.

Historical RED log shows undefined machine before implementation. Native/VM machine tests cover SYNC state, retry, malformed state, read-only matcher and terminal action rejection. 44 async checks: 35 original scenarios (exact I/O order/bytes/timeouts/results and documented differences) + 9 edge cases (generation, overlap/cache clear, cancel, mid-operation generation, Streams end-to-end, wrong-op matching, failed-SYNC lock release, expired transaction, malformed ABI). Reproduce: build WASM then bash tools/evidence-run.sh rom-async bash tools/rom-async-ci.sh ../upstream. Chrome lane runs the same cases using local HTTP and compiled WASM, no hardware.

Exact committed candidate validation and CI/review follow.

Exact committed source candidate baa79374c80f21179bf881424c953433b4c3f24e (tree 34e879d9826902c0a09dab81a5ae31b49f4c3bbb) validation in fresh checkout: check/lint clean, 133/133 native, 80/80 pure VM, 133/133 UBSan, native+WASM rebuilt and hashed; 4/4 machine native and VM, 44 compiled WASM checks after re-recording the three upstream baselines byte-identically, prior 27/27 session checks and 13/13 serial, workflow YAML parsed. Local ASan returned 1 (LeakSanitizer under instrumentation), local Chrome returned 1 (wrapper exists but executable missing, child exit 127); failures retained and CI required. Verify all 14 per-command exact records using python3 tools/verify-rom-async-provenance.py. CI reruns original baseline and all gates against final head.
