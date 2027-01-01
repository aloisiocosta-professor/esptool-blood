"""Append direct pure continuation cases to ephemeral pinned native fixture source.
No production source rewriting, no vendor byte literals produced by this tool.
The existing native stub generator supplies S3 functions from pinned local assets.
"""
import hashlib,json,sys
from pathlib import Path
baseline_path=Path(sys.argv[1])
fixture=baseline_path.read_bytes()
assert hashlib.sha256(fixture).hexdigest()=='302db98624fcb294abc13e6b51cd5e4bb274fad595affeab3ccb5f5ef5d69b2b'
base=json.loads(fixture)
assert len(base['cases'])==18
W='esp_proto.stub_runtime'
lines=['','// STUB_ASYNC_GENERATED_START — direct pure tests; no new asset literal.']
lines.append('''fn async_request(port:esp_proto.stub_runtime.PortKind)->esp_proto.stub_runtime.Request {
    esp_proto.stub_runtime.Request {chip:.Esp32S3,revision:0u32,security:.Unsecured,port:port,verified_identity:true,verified_running_stub:false,epoch:7u64,operation:19u64}
}
fn async_read32(bytes:[u8],i:u64)->u32 {
    bytes[i].to_u32() | (bytes[i+1u64].to_u32()<<8u32) | (bytes[i+2u64].to_u32()<<16u32) | (bytes[i+3u64].to_u32()<<24u32)
}
fn async_ack(ack:esp_proto.stub_runtime.Ack)->esp_proto.stub_runtime.Event {
    esp_proto.stub_runtime.Event {kind:.CommandAck,actual:ack,current:true,reported_length:0u64}
}
fn async_expected_first()->esp_proto.stub_runtime.Ack {esp_proto.stub_runtime.Ack {epoch:7u64,operation:19u64,token:1u32}}
fn async_fill(mut scratch:[u8],byte:u8) {for i in 0u64..scratch.len(){scratch[i]=byte}}
fn async_sentinel(scratch:[u8],byte:u8)->bool {
    for x in scratch{if x!=byte{return false}}
    true
}
fn async_terminal(mut machine:esp_proto.stub_runtime.Machine,mut scratch:[u8]) {
    let empty=[0u8;1]
    async_fill(mut scratch,90u8)
    let repeated=esp_proto.stub_runtime.dispatch(mut machine,true,mut scratch)
    assert repeated is .Terminal && async_sentinel(scratch,90u8)
    let after=esp_proto.stub_runtime.advance(mut machine,async_ack(async_expected_first()),empty[..0u64])
    assert after is .Terminal
}
fn async_trace(mut machine:esp_proto.stub_runtime.Machine,commands:[u8],headers:[u32],sizes:[u64],checksums:[i32],timeouts:[u64],hashes:[u8],ram:u32,flash:u32,mut scratch:[u8]) {
    let empty=[0u8;1]
    for i in 0u64..commands.len() {
        let step=esp_proto.stub_runtime.dispatch(mut machine,true,mut scratch)
        if step is .Command(action) {
            assert action.expected.epoch==7u64 && action.expected.operation==19u64 && action.expected.token==i.to_u32()+1u32
            assert action.descriptor.opcode==commands[i] && action.payload_length==sizes[i] && action.descriptor.checksum==checksums[i] && action.descriptor.timeout==timeouts[i]
            let header_words=if commands[i]==6u8 {2u64}else{4u64}
            assert action.descriptor.header_words.to_u64()==header_words
            for j in 0u64..header_words{assert async_read32(scratch,j*4u64)==headers[i*4u64+j]}
            let digest=if commands[i]==7u8{std.crypto.sha256(scratch[16u64..action.payload_length])}else{std.crypto.sha256(empty[..0u64])}
            for j in 0u64..32u64 {assert digest[j]==hashes[i*32u64+j]}
            let next=esp_proto.stub_runtime.advance(mut machine,async_ack(action.expected),empty[..0u64])
            assert next is .Pending
        }else{assert false}
    }
    let step=esp_proto.stub_runtime.dispatch(mut machine,true,mut scratch)
    if step is .Greeting(ack) {
        assert ack.token==commands.len().to_u32()+1u32 && ack.epoch==7u64 && ack.operation==19u64
        let raw=[79u8,72u8,65u8,73u8]
        let event=esp_proto.stub_runtime.Event {kind:.Greeting,actual:ack,current:true,reported_length:4u64}
        let ready=esp_proto.stub_runtime.advance(mut machine,event,raw)
        assert ready is .Ready(v) && v.commands==commands.len().to_u32() && v.ram_block==ram && v.flash_block==flash && v.epoch==7u64 && v.operation==19u64 && !v.already_running
    }else{assert false}
    async_terminal(mut machine,mut scratch)
}
''')
def arr(xs,suffix): return '['+','.join(str(x)+suffix for x in xs)+']'
for name,port in [('s3-uart','.Other'),('s3-jtag','.Jtag'),('s3-otg','.Otg'),('s3-unknown-ids','.MissingIds')]:
 c=next(x for x in base['cases'] if x['option']['id']==name); events=[e for e in c['events'] if e['op']=='command']
 commands=arr([e['opcode'] for e in events],'u8'); headers=arr([x for e in events for x in e['header']+[0]*(4-len(e['header']))],'u32'); sizes=arr([e['length'] for e in events],'u64'); checks=arr([e['checksum'] for e in events],'i32'); times=arr([e['timeout'] for e in events],'u64'); hashes=arr([x for e in events for x in bytes.fromhex(e['dataSha256'])],'u8')
 lines.append(f'''test "stub continuation actual {name} immutable snapshot trace" {{
 let req=async_request({port})
 let text=s3_text()?
 let data=s3_data()?
 let machine={W}.start(req,text.view_of(),data.view_of(),6160u64)?
 defer {{let _={W}.release(move machine)}}
 // Caller mutates both inputs after admission. Owned bytes must remain pinned.
 text[0]=text[0]^1u8
 data[0]=data[0]^1u8
 let scratch=[0u8;6160]
 let commands={commands}
 let headers={headers}
 let sizes={sizes}
 let checksums={checks}
 let timeouts={times}
 let hashes={hashes}
 async_trace(mut machine,commands,headers,sizes,checksums,timeouts,hashes,{c['result']['ramBlock']}u32,{c['result']['flashBlock']}u32,mut scratch)
}}
''')
setup=f''' let req=async_request(.Other)
 let text=s3_text()?
 let data=s3_data()?
 let machine={W}.start(req,text.view_of(),data.view_of(),6160u64)?
 defer {{let _={W}.release(move machine)}}
 let scratch=[90u8;6160]
 let _empty=[0u8;1]'''
