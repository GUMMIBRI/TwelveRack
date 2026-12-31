"""Native 40 T4: add the complete M-2 Lead Cap Mod row at position 38."""
from t3 import *
from ts_lab import arm_labels

def resolve_cap():
    app=source('Pedalboard')
    # Bind the two control-object traces to the reviewed instructions.
    for addr,end,digest in [
        (0x5b298,0x5b36c,'f50f5b6b3f8b82a9f4434962f76549aca18ab3e424ff1804010e8d071d62c345'),
        (0x16e180,0x16e1ac,'1ae38b8f0b0ac180c232dccf2a3f08d6b8e8706058f9d4add4102ee56baa5121'),
        (0x1880a0,0x188174,'0c57f92c7bb72d8ceb731c6c9830c0299265287cb612f2ba480129cbab1f714a')]:
        assert sha(app[addr-0x8000:end-0x8000])==digest
    base,code,_=s[9]
    for addr,n,digest in [
        (0x8070ef18,0xdc,'1074d7fb5ee81750cd0d476cc55fb3c2c5464a68dcd192246367b92cf21110c6'),
        (0x8072f418,0x38,'5f8a77fded6609178a3297cd8a0c1737abac3d1ec9e0e3a1615f5df95794178f'),
        (0x807a71e0,0x16c,'bbd097614b921d5f10489f1ef95193314c0a6340fd9ed464248b0e5c9d05436e')]:
        assert sha(code[addr-base:addr-base+n])==digest
    def pair(lo,hi):
        a,b=[at(code,x-base) for x in (lo,hi)]
        assert a&0x7c==0x28 and b&0x7c==0x68 and a>>23&31==b>>23&31
        return ((a>>7)&65535)|(((b>>7)&65535)<<16)
    def arm_pair(addr):
        p,q=struct.unpack_from('<II',app,addr-0x8000)
        assert p>>20==0xe30 and q>>20==0xe34 and (p^q)&0xf000==0
        return (p&4095)|((p>>4)&61440)|((q&4095)<<16)|((q&0xf0000)<<12)
    def match(a,d,n):
        raw=app[a-0x8000:a-0x8000+n]
        offset=d-s[8][0]
        assert raw==s[8][1][offset:offset+n] and len(raw)==n
        return sha(raw)
    assert arm_pair(0x16e184)==0x33e3d48==arm_pair(0x5b2a0)
    assert arm_pair(0x16e198)==0x33e46c8==arm_pair(0x5b314)
    assert pair(0x8070ef18,0x8070ef28)==pair(0x8072f41c,0x8072f428)==0x8029b8e8
    assert pair(0x8070ef74,0x8070ef7c)==pair(0x8072f438,0x8072f444)==0x8029b9a8
    refs={arm_pair(0x16e18c):pair(0x8072f424,0x8072f42c),
          arm_pair(0x16e1a0):pair(0x8072f440,0x8072f448)}
    assert refs=={0x33e4ce8:0x8029cae0,0x33e4cf0:0x8029cad8}
    hashes=dict(seven_pairs=match(arm_pair(0x5b30c),pair(0x8070efbc,0x8070efcc),112),
                eleven_levels=match(arm_pair(0x5b298),pair(0x8070ef64,0x8070ef6c),88),
                eleven_x=match(0x16331d8,0x806ff260,88))
    return refs,hashes

def cap_row():
    live,ptr,u,refs=load()
    order=donor(source('Pedalboard'),live)[0]
    assert arm_labels(source('Pedalboard'))[order.index(38)]=='85 M-2 Lead Cap Mod'
    extra,hashes=resolve_cap()
    assert set(u[38,REFS])-set(refs)==set(extra)
    assert not set(extra.values()).intersection(refs.values())
    refs.update(extra)
    lut=dict(zip(ptr[:33].flat,live[:,IDX].flat))
    r=u[38].copy()
    r[REFS]=[refs[k] for k in r[REFS]]
    r[IDX]=[lut[k] for k in ptr[38]]
    assert list(r[[0,18]])==list(live[15,[0,18]])==[8,27]
    assert list(r[[j-1 for j in IDX]])==[2048]*4+[0,0]+[2048]*2
    assert r[26]==0x8029cae0 and r[27]==0x8029cad8
    assert sum(r!=live[15])>20
    return r,hashes

def run():
    with patch.dict(TEST,{36:'5150 II X'}):
        ref,_,_,extra,_,_=build_compact()
    assert sha(ref)=='3eae8d735d9391281ed7d60cb153e5c50b682cea017bc6f82b8a6e9ad2f82502'
    prev=parts(split(ref)[1])[0]
    ram=dict(ci(prev))
    old=b''.join(ram[ADDR+i*4096] for i in range(13))
    prior=np.frombuffer(old[:52160],'<u4').reshape(40,326)
    models=prior.copy()
    models[37],hashes=cap_row()
    def check(data,body,ram,seg):
        compact_check(data,body,ram,seg)
        assert seg[9]==prev[9] and body[-32:]==old[-32:]
        assert [i for i in range(40) if not np.array_equal(prior[i],data[i])]==[37]
        assert np.array_equal(data[37],models[37])
        assert np.array_equal(data[37,26:28],[0x8029cae0,0x8029cad8])
        assert at(body,IDS-ADDR+8*37)==0x52343338
    with patch.dict(TEST,{36:'5150 II X',37:'M2 Cap Mod'}):
        ctrl,labels=arm()
        blob=arena(models,{36:'PVX',37:'M2C'})
        assert not any(blob[-32:])
        raw=bytearray(b)
        changes=remap(raw,blob[:-32]+old[-32:],extra)
        off=s[8][2]+OLD_NAMES
        raw[off:off+4]=blob[NAMES-ADDR:NAMES-ADDR+4]
        relocate(raw)
        rigs(raw,labels)
        img=frame(raw,ctrl)
        experiment=dict(pages=extra,check=check,extra_models={37:'HeadRush M-2 Lead Cap Mod / complete row'})
        rows,report=validate(img,labels,experiment)
        for word in [26,27,37,274]:
            broken=bytearray(raw)
            page,offset=divmod(37*1304+word*4,4096)
            broken[s[10][2]+(FIRST+page)*4104+8+offset]^=8
            try:validate(frame(broken,ctrl),labels,experiment)
            except AssertionError:pass
            else:raise AssertionError('altered M2 row accepted')
        report.update(cab_redirects_1x15=changes,experiment='38 / M2 Cap Mod, complete row from Pedalboard 2.7. Existing rack curves. All other model records match T3.',
                      control_hashes=hashes,rig_check=exercise(img),corruptions_rejected=4)
        assert sha(img)=='f599b451ab07e2a53efdef4d2c361c887da602780a7c9ad9a52386c9487237bf', 'Unexpected output hash'
        path=OUT/'Eleven Native 40 T4.dfu'
        if not path.exists():
            with path.open('xb') as fp:fp.write(img)
        assert path.read_bytes()==img
        (OUT/'T4 checks.json').write_text(json.dumps(report,indent=2)+'\n')
        with (OUT/'T4 slots.csv').open('w',newline='') as fp:
            w=csv.writer(fp)
            w.writerow(['Position','Panel','DSP name','Source','Rig key','Record SHA256'])
            w.writerows(rows)
        print(path,sha(img))
if __name__=='__main__':run()
