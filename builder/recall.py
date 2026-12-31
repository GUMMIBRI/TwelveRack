"""Offline paired-rig serialization test. No device or user data."""
from build import *

def exercise(image):
    ctrl,data=split(image)
    seg,_=parts(data)
    inner,end=parts(seg[8][1][4:],True)
    assert end==cut
    ram=dict(ci(seg))
    body=b''.join(ram[ADDR+4096*i] for i in range(13))
    entries=list(struct.iter_unpack('<II',body[IDS-ADDR:IDS-ADDR+320]))
    resolve=dict(entries)
    assert entries==[(key,i) for i,key in enumerate(KEYS)]
    paths=[]
    for dsp,dirptr,fields,store,lookup in [
        (seg,0x802bb744,0x806fe1f4,0x80765910,0x8076ff8c),
        (inner,0x8034550c,0x8036c104,0x80253a50,0x8025d12c)]:
        base,z,_=dsp[8]
        pc,code,_=dsp[9]
        assert sha(code[lookup-pc:lookup-pc+48])=='3df478e65baed9a88fe7c8468d3ed94c2f8df42c6111d2d5e1210f476500e3f4'
        assert sha(code[store-pc:store-pc+96])==('3604053135b848b31d87f74411fa60728d430d2887b9b9f86eee80d921944078' if paths else '7b79d5787bf9652223a168b55ed21fd545c4b9757559879d2da380cf870e56e6')
        assert at(z,fields-base)==25
        table=[z[q:q+4][::-1] for q in range(fields-base+4,fields-base+104,4)]
        assert table[0]==b'bypa' and table[14]==b'sld6'
        records=[]
        for pos in struct.unpack('<104I',dict(ci(dsp))[dirptr]):
            off=pos-base
            raw=z[off:off+4+4*at(z,off)]
            amp,=[g for g in factory.blocks(raw) if b'sld6' in g]
            assert list(amp)==table[1:]
            ptr=amp[b'sld6']
            assert raw[ptr-4:ptr]==b'sld6'
            assert int.from_bytes(raw[ptr:ptr+4],'big') in resolve
            records.append((raw,ptr))
        paths.append(records)
    assert paths[0]==paths[1]
    checks=0
    for records in paths:
        for raw,ptr in records:
            for key,index in entries:
                # Mirror the field layout. This does not execute preset recall.
                buf=bytearray(raw)
                buf[ptr:ptr+4]=key.to_bytes(4,'big')
                buf[8:12]=factory.checksum(buf)
                reread,=[g for g in factory.blocks(buf) if b'sld6' in g]
                assert reread[b'sld6']==ptr
                assert resolve[struct.unpack_from('>I',buf,ptr)[0]]==index
                assert buf[:8]==raw[:8] and buf[12:ptr]==raw[12:ptr] and buf[ptr+4:]==raw[ptr+4:]
                checks+=1
    assert checks==8320
    return dict(field_count_including_bypass=len(table),amp_key_field_ordinal_without_bypass=14,
                mirrored_directories=2,rigs_per_directory=104,keys_per_rig=40,
                passed_serialization_checks=checks,device_recall_tested=False)
if __name__=='__main__':
    for tag in ['T1','T2','T3','T4']:
        path=OUT/f'Eleven Native 40 {tag}.dfu'
        if path.exists():print(tag,exercise(path.read_bytes()))
