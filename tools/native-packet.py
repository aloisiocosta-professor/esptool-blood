"""Native FFI replay, independent struct-based random request oracle."""
import ctypes as C
import hashlib
import json
from pathlib import Path
import random
import struct

ROOT = Path(__file__).resolve().parents[1]
lib = C.CDLL(str(ROOT / "libprotocol.so"))
ptr = C.POINTER(C.c_uint8)
enc = lib.esp_packet_encode
enc.argtypes = [C.c_int32, ptr, C.c_uint64, C.c_int32, ptr, C.c_uint64]
inspect = lib.esp_packet_response
inspect.argtypes = [ptr, C.c_uint64, C.c_int32, ptr, C.c_uint64]
check = lib.esp_packet_status
check.argtypes = [ptr, C.c_uint64, C.c_uint64]
for fn in (enc, inspect, check):
    fn.restype = C.c_int32

def array(data):
    return (C.c_uint8 * max(1, len(data)))(*data)

def encode(op, data, chk):
    out = (C.c_uint8 * (len(data) + 8))()
    rc = enc(op, array(data), len(data), chk, out, len(out))
    return rc if rc < 0 else bytes(out[:rc])

cases = json.loads((ROOT / "evidence/port-003-packets/baseline.json").read_text())
matches = divergences = 0
for case in cases["requests"]:
    if case["op"] is None:
        assert case["packet"] is None
        continue
    data = bytes((i * 37 + 0xc0) & 255 for i in range(case["length"]))
    got = encode(case["op"], data, case["checksum"])
    if case["id"] in ("len65536", "op-truncation"):
        assert got == (-2 if case["id"] == "len65536" else -1)
        divergences += 1
    else:
        assert list(got[:8]) == case["packet"]["header"]
        assert hashlib.sha256(got).hexdigest() == case["packet"]["sha256"]
        matches += 1

for case in cases["responses"]:
    outcome = {"error": "ESPError", "message": "invalid response"}
    reads = drains = 0
    # Test-only orchestration, not claimed as candidate session.
    for i in range(100):
        data = bytes(case["packets"][i]) if i < len(case["packets"]) else b""
        reads += 1
        out = (C.c_uint8 * 6)()
        rc = inspect(array(data), len(data), -1 if case["op"] is None else case["op"], out, len(out))
        if rc == -3:
            outcome = {"error": "UnsupportedCommandError", "message": "unsupported command error"}
            drains += 1
            break
        if rc == 1:
            val, length = struct.unpack("<iH", bytes(out))
            assert length == int.from_bytes(data[2:4], "little")
            outcome = {"value": val, "bytes": list(data[8:])}
            break
        assert rc == 0
    assert (outcome, reads, drains) == (case["result"], case["reads"], case["drains"]), case["id"]

for case in cases["checks"]:
    data = bytes(case["bytes"])
    expected = (-6 if "Only got" in case["result"]["message"] else -5) if "error" in case["result"] else 0
    assert check(array(data), len(data), case["n"]) == expected, case["id"]

rng = random.Random(6502)
for _ in range(512):
    op, chk = rng.randrange(256), rng.randrange(-(1 << 31), 1 << 31)
    data = rng.randbytes(rng.randrange(1025))
    assert encode(op, data, chk) == struct.pack("<BBHi", 0, op, len(data), chk) + data

print(json.dumps(dict(requestMatches=matches, documentedSafetyDivergences=divergences, sessionNullPending=1,
                      responseSequences=len(cases["responses"]),statusCases=len(cases["checks"]),randomRequests=512,
                      seed=6502,unexpectedDivergences=0,scope="native pure ABI; no hardware or session parity")))
