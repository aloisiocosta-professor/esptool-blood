# Stable-register observation decoder (experimental)

Eight chip families only: ESP32, ESP32-S3, ESP32-C3, ESP32-C2, ESP32-C6, ESP32-H2, ESP32-H21, ESP32-H4. Pure Blood, based on the original ROM methods operating against a stable snapshot, not direct readReg I/O. No mutation of eFuse, flash, USB, or other device state. Snapshot inputs are application observations or synthetic fixtures, not trusted device identity. Must acquire actual register data separately; unsupported or missing data cannot establish a physical feature.

Public Blood methods in esp_proto.chip_observation use bounded slice of 8-byte little-endian register records: address u32, value u32. Maximum 64 records, no duplicates, no silent fallback if required address absent. Any missing read produces typed MissingRegister(address), duplicate produces DuplicateRegister(address), invalid slice length MalformedSnapshot. Other families UnsupportedChip. Explicit method distinction: Legacy getChipRevision for ESP32, C3, C2, C6, H2, H21, H4; major/minor getters for S3, C3, C2, C6, H2, H21, H4; ESP32 major/minor and S3 legacy revision UnsupportedMethod. C2 inherited major/minor offsets differ from its legacy package/revision offsets; H2 legacy revision inherited from C6; H21/H4 legacy revision combines their major and minor values.

ABI: esp_chip_observation_query(chip_index:i32,kind:i32,baud:u32,words:[u8],out:[u8]) -> i32. Indices from CHIP-PROFILES table: 2 ESP32, 4 S3, 6 C3, 7 C2, 8 C6, 12 H2, 13 H21, 15 H4; others unsupported. Native slice pointer + u64 length, WASM linear memory pointer + length. Caller provides valid buffers. Values returned as number of bytes written; negative errors never write output. Text is raw ASCII without NUL. Feature list encoded in original order, LF delimiter, no trailing LF; leading spaces significant. Numeric values 4 bytes LE.

| Kind | Result |
|---:|---|
|0|Chip description|
|1|Feature list|
|2|MAC string|
|3|Crystal MHz 4 bytes + warning boolean byte; baud argument matters for ESP32 and C2|
|4|Package version|
|5|Original legacy chip revision (except S3)|
|6|Major version (except ESP32)|
|7|Minor version (except ESP32)|

-1 unsupported chip/method, -2 insufficient output, -3 malformed snapshot, -4 duplicate register, -5 missing required register. Error addresses available in typed Blood API only. No claim of original asynchronous read-sequence parity; original repeated read traces preserved in evidence and candidate only matches stable-snapshot results. See evidence/port-004-chip-observation/README.md and evidence/port-004-chip-observation-extra/README.md. The C2/C6/H-series feature lists and their fixed-frequency getters (except C2 UART-derived frequency) perform no register reads in the pinned upstream, so a constant result is not evidence of a measured physical feature.
