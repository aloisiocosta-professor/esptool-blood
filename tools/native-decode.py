"""Execute the compiled native Blood ABI against the recorded original cases."""
import ctypes as C
import json
from pathlib import Path
import random
ROOT = Path(__file__).resolve().parents[1]
lib = C.CDLL(str(ROOT / 'libprotocol.so'))
decode = lib.esp_slip_decode_chunk
decode.argtypes = [C.POINTER(C.c_uint8), C.c_uint64, C.c_uint8, C.POINTER(C.c_uint8), C.c_uint64]
decode.restype = C.c_int32

def chunk_decode(data, state):
    source = (C.c_uint8 * max(1,len(data)))(*data)
    output = (C.c_uint8 * (9+len(data)))()
    status = decode(source,len(data),state,output,len(output))
    if status in (-2,-3):
        return {'error': {-2:'invalid-head',-3:'invalid-escape'}[status]}
    assert status in (0,1), status
    consumed=int.from_bytes(bytes(output[1:5]),'little')
    written=int.from_bytes(bytes(output[5:9]),'little')
    assert 0<=written<=consumed<=len(data)
    return {'complete':status==1,'state':output[0],'consumed':consumed,'bytes':list(output[9:9+written])}

def candidate(chunks, wanted=1):
    packets=[];state=0;parts=[]
    for chunk in chunks:
        offset=0
        while offset<len(chunk):
            item=chunk_decode(chunk[offset:],state)
            if 'error' in item:return {'packets':packets,'error':item['error']}
            assert item['consumed']>0
            offset+=item['consumed'];state=item['state'];parts.extend(item['bytes'])
            if item['complete']:
                packets.append(parts);parts=[]
                if len(packets)==wanted:return {'packets':packets}
    return {'packets':packets,'error':'silent' if state==0 else 'partial'}

cases=json.loads((ROOT/'evidence/port-002/decode-baseline.json').read_text())['cases']
for case in cases:
    expected=dict(case['result']);error=expected.get('error','')
    if error:
        expected['error']=next(v for k,v in [('Invalid head','invalid-head'),('Invalid SLIP escape','invalid-escape'),('No serial data','partial'),('Serial data stream stopped','silent')] if error.startswith(k))
    assert candidate(case['chunks'],case.get('packets',1))==expected,case['id']
rng=random.Random(6502)
for _ in range(1024):
    payload=[rng.randrange(256) for _ in range(rng.randrange(513))]
    wire=[192]
    for b in payload:wire.extend([219,220] if b==192 else [219,221] if b==219 else [b])
    wire.append(192);chunks=[]
    while wire:
        n=rng.randrange(1,30);chunks.append(wire[:n]);wire=wire[n:]
    assert candidate(chunks)=={'packets':[payload]}
print(json.dumps({'recordedCases':len(cases),'independentRandomCases':1024,'seed':6502,'divergences':0,'scope':'native exported SLIP decoder, no physical serial'}))
