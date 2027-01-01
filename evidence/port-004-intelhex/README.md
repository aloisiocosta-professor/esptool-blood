# PORT-004.2 — Intel HEX parser
Refs #19 and #4. Apache-2.0 behavioral port of [pinned upstream Intel HEX parser](https://github.com/espressif/esptool-js/blob/a7d2f6ff48eafa1a51b13986d9ea4a975e565912/src/image/intelHex.ts) (Espressif Systems and contributors). Tests generated from actual upstream public parseIntelHex, no copied firmware binary, no access to hardware.

## Contract and bounds
esp_proto.intelhex.parse_hex([u8]) -> Vec<Region> fails { HexError }. ASCII HEX text, optional leading UTF-8 BOM and ASCII whitespace on record edges, CR/LF/CRLF, records types 00–05, checksum and declared length validated before processing. Output ascending contiguous sparse regions, only explicitly present data; last record wins duplicate addresses (upstream semantics). Segments sharing a 4 KiB erase sector rejected. Addresses are absolute unsigned u32 and checked before packing; no sector/address arithmetic wraparound. Parser ignores valid start-address records as upstream does.

Bounds: 16 MiB input, 4 MiB decoded data **including duplicate writes**, 4096 output regions, maximum 255 data bytes/record. Sort packed address/order/byte in u64; no allocation proportional to absolute address or gaps. No flash geometry compatibility, signatures, physical suitability, or permission implied. Parsed high offsets still require separate chip-specific flash validation.

FFI esp_intelhex_parse(input_ptr,len,output_ptr,capacity) returns positive encoded byte count: little-endian u32 region count, then each u32 address, u32 length and exact payload. Upper bound 4,227,076 output bytes. Errors leave output unchanged: -1 InputLimit, -2 DataLimit, -3 RegionLimit, -4 RecordSyntax, -5 RecordLength, -6 Checksum, -7 RecordType, -8 RecordShape, -9 MissingEof, -10 AfterEof, -11 AddressOverflow, -12 SectorOverlap, -13 ShortOutput. The host must supply valid nonoverlapping buffers of the declared lengths.

## Evidence
Actual upstream baseline of six source-test cases, additional negative/edge cases and 64 deterministic generated cases (LCG seed 0x18e5ca5e), recorded with both string and encoded byte input. 94 total: 85 parity matches + 9 explicitly intended differences. These differences are not counted as parity:
- Missing EOF (2 cases) now rejected rather than silently accepting partial file.
- Malformed EOF, base-record offset, and start-record length/offset rejected (3 cases), matching stricter shape checks.
- Two high unsigned addresses parsed correctly instead of JS signed bitwise negative-address error; crossing u32 address space rejected (3 cases).
- Non-ASCII Unicode whitespace rejected rather than JS trimming (1 case).

No unexpected differences in the recorded corpus. Synthetic resource cases assert input/data/region caps and short output/no mutation separately, not compared to original. Error strings/line-number diagnostics are replaced by typed errors (not byte-identical). Case generation and replay are deterministic: bash tools/evidence-run.sh intelhex bash tools/intelhex-ci.sh ../upstream. Baseline SHA256 eb3777a600c357cee8df8b99b1e5fdebc3acfc85b06feca6bdeeda2ef7aeaf09. Historical RED records compiler refusing missing function before implementation. 99 native and 99 pure VM tests passed on working tree; native and compiled WASM in Node each ran all 94 fixtures and four boundary checks. Exact committed candidate revalidation follows, CI requires sanitizers. No physical firmware writes, binary ESP image parse, base64 stub decode, flash orchestration or full API parity yet.

## Exact committed candidate
Clean checkout 789c2b6f3dcce6457605b848b663f5078a776eb7 (tree 07c602ded8799b30402074b7791f25be3f7804b6), compiler Blood 0.0.30 pinned, 5 invocation manifests; differential wrapper native 99/99, VM 99/99; 94+4 native ABI and 94+4 WASM/Node checks, 85 parity and 9 specified differences each; targeted UBSan 99/99, full native suite 228/228, workflow YAML parse pass. Local ASan failed on LeakSanitizer fatal error under ptrace, preserved nonzero exit; CI must establish its own ASan pass. Verify records with python3 tools/verify-intelhex-provenance.py. Evidence-only follow-up, no new production code.
