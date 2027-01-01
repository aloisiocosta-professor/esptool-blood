import ctypes as c,json,sys
from pathlib import Path
j=json.loads(Path(sys.argv[1]).read_text())
fn=c.CDLL(str(Path('libprotocol.so').resolve())).esp_stub_guard_check
fn.argtypes=[c.c_int32,c.c_uint32,c.c_int32,c.c_uint64,c.c_uint64];fn.restype=c.c_int32
for i,row in enumerate(j['cases']):
    actual=fn(*row[:5]);expected=row[5]
    if actual!=expected:raise AssertionError((i,row,actual))
print(json.dumps({'runtime':'native','sourceCases':j['sourceCases'],'totalCases':len(j['cases']),'declaredDifferences':j['hardened'],'unexpected':0,'noHardware':True}))
