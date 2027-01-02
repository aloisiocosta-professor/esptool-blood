# CI provenance Stage C — one real inventory artifact, no gate promotion

Issue #55. Historical observation of PR #58 head `88d41041b2ab573fdc72069a5a18c02005863351`, base `e7170858da951307c2562dfbb22139ba87cc246d`, PR checkout `99c1769c73ab3d7be205d226f9f04e9f818c4573`, tree `536e80b881da76b0d24ab4c97bd5fdb5cb77a659`. Actual Git objects fetched independently: PR checkout parents are ordered (base, head), checkout and head trees are identical; develop merge `c3926bb08ce32783a4bd297c31a239fa7f9523b5` shares that tree.

## Observed result

- Authorized GitHub connector artifact metadata: [run 53224409585](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53224409585), [artifact 18436095355](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53224409585/artifacts/18436095355), name `ci-inventory-stage-a`, 13,765 bytes, SHA256 `01f300bd37468e69d62c449cfdf925ad4df3fe08e41d1228380868192f98043e`.
- The authorized connector returned a reusable signed HTTPS file reference. Its actual archive bytes were materialized with narrow approval and hashed; size and SHA exactly matched artifact metadata. No extra credential retrieval. No signed URL, credential, archive or raw job log is committed.
- Seven exact bounded ZIP members, no extraction; member sizes/digests in report. The recorded checkout proof equals independently fetched Git tree/parents and candidate SHA. Candidate inventory and historical reconciliation report bytes are identical to tracked files. Inventory SHA256 `44df01809853cd30f85b9ef7a29d7f51025d6eeb3bcbf50daad4dc2a52467b77` (19 workflows,20 jobs); historical #56 report SHA256 `de160dde7795a7f58851ffc0b851057954389504a67fee81f7968d67bb61e168`. The latter retains its **offline-observation, merge_authorized=false, actual_artifact_bytes_verified=false** status for #56; it is not retrospectively altered by this #58 byte verification.
- Authorized connector returned 12 PR / 12 push run records, successful metadata. PR changed-file list has 19 files, independently matched to Git diff; none match seven positive path-filtered workflow definitions. The restricted simple-glob classifier identifies 12 observed-and-expected PR workflows and seven path-filter-consistent absences. No absence is marked PASS. Push before/after event diff was not available, so the 12 observed push records do not imply a complete expected-push set. Query scope was captured explicitly because connector normalized rows omit raw head/event fields. This is not GitHub's authoritative internal trigger engine, and the probe declines unsupported filters and file-list limits.
- Tests: initial missing-module RED exit 1; GREEN 14/14 including bad digest/size, expired/wrong head, duplicate/unexpected member, forged proof, wrong ancestry, differing inventory/report, filter absence, unsupported and file-list limit. Logs normalize local runtime paths. Python 3.12; exact Git head cited above. No project workflows, gates, trigger filters, protections, protocol or hardware changed.

## Reproduce

Obtain the exact historical ZIP through the user's authorized GitHub artifact download (expiry and permissions still apply); independently fetch the public Git commit objects above. Do not store signed URLs. Then run:

`PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests/ci_provenance -v`

`python tools/ci-artifact-probe.py --archive /path/to/downloaded.zip --observation evidence/ci-provenance/pr58-connector-observation.json --repo-root .`

`sha256sum -c evidence/ci-provenance/manifest.sha256`

The actual archive was inspected, not an invented ZIP. Future replay of observation JSON alone is not authenticated. This result is digest-to-content and contextual metadata verification for **one** artifact, not trusted execution attestation for every job, artifact, or candidate. The tool always returns merge_authorized=false; Stage C completeness, signed/API provenance, and any efficiency pilot remain pending. No gate or branch rule change.
