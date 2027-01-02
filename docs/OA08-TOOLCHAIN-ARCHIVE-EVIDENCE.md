# OA08 – observed toolchain archive evidence (02 Jan 2027)

Status: **partial evidence, distribution remains BLOCKED**. Scope: the generic offline checksum qualification only. No release, device functionality or other runtime is evaluated. This document is not a legal clearance, SBOM, or product license.

## Exact identities

- Built candidate: `adb38e65198f5d919175e4b8b03e1fea81c04f3d`, tree `10d0c3a95bb87a49e0d198ac133c9efed19efc0d` (producer [165106444522](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53313721262/job/165106444522), consumer [165106746212](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53313721262/job/165106746212)).
- [Exact build script](https://github.com/aloisiocosta-professor/esptool-blood/blob/adb38e65198f5d919175e4b8b03e1fea81c04f3d/tools/offline_alpha_integration/build.sh), blob `1f9d08997921a1ec02c0fdcf6a635b0a43a58cef`.
- Independently streamed [official Blood 0.0.30 Linux x86-64 archive](https://github.com/anomalyco/blood/releases/download/v0.0.30/blood-0.0.30-linux-x86_64.tar.gz) into memory, hashed before inspecting TAR, no extraction to disk and no execution. Actual 136224757 bytes, SHA256 `634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab` matches pin. 118 TAR members, 97 regular files. Top-level member counts including directories: share 57, std-store 55, blood 1, blood-dev 1, LICENSE 1, README.md 1, THIRD-PARTY-NOTICES.md 1, UNICODE-LICENSE.txt 1. No produced checksum binary was downloaded or uploaded.

## Verified archive members

The standard-store path prefix is `std-store/k2-std/d2878eb7f1af82bce7018f8df887b4ccb79f35b2c8ab81e281d2d303e48090c2fccd83bb7d/`. Runtime/archive names are listed by basename; complete paths are discoverable from the verified TAR.

| Member | Bytes | SHA256 |
|---|---:|---|
| blood | 50794528 | 40aa10632fa7fbcbbbd40fef9c830db6f9e4e7b67546ec5d76a7f82db5a077d4 |
| blood-dev | 7073032 | 948ad17f91f29e1e4888ad1f4150db68e8416aad6b699172f740f14f30eb3b26 |
| libblood_rt_dev-ae014ebbafdf437f813a7b2487e87a23a496275b764539054287d7b030b58bc1.so | 4463176 | 2a935c3c505582d7d8ee417c52275b8044ec258bfdd8493cd6281b1b6fa7e52a |
| libblood_std-1593153573f9e2c1a5d1a349257305945313d936669ad694f883dd5fcdbffdae.a | 7874716 | d90b0a71b9fffcf99e306e19ff641982c28864e52d53ca0bddf55c24f9d67b63 |
| libblood_std-dbb3f5d5b32a5fbe7d6cf3d7be0c866cc68268ed85a5b77547fbc1d5baa94d80.a | 13656210 | 38858ecf17cdcc83684cf94224494bb9d449f5022b5e87058b97925d8fc27114 |
| libblood_std-94c9bd9b504735a8fb2215381dad52f3e3d2c7307238e121b1344ce8cdd3e954.a | 7774624 | cf0bb297f7cfaa6a9ad63fcb4062ff3f6003ab93923d8695e1207d6362dfb614 |
| libblood_std-31bc7868bb88c9137cf37c10e315b97a19315bc368fd1f7e6c1598ac3fdd0ba4.a | 7892768 | 5d301a4ee29a506cd32f7691e062c8f28576a9e1f2ece066f31377b673ba9701 |
| std.sources | 6153311 | 431a39b52aa98e5b59acd26669e900f88d4be9b20c90dcbd25c62b22749ae14d |
| LICENSE | 1064 | b1fe69afe2f6fe0884efc8936dab69bbdf3a319b3828a965ee1304fbd6a60021 |
| THIRD-PARTY-NOTICES.md | 28216 | 0be1dcd249c70068ec305d9ce9412d53a1934e66acb0cf0da09eec11f6a68f50 |
| UNICODE-LICENSE.txt | 1995 | e7a93b009565cfce55919a381437ac4db883e9da2126fa28b91d12732bc53d96 |

The archived MIT license identifies Copyright (c) 2026 Anomaly. The included third-party notice explicitly describes incorporated or derived third-party works and identifies source files. It lists Unicode, notcurses, Project Wycheproof, Zstandard, libdeflate, Ghostty, musl, FDLIBM, Brotli, image-rs, tree-sitter-javascript, jsdiff, OpenCode, OpenTUI, Żmij, Dragonbox, 1BRC, Zoekt, wayland-protocols and wlr-protocols. **The archive itself contains these notices; their applicability to the compiled checksum output is not proven.**

## Evidence / obligation matrix

| Component | Observed evidence | Output incorporation | Distribution conclusion |
|---|---|---|---|
| Isolated checksum source | Three allowlisted exact Blood files, root Apache-2.0 license, pinned [upstream Apache-2.0](https://github.com/espressif/esptool-js/blob/a7d2f6ff48eafa1a51b13986d9ea4a975e565912/LICENSE) | Actual build from these sources observed | Retain applicable attribution/license and verify upstream NOTICE obligation |
| Blood compiler and standard/runtime | Actual hash-matched archive, included MIT and third-party notices, four native static archives and one development runtime shared object exist | Executed compiler hash matches archive, but selected objects/members in output unknown | Cannot infer all or none embedded; use exact object closure and retain applicable terms |
| LLVM/CRT | CI uses clang 19 and wasm-ld 19; [compiler-rt license](https://github.com/llvm/llvm-project/blob/llvmorg-19.1.1/compiler-rt/LICENSE.TXT) Apache-2.0 with LLVM exceptions | Exact linked members/CRT input unknown | Determine actual contributing objects and their licenses, not just package license |
| Linux dynamic linkage | Consumer log reports libc.so.6 and ld-linux-x86-64.so.2 NEEDED | Dynamic names observed, not shipped system library copies; no static conclusion | Do not claim these files redistributed; establish static startup/runtime contributions |
| WASM runtime | Exact compiled output compared and import/export check observed | Runtime object origin and embedded contributions unknown | Map actual contributing inputs before release |

## Reproduction (read-only archive inspection)

Run this in a controlled environment with enough RAM and network access. It executes only Python standard-library inspection; TAR binaries are not executed or extracted. Only the already-pinned official compiler archive is requested. Re-check the pin before opening the TAR.

```bash
curl -fsSL --max-time 120 https://github.com/anomalyco/blood/releases/download/v0.0.30/blood-0.0.30-linux-x86_64.tar.gz | python3 -c 'import sys,hashlib,tarfile,io,collections; b=sys.stdin.buffer.read(); h=hashlib.sha256(b).hexdigest(); assert h=="634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab"; t=tarfile.open(fileobj=io.BytesIO(b)); a=t.getmembers(); print(len(b),h,len(a),sum(x.isfile() for x in a)); print(collections.Counter(x.name.split("/")[0] for x in a)); print("\n".join(str((x.name,x.size,hashlib.sha256(t.extractfile(x).read()).hexdigest())) for x in a if x.isfile() and (x.name in ["blood","blood-dev","LICENSE","THIRD-PARTY-NOTICES.md","UNICODE-LICENSE.txt"] or x.name.endswith((".a",".so","std.sources")))))'
```

## Remaining exact blocker

No previously retained linker map, link-input list or binary object attribution establishes which Blood runtime/standard archive members, LLVM and native CRT inputs contribute to the two final binaries. This archive receipt resolves the formerly missing pinned archive inventory and locates the real third-party notices, not the actual output closure. The exact build receipts and final output hashes are necessary but not sufficient. Before distribution, collect the exact closure (including embedded runtime objects and applicable source/attribution obligations), decide conservatively when evidence is incomplete, and independently review updated NOTICE/license. Existing acceptance gates remain unchanged, with no permission to publish either binary or a broad product. Refs #28.
