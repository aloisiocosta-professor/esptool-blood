"""Native FFI comparisons against recorded actual upstream results."""
import ctypes as C
import json
import struct
from pathlib import Path

root = Path(__file__).resolve().parents[1]
b = json.loads((root / "evidence/port-003-security/baseline.json").read_text())
lib = C.CDLL(str(root / "libprotocol.so"))
ptr = C.POINTER(C.c_uint8)
for name in ("esp_chip_name_by_id", "esp_chip_name_by_magic"):
    f = getattr(lib, name)
    f.argtypes = [C.c_uint32, ptr, C.c_uint64]
    f.restype = C.c_int32
lib.esp_security_parse.argtypes = [ptr, C.c_uint64, ptr, C.c_uint64]
lib.esp_security_parse.restype = C.c_int32
lib.esp_security_flag.argtypes = [C.c_uint32, C.c_uint8]
lib.esp_security_flag.restype = C.c_int32
for key, fn, field in (("byId", lib.esp_chip_name_by_id, "id"), ("byMagic", lib.esp_chip_name_by_magic, "magic")):
    for case in b[key]:
        out = (C.c_uint8 * 32)()
        n = fn(case[field], out, len(out))
        assert 0 <= n <= 32
        assert bytes(out[:n]).decode("ascii") == (case["name"] or "")
for case in b["flags"]:
    for bit, value in enumerate(case["parsed"].values()):
        assert lib.esp_security_flag(case["value"], bit) == int(value)
parsed = 0
for case in b["security"]:
    x = case["result"].get("info")
    if x is None:
        continue
    n = 12 if x["chipId"] is None else 20
    raw = case["packets"][-1][8:8+n]
    data = (C.c_uint8 * n)(*raw)
    out = (C.c_uint8 * 21)()
    assert lib.esp_security_parse(data, n, out, 21) == 21
    flags, count, purposes, has_id, chip, version = struct.unpack("<IB7sBII", bytes(out))
    actual = dict(flags=flags, flashCryptCnt=count,keyPurposes=list(purposes),
                  chipId=chip if has_id else None, apiVersion=version if has_id else None)
    expected = {k:v for k,v in x.items() if k != "parsedFlags"}
    assert actual == expected
    for bit,value in enumerate(x["parsedFlags"].values()):
        assert lib.esp_security_flag(flags, bit) == int(value)
    parsed += 1
print(json.dumps(dict(idCases=len(b["byId"]),magicCases=len(b["byMagic"]),flagWords=len(b["flags"]),
                      parsedSecurityCases=parsed,unexpectedDivergences=0,scope="native pure ABI, no hardware")))
