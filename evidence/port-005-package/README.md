# PORT-005.2 — package contract and consumer harness

RED: the synthetic archive verifier tests were written before production; the original checkout had no `tools/release_package.py` and the test invocation failed with missing-file exit 1 (see red.log). The oracle is the standard Git tree implementation on an isolated fixture, independent SHA-256, strict manifest/archive validation, and compiled artifact smoke against known checksum/SLIP/packet fixtures.

The 14 synthetic tests cover exact Git tree including executable mode/order, deterministic ZIP, wrong trusted digest/commit/tree, altered member, extra/missing/traversal/duplicate entries and symlinks/compression, attribution/credential flags, format/tree checks, rehashed source forgery, malformed central directory, duplicate JSON keys, fresh verified extraction. No crafted archive is executed. CI separately compiles candidate native/WASM and validates a new local consumer copy; no release, device or public deployment.

Limitations and procedure: [docs/PACKAGING.md](../../docs/PACKAGING.md). Candidate evidence follows after an exact committed checkout; CI uses an independently named workflow and does not weaken the required protocol workflow.