lines.append(f'''test "stub continuation actual output shorter than admitted capacity rejects before first effect" {{
{setup}
 let step={W}.dispatch(mut machine,true,mut scratch[..16u64])
 assert step is .Rejected(e) && e is .Rejected(p) && p is .ShortScratch
 assert async_sentinel(scratch,90u8)
 async_terminal(mut machine,mut scratch)
}}
''')
lines.append(f'''test "stub continuation stale before first action is no-effect rejection" {{
{setup}
 let step={W}.dispatch(mut machine,false,mut scratch)
 assert step is .Rejected(e) && e is .StaleBeforeEffect
 assert async_sentinel(scratch,90u8)
 async_terminal(mut machine,mut scratch)
}}
''')
lines.append(f'''test "stub continuation unsolicited ACK before dispatch rejects with no effect" {{
{setup}
 let step={W}.advance(mut machine,async_ack(async_expected_first()),_empty[..0u64])
 assert step is .Rejected(e) && e is .UnexpectedBeforeEffect
 assert async_sentinel(scratch,90u8)
 async_terminal(mut machine,mut scratch)
}}
''')
lines.append(f'''test "stub continuation repeat dispatch cannot emit duplicate command" {{
{setup}
 let first={W}.dispatch(mut machine,true,mut scratch)
 assert first is .Command(a) && a.expected.token==1u32
 async_fill(mut scratch,90u8)
 let repeat={W}.dispatch(mut machine,true,mut scratch)
 assert repeat is .Recovery(c) && c is .UnexpectedAck
 assert async_sentinel(scratch,90u8)
 async_terminal(mut machine,mut scratch)
}}
''')
for name,mutation,raw,cause in [
 ('wrong-token','event.actual.token+=1u32','_empty[..0u64]','c is .UnexpectedAck'),
 ('wrong-epoch','event.actual.epoch+=1u64','_empty[..0u64]','c is .UnexpectedAck'),
 ('wrong-operation','event.actual.operation+=1u64','_empty[..0u64]','c is .UnexpectedAck'),
 ('stale-ack','event.current=false','_empty[..0u64]','c is .Stale'),
 ('wrong-kind','event.kind=.Greeting','_empty[..0u64]','c is .UnexpectedAck'),
 ('unexpected-raw','let _=event.current','_empty','c is .UnexpectedAck'),
 ('unexpected-length','event.reported_length=1u64','_empty[..0u64]','c is .UnexpectedAck'),
 ('host-failure','event.kind=.HostFailure(.Timeout)','_empty[..0u64]','c is .Host(h) && h is .Timeout'),
 ('host-failure-wrong-context','event.kind=.HostFailure(.Io);event.actual.operation+=1u64','_empty[..0u64]','c is .UnexpectedAck'),
]:
 lines.append(f'''test "stub continuation actual first outstanding {name} retires" {{
{setup}
 let first={W}.dispatch(mut machine,true,mut scratch)
 assert first is .Command(a) && a.expected.token==1u32
 let event=async_ack(async_expected_first())
 {mutation}
 let result={W}.advance(mut machine,event,{raw})
 assert result is .Recovery(c) && {cause}
 async_terminal(mut machine,mut scratch)
}}
''')
lines.append(f'''test "stub continuation duplicate late ACK between two effects cannot advance" {{
{setup}
 let first={W}.dispatch(mut machine,true,mut scratch)
 assert first is .Command(a) && a.expected.token==1u32
 let ack=async_ack(async_expected_first())
 let next={W}.advance(mut machine,ack,_empty[..0u64])
 assert next is .Pending
 let late={W}.advance(mut machine,ack,_empty[..0u64])
 assert late is .Recovery(c) && c is .UnexpectedAck
 async_terminal(mut machine,mut scratch)
}}
''')
lines.append(f'''test "stub continuation shorter output after acknowledged command requires recovery" {{
{setup}
 let first={W}.dispatch(mut machine,true,mut scratch)
 assert first is .Command(a) && a.expected.token==1u32
 let next={W}.advance(mut machine,async_ack(async_expected_first()),_empty[..0u64])
 assert next is .Pending
 async_fill(mut scratch,90u8)
 let short={W}.dispatch(mut machine,true,mut scratch[..16u64])
 assert short is .Recovery(c) && c is .Descriptor(p) && p is .ShortScratch
 assert async_sentinel(scratch,90u8)
 async_terminal(mut machine,mut scratch)
}}
''')
for name,kind,reported,raw,cause in [('wrong-kind','.CommandAck',4,'_greeting','c is .UnexpectedAck'),('reported-mismatch','.Greeting',5,'_greeting','c is .BadGreeting'),('short-bytes','.Greeting',4,'_greeting[..3u64]','c is .BadGreeting'),('extra-bytes','.Greeting',4,'_over','c is .BadGreeting')]:
 lines.append(f'''test "stub continuation actual greeting {name} terminal" {{
{setup}
 for i in 0u32..6u32 {{
  let step={W}.dispatch(mut machine,true,mut scratch)
  if step is .Command(a) {{
    assert a.expected.token==i+1u32
    let next={W}.advance(mut machine,async_ack(a.expected),_empty[..0u64])
    assert next is .Pending
  }}else{{assert false}}
 }}
 let step={W}.dispatch(mut machine,true,mut scratch)
 if step is .Greeting(ack) {{
  let _greeting=[79u8,72u8,65u8,73u8]
  let _over=[79u8,72u8,65u8,73u8,33u8]
  let event={W}.Event {{kind:{kind},actual:ack,current:true,reported_length:{reported}u64}}
  let result={W}.advance(mut machine,event,{raw})
  assert result is .Recovery(c) && {cause}
 }}else{{assert false}}
 async_terminal(mut machine,mut scratch)
}}
''')
for name in ['outstanding','acknowledged','terminal-recovery']:
 after=''
 if name=='acknowledged': after=f'let next={W}.advance(mut machine,async_ack(async_expected_first()),_empty[..0u64]);assert next is .Pending'
 elif name=='terminal-recovery': after=f'let repeat={W}.dispatch(mut machine,true,mut scratch);assert repeat is .Recovery(c) && c is .UnexpectedAck'
 no_defer=setup.replace(f'\n defer {{let _={W}.release(move machine)}}','')
 assert 'defer' not in no_defer
 lines.append(f'''test "stub continuation release {name} requires scoped retirement" {{
{no_defer}
 let first={W}.dispatch(mut machine,true,mut scratch)
 assert first is .Command(a) && a.expected.token==1u32
 {after}
 let disposition={W}.release(move machine)
 assert disposition is .RecoveryRequired
}}
''')
print('\n'.join(lines))
