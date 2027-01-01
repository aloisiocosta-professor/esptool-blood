"""Translate actual recorded original traces into strict native fake-effect replay.
Detect and invalid JS data types are outside the resolved typed Blood boundary.
Overlap/padded-capacity crossing are deliberately rejected before an effect.
"""
import json,sys
from pathlib import Path
source=json.loads(Path(sys.argv[1]).read_text())
def arr(xs,suffix):return '['+','.join(f'{x}{suffix}'for x in xs)+']'
def tf(x):return 'true' if x else 'false'
print('namespace esp_proto.tests.flash_multi_cases\n')
for c in source['cases']:
    name=c['id']
    if name in ('array-invalid','detect-fails'):continue
    expected={'size-exceeds':'Range','size-padding-crosses':'Range','overlap':'Overlap','md5-mismatch':'Verification','md5-provider-fails':'Provider','erase-fails':'Provider','second-begin-fails':'Transfer'}.get(name)
    events=[] if expected in ('Range','Overlap') else [e for e in c['events'] if e['type']!='mock-detect']
    kinds=[];a=[];b=[];lengths=[];wire=[];digests=[];streams=[];stream_parts=[]
    for e in events:
        k=e['type'];x=y=0;v=[]
        if k=='flush':kind=1
        elif k=='write':
            kind=2;v=e['bytes']
            if v[1]==16:stream_parts.append([])
            if v[1]==17:stream_parts[-1].extend(v[24:])
        elif k=='read':kind=3;x=int(-(-e['timeout']//1));v=e['bytes']
        elif k=='drain':kind=4
        elif k=='progress':kind=6;x=e['written'];y=e['total'];v=[e['index']]
        elif k=='mock-erase':kind=7;x=int(e['fail'])
        elif k=='mock-md5':kind=8;x=e['address'];y=e['size'];v=list(e['value'].encode());digests.extend(v)
        else:raise ValueError(k)
        kinds.append(kind);a.append(x);b.append(y);lengths.append(len(v));wire.extend(v)
    raw=[];descriptors=[];pos=0;si=0;total=0;count=0
    for f in c['files']:
        n=len(f['data']);padded=(n+3)//4*4
        if n:count+=1;total+=padded
        stream=stream_parts[si] if c.get('compress') and n else []
        if c.get('compress') and n:si+=1
        descriptors.append(f'esp_proto.flash_multi.File {{start:{len(raw)}u64,length:{n}u64,address:{f["address"]}u32,erase_size:{padded}u64,stream_start:{len(streams)}u64,stream_length:{len(stream)}u64}}')
        raw.extend(f['data']);streams.extend(stream)
    print(f'test "actual multi-file {name}" {{')
    for var,values,suffix in [('kinds',kinds,'u8'),('args1',a,'u64'),('args2',b,'u64'),('lengths',lengths,'u64'),('wire',wire,'u8'),('digests',digests,'u8')]:print(f'    let {var}:Vec<{suffix}>={arr(values or [0],suffix)}')
    print(f'    let raw={arr(raw or [0],"u8")}\n    let streams={arr(streams or [0],"u8")}\n    let files=[{",".join(descriptors)}]')
    print(f'    let opts=esp_proto.flash_multi.Options {{capacity:1048576u64,block_size:8u64,stub:{tf(c.get("stub"))},compressed:{tf(c.get("compress"))},extended:true,erase_all:{tf(c.get("erase"))},verify:{tf(c.get("verify"))},family:1u8,boot_offset:4096u32,mode:{0 if c.get("flashMode")=="qio" else -1},frequency:-1,size:-1}}')
    print(f'    let prepared=[0u8;{max(32,total)}]\n    let payload=[0u8;64]\n    let tx=[0u8;72]\n    let rx=[0u8;64]')
    print(f'    provide {{esp_proto.tests.flash_transfer_replay.Records(move kinds,move args1,move args2,move lengths,move wire,{len(events)}u64),esp_proto.tests.flash_transfer_replay.FakeTransport,esp_proto.tests.flash_multi_replay.FakeMulti(move digests,{tf(c.get("eraseFails"))},{tf(c.get("verifyFails"))})}} {{')
    print(f'        let r=try esp_proto.flash_multi.transfer(files,raw[..{len(raw)}u64],streams[..{len(streams)}u64],opts,mut prepared,mut payload,mut tx,mut rx)')
    if expected:print(f'        assert r is .Err(e)&&e is .{expected}'+('(inner)' if expected in ('Provider','Transfer') else ''))
    else:
        nv=count if c.get('verify') else 0
        print(f'        assert r is .Ok(s)&&s.files=={count}u64&&s.written=={total}u64&&s.verified=={nv}u64&&s.skipped=={count-nv}u64')
    print('        esp_proto.tests.flash_transfer_replay.Trace.done()\n    }\n}')
