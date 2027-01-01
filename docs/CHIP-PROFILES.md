# Chip-profile query ABI

Pure Blood code, native and WASM export esp_chip_profile_query(chip_index:i32,kind:i32,key:u32,arg:u32,output:[u8]) -> i32. On success returns number of bytes written, numbers exactly 4 bytes little endian, names and hashes ASCII without terminal NUL, byte hex 2 ASCII lowercase. -1 absent/unknown query, -2 output too small; neither writes bytes. Output slice length is explicit (native ABI pointer + u64 length; wasm pointer + linear-memory length). Callers must use valid buffers; no native pointer validation at FFI boundary.

Table index (not IMAGE_CHIP_ID or security ID):

| Index | Profile |
|---:|---|
|1|ESP8266|
|2|ESP32|
|3|ESP32-S2|
|4|ESP32-S3|
|5|ESP32-S31|
|6|ESP32-C3|
|7|ESP32-C2|
|8|ESP32-C6|
|9|ESP32-C61|
|10|ESP32-C5|
|11|ESP32-E22|
|12|ESP32-H2|
|13|ESP32-H21|
|14|ESP32-P4|
|15|ESP32-H4|

Indices <=0 or >=16 are unknown. To choose profile from actual ROM observations use existing security.by_id/by_magic APIs rather than this index.

| Group | Meaning | Key | arg |
|---:|---|---|---|
|0|Metadata number|field index below|ignored|
|1|Region start|ordered index, 0-based|ignored|
|2|Region end|ordered index, 0-based|ignored|
|3|Region name|ordered index, 0-based|ignored|
|4|Flash size code|table below|ignored|
|5|Flash frequency code|table below|ignored|
|6|Stub numeric metadata|0 entry, 1 text_start, 2 data_start, 3 bss_start, 4 text_length, 5 data_length|unsigned revision; 0=default|
|7|Stub decoded payload SHA256|0 text, 1 data|unsigned revision; 0=default|
|8|Pure erase sizing|unsigned offset|unsigned size|
|9|Pure byte hex|0..255|ignored|

Fields indexed in order: IMAGE_CHIP_ID, BOOTLOADER_FLASH_OFFSET, FLASH_WRITE_SIZE, USES_MAGIC_VALUE, SPI_REG_BASE, SPI_USR_OFFS, SPI_USR1_OFFS, SPI_USR2_OFFS, SPI_W0_OFFS, SPI_MOSI_DLEN_OFFS, SPI_MISO_DLEN_OFFS, SPI_ADDR_REG_MSB, UART_CLKDIV_REG, UART_CLKDIV_MASK, UART_DATE_REG_ADDR, USB_RAM_BLOCK, USB_OTG_SUPPORTED, EFUSE_RD_REG_BASE, MAC_EFUSE_REG, XTAL_CLK_DIVIDER, IROM_MAP_START, IROM_MAP_END, DROM_MAP_START, DROM_MAP_END, FLASH_ENCRYPTED_WRITE_ALIGN, SUPPORTS_ENCRYPTED_FLASH, UF2_FAMILY_ID. Index 0 is IMAGE_CHIP_ID, 26 is UF2_FAMILY_ID. Undefined fields return absent; metadata bool is encoded as 0/1. Upstream ESP8266's unimplemented bootloader offset/UART date zero preserved as zero and not validated.

Flash sizes indexed in order from 0: 256KB, 512KB, 1MB, 2MB, 2MB-c1, 4MB, 4MB-c1, 8MB, 16MB, 32MB, 64MB, 128MB. Frequencies indexed from 0: 12m, 16m, 20m, 24m, 26m, 40m, 48m, 80m. These are image header encodings, not physically discovered capacities/frequencies. Native Blood also exposes exact-key string lookup; unknown keys return None.

Profile data comes from actual compiled original ROM definitions. See evidence/port-004-chip-profiles/README.md for scope, corpus and reproduction. No hardware access, stub payload, register write, erase or flash operation; this is a declarative foundation for later feature work, not a full device implementation.
