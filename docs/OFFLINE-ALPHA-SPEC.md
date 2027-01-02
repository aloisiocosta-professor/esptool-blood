# Offline checksum alpha — acceptance and architecture specification

**Spec ID:** PORT-005.2-OFFLINE-ALPHA / **revision:** 1.1-draft / **target:** `v0.1.0-alpha.1` (proposed, not released)  
**Baseline:** `develop` commit `16033d5aa86738e79f19550e7d6dfa287bd4086f`; upstream [esptool-js 0.8.3](https://github.com/espressif/esptool-js/tree/a7d2f6ff48eafa1a51b13986d9ea4a975e565912).  
**Trace:** [#28 release/distribution](https://github.com/aloisiocosta-professor/esptool-blood/issues/28), [#27 API parity](https://github.com/aloisiocosta-professor/esptool-blood/issues/27), [#29 eventual physical evidence](https://github.com/aloisiocosta-professor/esptool-blood/issues/29), [release gate decision](https://github.com/aloisiocosta-professor/esptool-blood/issues/28#issuecomment-8305378986).

## 1. Product decision and boundaries

The first proposed delivery is deliberately **smaller** than the earlier experimental package: a generic, offline, checksum-only library for synthetic byte sequences. It is not an ESP programming utility. The remainder of the port stays open and tracked separately. This specification neither approves the implementation nor authorizes a release. All requirements below are pending evidence on the exact release SHA.

| Dimension | In scope | Explicitly outside scope |
|---|---|---|
| Domain | Reuse candidate's independently validated pure Blood checksum functionality with a separately bounded API | SLIP, packet codec, image parsers, any serial/device/session API, USB/WebUSB/Web Serial, SPI, ROM, flash, stub, compression, firmware operations, hardware access |
| Runtime | Linux x86-64 native shared library and WASM, pending real build and smoke evidence | Windows/macOS native, Android, broad public API compatibility, browser/physical support claims |
| Data | Caller-supplied synthetic bytes, local computation, deterministic documented output | Physical devices, real firmware, network/filesystem I/O in checksum function |
| Distribution | Separately built, minimal allowlisted ZIP after verification | Existing broad experimental package, entire repository source bundled into ZIP, hidden executable or extra member |

The checksum is a correctness/compatibility demonstration, not cryptography, authentication or a firmware-integrity signature. An SHA-256 digest identifies package bytes only; independent provenance and the source/reviewer identity provide trust context. No device should be connected or used to try this alpha.

## 2. Logical architecture

```mermaid
flowchart LR
  A[Local synthetic bytes] --> B[Minimal checksum API]
  B --> C[Pure Blood checksum]
  C --> D[Deterministic result]
  E[Exact reviewed source and pinned toolchain] --> F[Isolated native / WASM builds]
  F --> G[Six-member package]
  H[Independently trusted digest and commit/tree] --> I[Read-only verifier]
  G --> I
  I -->|Integrity verified and source trusted| J[Isolated offline consumer smoke]
```

- **Boundary A:** input/output protocol, length units, supported range, empty behavior, error handling and exact output representation are candidate-specific; freeze the exact native and WASM signatures in the tested release README after independent review. No unverified ABI, command or symbol is promised here.
- **Boundary B:** pure computation only. Inspect the final artifact import/export tables and transitive native linkage. Public callable exports must be limited to the checksum and any narrowly documented necessary memory/runtime interface. Reject unaccounted exports, host capabilities or device dependencies; standard runtime support must be separately documented and justified. An API disclaimer is insufficient proof of isolation.
- **Boundary C:** package build starts at a clean committed SHA, with file/tool provenance and independently reviewed source dependency closure; it must not silently fall back to the broad protocol library or reuse an unrelated binary. Compiler, linker versions and hashes come from actual build evidence, not assumptions.
- **Boundary D:** the verifier never loads or executes the package. Offline smoke is a separate step, performed only on independently trusted exact artifacts and using synthetic inputs. Consumer should be isolated without network or attached device access.
- **Boundary E:** no widening of scope without a new specification revision, candidate review and tests. Retention of unrelated candidates remains unchanged.

## 3. Distribution contract — schema 1

Exactly six **flat, case-sensitive regular file names**, each non-empty, no directory, link, duplicate, extra file or alternate path:

| Member | Purpose | Maximum uncompressed size |
|---|---|---:|
| `README.md` | User instructions, exact tested interface, supported platform and limitations | 1 MiB |
| `LICENSE` | Applicable license text | 1 MiB |
| `NOTICE` | Upstream and dependency attribution, license obligations | 1 MiB |
| `manifest.json` | Package identity and content integrity metadata | 64 KiB |
| `checksum.wasm` | Isolated WASM checksum artifact | 32 MiB |
| `libchecksum.so` | Isolated Linux x86-64 shared library | 32 MiB |

Maximum complete ZIP download: 64 MiB; maximum sum of uncompressed member sizes: 64 MiB. All members must have positive byte counts. These are conservative fail-closed policy ceilings, not measured artifact sizes or promises about output capacity. If a legitimate artifact exceeds a limit, revise the spec transparently; never silently disable a bound.

Canonical ZIP profile: ZIP_STORED only (no deflate), sorted ASCII names lexicographically, timestamp 1980-01-01 00:00:00, Unix creation system (3), regular Unix mode 0644, deterministic ZipInfo default versions and flags (no encryption), no ZIP64, no comments or extra fields, no prefix/suffix, no padding and no unknown metadata. Reconstruct the canonical entire archive from admitted member bytes and require byte-for-byte equality; checking only central-directory entries is insufficient. Canonicality applies to the ZIP container: manifest JSON formatting need not be canonical, but must meet strict schema and parsing requirements.

Manifest schema 1 is a UTF-8 JSON object with exactly these fields:

```text
{
  "schema": 1,
  "commit": "<40 lowercase hexadecimal characters>",
  "tree": "<40 lowercase hexadecimal characters>",
  "files": [
    {"name": "<one of the five non-manifest member names>",
     "size": "<integer byte count>",
     "sha256": "<64 lowercase hexadecimal characters>"}
  ]
}
```

The displayed angle-bracket placeholders are a schema illustration, not a valid manifest; `size` is a positive JSON integer, not a string. Schema `1` identifies the manifest format, **not** SemVer release identity. Check the actual release version/tag against the expected final main SHA in OA-10/R4–R5. `files` must contain exactly the five non-manifest names once each. No self-hash entry for the manifest. The verifier checks actual ZIP bytes against a separately trusted outer SHA-256 and separately expected commit/tree, then validates schema, membership, exact sizes and every content digest. Reject malformed JSON (including duplicate object keys), invalid paths, modes, encryption, noncanonical archive bytes, identity or digest mismatch and policy limit violations; no extraction or execution on failure. Integrity is necessary but not sufficient: a structurally valid ZIP does not establish that its binary actually implements the documented API, contains no secrets, or has valid licensing.

Record actual build-tool versions and binary hashes, source dependency closure, build commands and independent review in the external release evidence. The intentionally minimal manifest is not a signature, SBOM or source offer; verify obligations for every included dependency and make required notices/source available before publication.

## 4. Acceptance matrix (design, not test results)

| ID | Acceptance criterion | Evidence to attach |
|---|---|---|
| OA-01 | Freeze upstream and exact candidate; reproduce existing checksum baseline using documented synthetic cases | Baseline SHA, actual expected/observed results, tool versions, source closure |
| OA-02 | A regression test fails before missing capability/correction, then passes after minimal implementation | Preserved RED and GREEN logs with exact commits and exit status; if no prior candidate, show failing independent expectation |
| OA-03 | Native and WASM agree with independent checksum oracle on synthetic small, empty, nonzero and boundary/invalid inputs according to frozen API contract | Per-case fixture IDs, lengths, expected/observed outputs or errors, deterministic fuzz seed, differential summary |
| OA-04 | Reject ambiguous/invalid buffers or lengths according to the reviewed ABI; no silent wrap/uncaught crash | Negative cases and applicable sanitizer/guard logs; record any unsupported gate explicitly |
| OA-05 | Artifacts compile via pinned toolchain, actual imports/exports and native linkage match the allowed scope; no device or broader protocol symbols/capabilities | Fresh build receipt, compiler/linker SHA-256/version, inspection outputs and independent source review |
| OA-06 | Canonical archive has only six allowlisted positive-size files; rejected cases cover extra/duplicate members, traversal, links, invalid Unix mode, encryption, wrong identity/schema version, digest/size mismatch, missing license/manifest, aggregate and member limits, unsupported compression, prefix/suffix/padding, noncanonical order/timestamp/metadata | Verifier harness RED/GREEN and exact candidate test output |
| OA-07 | Separate clean consumer verifies actual downloaded artifact against independently trusted identity and digest before isolated offline smoke | Actual transfer/build provenance, member and outer hashes, native/WASM smoke logs |
| OA-08 | README accurately documents tested interface/platform, sample synthetic input and verified output; no hardware or API parity claim; licenses reviewed | Documentation consistency check against exact binaries/tests, NOTICE/license review |
| OA-09 | Required CI and feature gates pass for candidate SHA, independent reviewer confirms only accepted scope/no outstanding findings, protected integration | Run IDs/conclusions, review identity and exact SHA, resolved threads, final main CI |
| OA-10 | Expected SemVer release tag resolves to exact final main commit; tagged version actually downloadable by independent consumer; SHA-256/provenance and smoke result match final main commit; release notes describe limitations | GitHub Release asset ID, exact tag and ref SHA, independently observed digest, commit/tree, verification receipt, status of publisher signature |

Statuses are `PASS`, `FAIL`, `BLOCKED`, or justified `N/A`; no absence or canceled CI is a PASS. Record actual test commands, seed, environment and result under the exact candidate. These are planned requirements, not executed tests. No "100% parity" inferred from any subset.

## 5. Release gates and ownership

| Gate | Accountable discipline | Release evidence |
|---|---|---|
| R0 | Architecture/product | Freeze this scope and exact interface, SemVer/changelog and requirements; do not accept an artifact outside OA-01–10 |
| R1 | Blood developer / independent QA | RED/GREEN, oracle comparison, native/WASM runtime evidence and review of dependency closure |
| R2 | DevSecOps / independent consumer | Strict allowlist, integrity and license review, artifact identity, independent clean build/consumer; prove the narrower package differs from existing broad ZIP |
| R3 | Integration coordinator | Feature PRs into develop, exact protected develop→main PR, all required checks and independent review, postmerge CI |
| R4 | Release manager | Create expected SemVer tag at final main SHA and verify ref, prerelease notes/assets/manifest/checksums, truthful signature/provenance status |
| R5 | QA / release management | Independently verify SemVer tag/ref and actual Release download, independent isolated smoke, evidence/links and correction procedure |

No merge, tag or release if a required gate is missing, a review is outstanding, or composition does not meet this spec. The existing broad ZIP remains non-release evidence; do not ship it as the checksum alpha. Do not bypass retained reviews or change protection rules. Hardware work is separate under #29 and requires the appropriate specific authorization. This planned alpha cannot close #27 or the entire #28 epic.

## 6. Guia rápido para o usuário (português)

**O que você poderá fazer?** Comparar resultados de um cálculo de checksum com dados sintéticos, inteiramente offline. A biblioteca é uma pequena parte experimental do objetivo de portagem, não um utilitário para o ESP32.

**O que precisa saber antes de baixar?** A versão é apenas proposta. Quando publicada e validada, o arquivo terá seis itens descritos acima. Confira se o identificador da versão e o SHA-256 publicados correspondem ao pacote e se a documentação da própria release informa o ambiente realmente testado. Não confie apenas no hash vindo do próprio ZIP. Não execute se a origem for incerta, se a verificação falhar ou se o arquivo contiver itens adicionais.

**Como testar?** Depois da confirmação do ambiente e do contrato de API, a release deverá fornecer exemplo reproduzível com bytes sintéticos e respectivos resultados esperados nos dois formatos. Comandos exatos, símbolos e valores serão fornecidos a partir do teste real do pacote final; esta minuta não inventa um comando nem promete uma ferramenta executável. Não conecte dispositivo, não selecione firmware e não tente escrever na placa com este componente.

**Se falhar:** interrompa o uso, registre a versão, ambiente, digest e saída do teste sintético na issue #28, sem dados privados ou firmware. O coordenador deve declarar NO-GO ou marcar a versão afetada como não recomendada, publicar uma correção com nova versão somente após os gates e preservar a rastreabilidade; não sobrescrever silenciosamente a tag ou o artefato, nem alegar proteção contra todos os erros.

## 7. Risks and change control

| Risk | Mitigation and observable signal |
|---|---|
| Broad ABI accidentally shipped | Enforce exact canonical package profile plus binary/source scope review; any unmatched import/export/linkage blocks |
| Unsigned package mistaken for authenticated | Document provenance/unsigned status and independently trusted digest; no cryptographic publisher claim |
| False parity or hardware inference | Scope labels on README/release notes/metrics; #27 and #29 stay open |
| Test and release SHA mismatch | Record exact commit/tree, producer/consumer and final main SHA; any mismatch blocks |
| Resource or archive abuse | Fixed member and aggregate bounds, canonical archive comparison, negative tests, no untrusted execution by verifier |
| Unreviewed licensing | Review dependency-level license/NOTICE obligations and source availability before release |

**Review checklist:** scope and exclusions frozen; exact signatures and limits documented; import/export/dependency evidence attached; independent baseline and actual test results present; six-member canonical archive and manifest verified; documentation reflects actual runtime; logs/hashes and licensing retained; no review/protection bypass; no physical functionality or claim; candidate SHA identity unchanged. Sign off separately on spec, implementation, packaging, CI and published delivery. Any semantic change increments this spec revision and triggers re-review.
