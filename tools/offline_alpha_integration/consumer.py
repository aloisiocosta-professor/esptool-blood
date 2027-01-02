"""Independent native valid synthetic input smoke; no device IO."""
import ctypes
import pathlib
import re
import subprocess
import sys

path=pathlib.Path(sys.argv[1])/"libchecksum.so"
actual={line.split()[-1] for line in subprocess.check_output(["nm","-D","--defined-only",str(path)],text=True).splitlines()}
assert actual=={"blood_cdylib_last_trap","blood_last_trap_code","blood_last_trap_msg","blood_thread_enter","blood_thread_leave","esp_checksum"},actual
dynamic=subprocess.check_output(["readelf","-d",str(path)],text=True)
print(dynamic)
assert set(re.findall(r"\(NEEDED\).*?\[(.*?)\]",dynamic))=={"libc.so.6","ld-linux-x86-64.so.2"}
assert not re.search(r"\((?:RPATH|RUNPATH)\)",dynamic)
lib=ctypes.CDLL(str(path))
fn=lib.esp_checksum
fn.argtypes=[ctypes.POINTER(ctypes.c_uint8),ctypes.c_uint64,ctypes.c_int32]
fn.restype=ctypes.c_int32
count=0
for data in (b"",bytes([1,2,3,255]),bytes([0,255])*17,bytes(range(256)),bytes([127])*513):
    buf=(ctypes.c_uint8*max(1,len(data)))(*data)
    for state in (-1,0,239,-2147483648,2147483647):
        expected=state
        for byte in data: expected^=byte
        assert fn(buf,len(data),state)==expected
        count+=1
print(f"PASS {count} native valid synthetic inputs; exact exports and NEEDED")
