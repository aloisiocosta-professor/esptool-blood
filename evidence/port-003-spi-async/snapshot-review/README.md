# Independent review correction: snapshot and reentrant lock

Parent exact candidate 14f7d333bb76c6b23aca843e37c695bf3ce9d32a.
The prior manifest remains the exact historical receipt; this review supersedes
only tools/spi-async-adapter.mjs and tools/spi-async-replay.mjs, with updated hashes.
No Blood source, production package, FFI, web, workflows, or hardware changed.

RED: actual compiled WASM under Node 24.24.0, spoofed own .slice returned
the original args. First S3 read 1610620952, change chip after await redirected
second read to 1072963620 instead of 1610620960. Synthetic provider rejected the
mismatched read and retired (1), no writes (0), exit 1. Independent
reentrant accessor triggered nested run during prior .some validation, two
read effects observed, no writes; exit 1 (red-reentrant.log).

GREEN: acquire busy latch before touching caller properties, with finally
only for owning invocation. Copy exactly eight own data descriptors into dense
owned array, validate copied u32 scalar values and freeze; reject holes,
inherited values, accessors and invalid scalars. No caller .some/.slice,
species or iteration hook. Proxy descriptor trap may execute user code; the
lock is already acquired, nested run rejects, no extra register effect.
The original redirect now completes full correct S3 trace; accessor not
invoked, zero effects, rejected; malicious .some, holes and short array
rejected before any effect; subclass species and method traps not invoked;
proxy reentrancy rejected while outer retains lock. Existing typed pre-read,
generation verification, retire-on-disconnect and fail-stop behavior pass.

Reproduction: bash tools/spi-async-ci.sh with Blood 0.0.30 / LLVM19.1.7 /
Node24.24.0. RED logs are prior adapter with newly added cases, not final.
GREEN repeats all 70 original traces, 1040 effects, 39 injected typed failures,
26 cancellation/generation interruptions, 256 size codes and existing bounds.
WASM SHA unchanged (114fd5219a23b3c68e57c2878623b861b9dfcb1672bef6ffa9fb0ce568a5fcd4).
Async mock only; global shared ROM/stub transaction gate is still required
for production integration. No PR or merge.
