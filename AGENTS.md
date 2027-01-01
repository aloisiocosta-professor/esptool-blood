# Development and evidence
- Preserve upstream Apache-2.0 attribution and pinned commit; do not claim full API compatibility.
- Spec-driven per issue: baseline -> failing regression -> minimal Blood implementation -> differential replay -> independent review -> CI. Keep source hashes, cases, logs, exit status and limitations.
- No JS fallback masquerading as Blood. JS host boundary only; test executable WASM.
- GitFlow feature/* -> develop -> main, Conventional Commits, SemVer; approval before each merge. Do not bypass checks. No tag/release for an unvalidated candidate.
- Use synthetic test data; all physical flash writes, erasures and eFuse changes require explicit hardware test authorization.
- Report stages independently: source, compilation, tests, browser, physical result.
