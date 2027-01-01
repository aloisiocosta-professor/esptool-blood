# PORT-005.2 — package contract and consumer harness

RED: the synthetic archive verifier tests were written before production; the original checkout had no `tools/release_package.py` and the test invocation failed with missing-file exit 1 (see red.log). The oracle is the standard Git tree implementation on an isolated fixture, independent SHA-256, strict manifest/archive validation, and compiled artifact smoke against known checksum/SLIP/packet fixtures.

The 14 synthetic tests cover exact Git tree including executable mode/order, deterministic ZIP, wrong trusted digest/commit/tree, altered member, extra/missing/traversal/duplicate entries and symlinks/compression, attribution/credential flags, format/tree checks, rehashed source forgery, malformed central directory, duplicate JSON keys, fresh verified extraction. No crafted archive is executed. CI separately compiles candidate native/WASM and validates a new local consumer copy; no release, device or public deployment.

Limitations and procedure: [docs/PACKAGING.md](../../docs/PACKAGING.md). Candidate evidence follows after an exact committed checkout; CI uses an independently named workflow and does not weaken the required protocol workflow.

## Exact source candidate and observed Actions artifact

Candidato limpo `2d289d31b84a45378f210e55119029c6aef41188`, tree `2431cbea599a513393f26044ffe623b783a7ca22`: four per-command manifests in provenance/, 14 tests, YAML parse, clean source copied and native/WASM built, deterministic ZIP for fixed bytes, checksum/SLIP/packet from actual unpacked artifacts, independent rehash of 377 members plus embedded/external manifest equivalence. Local manifest and artifact summary retained; no ZIP or native binary committed. Verifier: `python3 -B tools/verify-package-provenance.py`.

Initial exact-head Actions [53181232755](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53181232755) passed all package steps, [Actions package artifact 18418850311](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53181232755/artifacts/18418850311) generated. CI WASM hash matched local, while native hash differed (actual hashes in initial-ci-artifact-observation.json); this is expected to remain an unresolved cross-environment reproducibility limitation, not a claim of a reproducible native binary. Observations were obtained from exact CI job logs and artifact metadata.

An additional downstream Actions download/consumer job is proposed in this follow-up; it verifies the download using the producer hash and separately checked-out candidate source identity. Its actual evidence belongs to the final head CI, not the earlier local or CI snapshot. No release/tag/Pages, no hardware.

Review follow-up: [actual central directory preflight](review-fixes/README.md) reproduces and fixes the case where a forged low EOCD count did not prevent ZipFile allocating actual record objects. The suite now contains 16 tests; the earlier 14-test local and initial CI results remain historical evidence. The new parser bounds actual records before allocation and adds truncated-record regression.
