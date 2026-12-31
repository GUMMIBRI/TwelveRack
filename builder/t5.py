"""T5. Put the tests within the 33 positions observed on T3. Offline only."""
from t4 import *
import vhfit, os
ORDER=[0,38,39,36,34,35,37,*range(7,34),*range(1,7)]
DRY=(0,1,2,3,4,5,6,22)
TITLES={36:'5150 II X',37:'M2 Cap Mod',38:'Powerball X',39:'VH4 Mud X'}
BASES=(289,310,293,314)

def panel_order():
    original,labels=arm()
    ctrl=bytearray(original)
    start=at(ctrl,panel.REFS[0x4e68])-panel.BASE
    pointers=struct.unpack_from('<40I',ctrl,start)
    struct.pack_into('<40I',ctrl,start,*(pointers[i] for i in ORDER))
    end=at(ctrl,8)-4
    ctrl[end:end+4]=le(panel.crc(ctrl[:end]))
    assert panel.check_frame(ctrl)==end+4
    return bytes(ctrl),[labels[i] for i in ORDER]

def make_t5():
    reference=(OUT/'Eleven Native 40 T4.dfu').read_bytes()
    assert sha(reference)=='f599b451ab07e2a53efdef4d2c361c887da602780a7c9ad9a52386c9487237bf'
    prev=parts(split(reference)[1])[0]
    last=dict(ci(prev))
    old=b''.join(last[ADDR+i*4096] for i in range(13))
    prior=np.frombuffer(old[:52160],'<u4').reshape(40,326)
    rows=prior.copy()
    live,ptr,u,refs=load()
    app=source('Pedalboard')
    host=live[22]
    fit=vhfit.fit(OUT/'probe.exe',os.environ['RACK_VH4'])
    rows[38]=rows[39]=host
    assert ptr[49,0]==ptr[22,0] and np.array_equal(u[49,32:36],host[32:36])
    assert ptr[49,2]==ptr[49,3] and np.array_equal(u[49,44:48],u[49,50:54])
    sources=curve_targets()[49]['unmapped_stage_objects']
    samples=[]
    for i,j in enumerate((37,43,49)):
        item=sources[i]
        assert item['index']==j and u[49,j-1]==host[j-1]==2048
        off=int(item['hr_offset'],16)
        assert off==(0x3330000 if i==0 else 0x33a0000)
        src=app[off:off+16384]
        assert sha(src)==item['sha256']
        curve=np.frombuffer(src,'<f4')[::2]
        assert np.isfinite(curve).all() and abs(curve).max()<=1
        if i<2:samples.append(curve)
        else:assert np.array_equal(samples[1],curve)
        rows[38,j]=OBJ-32+8*min(i,1)
        rows[38,j+1:j+5]=u[49,j+1:j+5]
    for i,j in enumerate((37,43)):
        base=np.frombuffer(dict(stock)[int(host[j])+8],'<f4')[::2]
        samples.append(vhfit.bend(base,fit))
        rows[39,j]=OBJ-16+8*i
    ctrl,labels=panel_order()
    blob=bytearray(arena(rows,{36:'PVX',37:'M2C',38:'EPX',39:'VHX'}))
    assert not any(blob[-64:])
    blob[:52160]=rows[ORDER].tobytes()
    names=struct.unpack_from('<40I',blob,52160)
    struct.pack_into('<40I',blob,52160,*(names[i] for i in ORDER))
    # Preserve positional IDs for existing rigs. The new amps take over those sounds.
    extra={}
    for pair,start in enumerate(BASES):
        if pair<2:
            buf=b''.join(last[stock[STARTS[pair]+k][0]] for k in range(4))
        else:
            buf=np.column_stack(samples[(pair-2)*2:(pair-1)*2]).astype('<f4').tobytes()
        assert len(buf)==16384
        for k in range(4):
            assert start+k not in extra
            extra[start+k]=buf[k*4096:k*4096+4096]
        for lane in (0,1):
            obj=OBJ+(0 if pair<2 else -32)+16*(pair%2)+8*lane
            struct.pack_into('<II',blob,obj-ADDR,VFT,stock[start][0]+4*lane)
    raw=bytearray(b)
    changes=remap(raw,blob,extra)
    off=s[8][2]+OLD_NAMES
    raw[off:off+132]=blob[52160:52160+132]
    relocate(raw)
    rigs(raw,labels,DRY)
    img=frame(raw,ctrl)
    def check(actual,body,ram,seg):
        compact_check(actual,body,ram,seg,BASES[:2],3)
        assert seg[9]==prev[9] and np.array_equal(actual,rows[ORDER])
        assert np.array_equal(actual[7:33],live[7:]) and np.array_equal(actual[33:],live[:7])
        assert np.array_equal(actual[[0,3,4,5,6]],prior[[0,36,34,35,37]])
        assert [j for j in range(326) if actual[2,j]!=host[j]]==[37,43]
        assert set(np.flatnonzero(actual[1]!=host))<=set(range(37,42))|set(range(43,48))|set(range(49,54))
        assert actual[1,43]==actual[1,49] and np.array_equal(actual[1,50:54],u[49,50:54])
        seen=set()
        for i,(idx,j) in enumerate(((1,37),(1,43),(2,37),(2,43))):
            ptr=int(actual[idx,j])
            assert ptr==OBJ-32+8*i and actual[idx,j-1]==2048
            vt,p=struct.unpack_from('<II',body,ptr-ADDR)
            assert vt==VFT and p==stock[(293,314)[i//2]][0]+4*(i%2)
            for n in range(2048):
                address=p+n*8
                page=ADDR+4096*((address-ADDR)//4096)
                assert address not in seen and page in ram
                seen.add(address)
                word=at(ram[page],address-page)
                assert word==int(samples[i].view('<u4')[n])
                if i<2:assert word==at(app,(0x3330000,0x33a0000)[i]+8*n)
        assert len(seen)==8192
    experiment=dict(pages=extra,check=check,order=ORDER,rig_positions=DRY,
        extra_models={37:'HeadRush M-2 Lead Cap Mod / complete row',
                      38:'EPB II Hi-Lead first four curves on RB Red',
                      39:'VH4 MudKiller static compression blend on RB Red'})
    records,report=validate(img,labels,experiment)
    assert [r[1] for r in records[:8]]==['800 TS Mod','Powerball X','VH4 Mud X','5150 II X','800 50W','Tread Raw','M2 Cap Mod','J45']
    assert len(changes)==29 and len(set(labels))==40
    for offset in [1304+43*4,2608+37*4,OBJ-ADDR-4,(293-FIRST)*4096+8,(314-FIRST)*4096+4092]:
        broken=bytearray(raw)
        pg,off=divmod(offset,4096)
        broken[s[10][2]+(FIRST+pg)*4104+8+off]^=8
        try:validate(frame(broken,ctrl),labels,experiment)
        except AssertionError:pass
        else:raise AssertionError('corrupt data accepted')
    report.update(rig_check=exercise(img),corruptions_rejected=5,cab_redirects_1x15=changes,
        factory_positions=[1+i for i in DRY],vh4_fit=fit,
        hardware_note='T3 selector reportedly ends at DC Bass. T5 places all tests in 01-07. Positions 34-40 may be unreachable.')
    return img,records,report

def run():
    with patch.dict(TEST,TITLES):
        img,records,report=make_t5()
    assert sha(img)=='e5ab3be251c02f3aae12a3dae9e125b86b967ba2550864bced0955ec1f9a02c8', 'Unexpected T5 output'
    print(sha(img),report['distinct_records'],report['rig_check'])
    path=OUT/'Eleven Native 40 T5.dfu'
    if not path.exists():
        with path.open('xb') as fp:fp.write(img)
    assert path.read_bytes()==img
    (OUT/'T5 checks.json').write_text(json.dumps(report,indent=2)+'\n')
    with (OUT/'T5 slots.csv').open('w',newline='') as fp:
        w=csv.writer(fp)
        w.writerow(['Position','Panel','DSP name','Source','Rig key','Record SHA256'])
        w.writerows(records)
if __name__=='__main__':run()
