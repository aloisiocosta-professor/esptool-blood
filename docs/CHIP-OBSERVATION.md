# Stable-register observation decoder (experimental)

Three chip families only: ESP32, ESP32-S3, ESP32-C3. Pure Blood, based on the original ROM methods operating against a stable snapshot, not direct readReg I/O. No mutation of eFuse, flash, USB, or other device state. Snapshot inputs are application observations or synthetic fixtures, not trusted device identity. Must acquire actual register data separately; unsupported or missing data cannot establish a physical feature.

Public Blood methods in esp_proto.chip_observation use bounded slice of 8-byte little-endian register records: address u32, value u32. Maximum 64 records, no duplicates, no silent fallback if required address absent. Any missing read produces typed MissingRegister(address), duplicate produces DuplicateRegister(address), invalid slice length MalformedSnapshot. Other families UnsupportedChip. Explicit method distinction: ESP32 and C3 legacy getChipRevision; S3 and C3 major/minor getters; ESP32 major/minor and S3 legacy revision UnsupportedMethod.

ABI: esp_chip_observation_query(chip_index:i32,kind:i32,baud:u32,words:[u8],out:[u8]) -> i32. Indices from CHIP-PROFILES table: 2 ESP32, 4 S3, 6 C3; others unsupported. Native slice pointer + u64 length, WASM linear memory pointer + length. Caller provides valid buffers. Values returned as number of bytes written; negative errors never write output. Text is raw ASCII without NUL. Feature list encoded in original order, LF delimiter, no trailing LF; leading spaces significant. Numeric values 4 bytes LE.

| Kind | Result |
|---:|---|
|0|Chip description|
|1|Feature list|
|2|MAC string|
|3|Crystal MHz 4 bytes + warning boolean byte; baud argument matters for ESP32|
|4|Package version|
|5|Original legacy chip revision (ESP32, C3 only)|
|6|Major version (S3, C3 only)|
|7|Minor version (S3, C3 only)|

-1 unsupported chip/method, -2 insufficient output, -3 malformed snapshot, -4 duplicate register, -5 missing required register. Error addresses available in typed Blood API only. No claim of original asynchronous read-sequence parity; original repeated read traces preserved in evidence and candidate only matches stable-snapshot results. See evidence/port-004-chip-observation/README.md.
