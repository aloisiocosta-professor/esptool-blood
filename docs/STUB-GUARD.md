# Pure resident stub metadata and range guard

Implements only the structural metadata and overlap decision used by the original `ESPLoader.memBegin` for a resident software loader. Reuses `chip_profile` from #34; does not bundle or copy stub bytes, issue a command, load or erase RAM, connect to a device, or authenticate a payload. The caller must obtain target identity/status and independently verify the payload's SHA-256 and compatibility. Base64 decoding, byte-level authentication, memory-command planning, transport orchestration and physical testing are separate.

`metadata(chip, revision)` returns entry, text start and length, data start and length, and BSS start (fallback to data start when absent/zero). It validates ordered, nonwrapping address ranges, entry within text and no overlap between protected data/BSS and text. `check_lengths` compares actual decoded length counts to the declared metadata only. No checksum guarantee. Both typed functions fail explicitly.

`esp_stub_guard_check(chip_index:i32, revision:u32, resident:i32, offset:u64, size:u64) -> i32` (WASM i64 arguments require BigInt). Chip table index is documented in CHIP-PROFILES.md, not the ROM ID. `resident` must be 0 or 1; `revision=0` means default/explicit zero as in generic upstream selector. P4 generic selector uses legacy stub at nonzero revision <300, but original P4 instance's `getStubJsonPath` uses legacy at zero as well; no conflation. This module uses generic `getStubJsonByChipName` because `memBegin` uses it. E22 unpublished stub is reported missing when resident; when not resident an E22 ROM operation is not rejected by this particular overlap guard. That is not authorization to issue a RAM operation.

| Result | Meaning |
|---:|---|
|0|No overlap according to source's formula; not a proof of safe hardware address|
|-1|Unknown chip|
|-2|Resident chip lacks available stub metadata|
|-3|Address/length exceeds unsigned 32-bit field or end exceeds 2^32|
|-4|Overlap with resident BSS/data|
|-5|Overlap with resident text|
|-6|Invalid metadata|
|-7|Length mismatch (typed length API; not returned by interval check)|
|-8|Invalid resident selector|

The source uses `start < stubEnd && end > stubStart` even with a zero-byte range inside the interval. This behavior is preserved intentionally. Adjacent boundaries are accepted. End exactly 2^32 is allowed. 618 deliberate fail-closed differences versus 3,990 actual source fake-command cases: 606 end overflow and 12 remaining resident E22 unknown-metadata cases (3 more E22 cases already included in overflow). These are **not exact parity**; original behavior is retained in the corpus and each divergence counted. Additional six guards validate input domains. No hardware support claimed.
