# Stable-register observation decoder (experimental)

All 15 chip families for the declared stable-snapshot subset: ESP8266, ESP32, ESP32-S2, ESP32-S3, ESP32-S31, ESP32-C3, ESP32-C2, ESP32-C6, ESP32-C61, ESP32-C5, ESP32-E22, ESP32-H2, ESP32-H21, ESP32-P4, ESP32-H4. Pure Blood, based on the original ROM methods operating against a stable snapshot, not direct readReg I/O. No mutation of eFuse, flash, USB, or other device state. Snapshot inputs are application observations or synthetic fixtures, not trusted device identity. Must acquire actual register data separately; unsupported or missing data cannot establish a physical feature.

Public Blood methods in esp_proto.chip_observation use bounded slice of 8-byte little-endian register records: address u32, value u32. Maximum 64 records, no duplicates, no silent fallback if required address absent. Any missing read produces typed MissingRegister(address), duplicate produces DuplicateRegister(address), invalid slice length MalformedSnapshot. Unknown chip index is UnsupportedChip. Explicit method distinction: Legacy getChipRevision for all listed families except ESP8266 and S3; major/minor for all except ESP8266 and ESP32; package getter unsupported for ESP8266. S3 inherited legacy revision remains outside this declared subset. C2 inherited major/minor offsets differ from its legacy package/revision offsets; H2 legacy revision inherited from C6; H21/H4 legacy revision combines their major and minor values.

ABI: esp_chip_observation_query(chip_index:i32,kind:i32,baud:u32,words:[u8],out:[u8]) -> i32. Indices 1–15 from CHIP-PROFILES table; zero/other indices unsupported. Native slice pointer + u64 length, WASM linear memory pointer + length. Caller provides valid buffers. Values returned as number of bytes written; negative errors never write output. Text is raw ASCII without NUL. Feature list encoded in original order, LF delimiter, no trailing LF; leading spaces significant. Numeric values 4 bytes LE.

| Kind | Result |
|---:|---|
|0|Chip description|
|1|Feature list|
|2|MAC string|
|3|Crystal MHz 4 bytes + warning boolean byte; baud argument matters for ESP32, C2, C5, E22 and ESP8266|
|4|Package version|
|5|Original legacy chip revision (except S3 and ESP8266)|
|6|Major version (except ESP32 and ESP8266)|
|7|Minor version (except ESP32 and ESP8266)|
|8|P4 direct instance getStubJsonPath (raw ASCII)|
|9|C5 getCrystalFreqRomExpect register field (u32)|

-1 unsupported chip/method, -2 insufficient output, -3 malformed snapshot, -4 duplicate register, -5 missing required register, -6 unknown ESP8266 OUI (typed selector in Blood, no invented zero prefix). Error addresses available in typed Blood API only. No claim of original asynchronous read-sequence parity; original repeated read traces preserved in evidence and candidate only matches stable-snapshot results. See evidence/port-004-chip-observation/README.md and evidence/port-004-chip-observation-extra/README.md. The C2/C6/H-series feature lists and their fixed-frequency getters (except C2 UART-derived frequency) perform no register reads in the pinned upstream, so a constant result is not evidence of a measured physical feature.

Seven-family source oracle and deliberate divergence details: [remaining evidence](../evidence/port-004-chip-observation-remaining/README.md). P4 direct instance path chooses legacy even at revision zero, while generic chip-profile stub selector defaults modern at zero. C5/C61 legacy revision inherits C6 bitfield and is not their major/minor; S2 legacy revision inherits ESP32 block0 method. E22 package/revision constant zero, not a physical result. ESP8266 original unknown OUI logs error but returns zero-prefix MAC; the port explicitly fails closed (-6) and leaves output untouched. Three such original outcomes are intentional behavior changes. S2 PSRAM absent text preserves original `No Embedded Flash` string. C5 crystal adds >45 threshold to 48 MHz. No device, stub payload, security fuse or actual write.
